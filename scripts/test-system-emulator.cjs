const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { gzipSync } = require('node:zlib');
const { createRequire } = require('node:module');
const { initializeApp, deleteApp } = require('firebase/app');
const { getAuth, signInWithCustomToken, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } = require('firebase/auth');
const { documentId, orderBy, startAt, endAt, getDocsFromServer, collection, connectFirestoreEmulator, getFirestore, doc, setDoc, getDoc, getDocs, query, where, updateDoc, serverTimestamp, Timestamp, disableNetwork, enableNetwork } = require('firebase/firestore');
const { getStorage, connectStorageEmulator, getMetadata, uploadBytes, ref, deleteObject } = require('firebase/storage');

// A successful download alone does not catch listener regressions in the transport.
process.on('warning', warning => {
  if (warning.name === 'MaxListenersExceededWarning') process.exitCode = 1;
});

const projectId = 'demo-edutrack';
process.env.CAMPUS_PROFILE_HISTORY_KEY = require('node:crypto').randomBytes(32).toString('base64');
const bucket = `${projectId}.appspot.com`;
const envs = ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST'];
if (envs.some(key => !/^(localhost|127\.0\.0\.1):\d+$/.test(process.env[key] || ''))) {
  throw new Error('Start the local Auth, Firestore and Storage emulators before running this test.');
}
// The local demo project has no cloud metadata server or ambient credentials.
process.env.METADATA_SERVER_DETECTION = 'none';
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId, storageBucket: bucket });
process.env.PAPER_MEDIA_SECRET = 'emulator-only-test-key-for-scoped-paper-media';
process.env.GMAIL_USER = 'sender@example.test';
process.env.GMAIL_APP_PASSWORD = 'emulator-placeholder';
const functionsRequire = createRequire(require.resolve('../functions/package.json'));
const { v1, getFirestore: getAdminFirestore } = functionsRequire('firebase-admin/firestore');
const { getAuth: getAdminAuth } = functionsRequire('firebase-admin/auth');
const { getApp: getAdminApp, deleteApp: deleteAdminApp } = functionsRequire('firebase-admin/app');
const grpc = functionsRequire('@grpc/grpc-js');
const [servicePath, servicePort] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
let metadataClient;
v1.FirestoreClient = class LocalFirestoreClient extends v1.FirestoreClient {
  constructor() {
    super({ servicePath, port: Number(servicePort), sslCreds: grpc.credentials.createInsecure() });
    metadataClient = this;
  }
  listDocuments(request, options) {
    return super.listDocuments(request, { ...options, otherArgs: { headers: { authorization: 'Bearer owner' } } });
  }
};
process.env.STORAGE_EMULATOR_HOST = 'http://' + process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const functions = require('../functions');
// Storage v9 uses GoogleAuth even for emulator requests. Only the Admin client
// uses the emulator identity. Client SDKs still authenticate as their test users.
const { OAuth2Client } = functionsRequire('google-auth-library');
const adminStorage = functionsRequire('firebase-admin/storage').getStorage().bucket().storage;
assert.equal(adminStorage.apiEndpoint, process.env.STORAGE_EMULATOR_HOST);
const emulatorIdentity = new OAuth2Client();
emulatorIdentity.setCredentials({ access_token: 'owner' });
adminStorage.storageTransport.authClient.cachedCredential = emulatorIdentity;
// The Firebase emulator mounts PATCH only at /b/... (GET and DELETE accept both paths).
adminStorage.interceptors.push({ resolved(options) {
  assert.equal(options.url.origin, process.env.STORAGE_EMULATOR_HOST);
  if (options.method === 'PATCH') options.url.pathname = options.url.pathname.replace(/^\/storage\/v1\/b\//, '/b/');
  return options;
} });
const { submission } = require('../functions/proctoring/submission');
const { canDownload } = require('../functions/submissionFiles');
const { studentPauseDate } = require('../functions/studentPause');
const { loadStudentNotificationEmails } = require('../functions/notificationEmail');
const db = getAdminFirestore();
const apps = [];

async function account(role, extra = {}, bind = true) {
  const app = initializeApp({ apiKey: 'local-test', projectId, storageBucket: bucket }, `${role}-${apps.length}`);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const { user } = await createUserWithEmailAndPassword(auth, `${app.name}@example.test`, 'ExampleLocalPassword123');
  const uid = user.uid;
  const firestore = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(firestore, host, Number(port));
  const storage = getStorage(app);
  const [storageHost, storagePort] = process.env.FIREBASE_STORAGE_EMULATOR_HOST.split(':');
  connectStorageEmulator(storage, storageHost, Number(storagePort));
  const photoURL = 'https://example.test/approved-fixture.jpg';
  const approvedPhoto = role === 'student' ? { studentProfileComplete: true, studentProfileVersion: 2, photoURL, studentPhoto: { status: 'approved', url: photoURL } } : {};
  const profile = { role, ...approvedPhoto, ...extra };
  await db.doc(`users/${uid}`).set(profile);
  await db.doc(`privacyConsents/${uid}/versions/2026-11-24`).set({ acceptedAt: new Date() });
  let token = (await user.getIdTokenResult()).claims;
  if (role === 'student' && bind) {
    const session = await checkBrowser(uid, token, 'a', token.auth_time);
    assert.equal(session.status, 'approved');
    const signed = await signInWithCustomToken(auth, session.ticket);
    token = (await signed.user.getIdTokenResult()).claims;
  }
  return { uid, auth: { uid, token }, firestore, storage, profile };
}

const crypto = require('node:crypto');
const keys = new Map();
function checkBrowser(uid, token, browser, login) {
  const secret = browser.repeat(64);
  const keyId = uid + browser;
  if (!keys.has(keyId)) keys.set(keyId, crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }));
  const { privateKey, publicKey } = keys.get(keyId);
  const bearer = Buffer.from(JSON.stringify([uid, login, browser])).toString('base64');
  const hash = crypto.createHash('sha256').update(bearer).digest('hex');
  const signature = crypto.sign('sha256', Buffer.from('campus-v2:' + secret + ':' + hash),
    { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64');
  return functions.studentDeviceAccess.run({
    auth: { uid, token: { ...token, auth_time: login } },
    rawRequest: { headers: { authorization: 'Bearer ' + bearer } },
    data: { type: 'check', secret, signature, publicKey: publicKey.export({type:'spki',format:'der'}).toString('base64') }
  });
}

async function verify() {
  const student = await account('student', { studentProfileComplete: false, phoneNumber: '0900000000', photoURL: null,
    studentPhoto: null, personalEmail: 'recovery@example.test' });
  const peer = await account('student', { studentProfileVersion: 1 });
  const teacher = await account('teacher', { displayName: 'Giáo viên chính' });
  const coTeacher = await account('teacher', { displayName: 'Giáo viên hỗ trợ' });
  const otherTeacher = await account('teacher');
  const parent = await account('parent', { studentId: student.uid, displayName: 'Phụ huynh mẫu',
    personalEmail: 'parent@example.test', phoneNumber: '0912345670' });
  const manager = await account('admin');
  {
    const deny = {code: 'permission-denied'};
    const deviceStudent = await account('student', {}, false);
    const { uid, firestore } = deviceStudent;
    const token = (await getAuth(firestore.app).currentUser.getIdTokenResult()).claims;
    const check = (secret, login) => checkBrowser(uid, token, secret, login);
    assert.equal((await check('a',token.auth_time)).status,'approved');
    assert.equal((await check('b',token.auth_time + 4)).status,'pending');
    const devices = 'studentDevices/' + uid;
    const req = (await getDoc(doc(manager.firestore,devices))).data();
    const pending = req.devices.find(d => d.status === 'pending');
    await assert.rejects(getDoc(doc(firestore,devices)), deny);
    const data = { type: 'approve', uid, active:req.active, id:pending.id, requestId:pending.requestId };
    await assert.rejects(functions.studentDeviceAccess.run({ auth:teacher.auth, data }),deny);
    const binding = await check('a',token.auth_time);
    const signed = await signInWithCustomToken(getAuth(firestore.app), binding.ticket);
    const claims = (await signed.user.getIdTokenResult()).claims;
    await getDocsFromServer(collection(firestore,'subjects'));
    const pulse = (mode) => functions.studentDeviceAccess.run({
      auth:{uid,token:claims},
      data:{type:'pulse',mode,tab:'a'.repeat(24),secret:'a'.repeat(64),revision:binding.revision}
    });
    for (const mode of ['exam','draft','upload','assignment']) {
      assert.equal((await pulse(mode)).status,'approved');
      await assert.rejects(functions.studentDeviceAccess.run({auth:manager.auth,data}),
        e=>e.code==='failed-precondition' && e.details.mode===mode);
      assert.equal((await db.doc(devices).get()).data().active,req.active);
    }
    await pulse('idle');
    await check('c',token.auth_time + 5);
    const second = (await db.doc(devices).get()).data().devices.find(d => d.status === 'pending' && d.id !== pending.id);
    const other = { ...data, id:second.id, requestId:second.requestId };
    await functions.studentDeviceAccess.run({ auth:manager.auth, data });
    await assert.rejects(functions.studentDeviceAccess.run({ auth:manager.auth, data:other }), e=>e.code==='failed-precondition');
    assert.equal((await pulse('idle')).status,'replaced');
    assert.equal((await check('c',token.auth_time + 5)).status,'cancelled');
    assert.equal((await check('a',token.auth_time)).status,'replaced');
    assert.equal((await check('b',token.auth_time + 4)).status,'approved');
    await assert.rejects(getDocsFromServer(collection(firestore,'subjects')),deny);
    await check('d',token.auth_time + 7);
    const changed = (await db.doc(devices).get()).data();
    const last = changed.devices.find(d => d.status === 'pending');
    await db.doc('users/'+uid).update({passwordChangedAtSeconds:token.auth_time + 8});
    await assert.rejects(functions.studentDeviceAccess.run({auth:manager.auth, data:{
      ...data, active:changed.active, id:last.id, requestId:last.requestId
    }}),e=>e.code==='failed-precondition');
    const after = (await db.doc(devices).get()).data();
    assert.equal(after.active,changed.active);
    assert.equal(after.events[0].type,'invalidated');
    await db.doc(devices).delete();
    await db.doc('users/' + uid).delete();
  }
  {
    const removed=await account('student');
    const uid=removed.uid;
    const cleanup=['users/'+uid,'studentPersonalProfiles/'+uid,'studentAvatarReviews/'+uid,'profileEvents/drop','notifications/drop'];
    const untouched=['profileEvents/stay','notifications/stay','examResults/retain-test','submissions/retain-test'];
    await Promise.all(cleanup.slice(1).map(path=>db.doc(path).set({studentId:uid,profileId:uid})));
    await Promise.all(untouched.map(path=>db.doc(path).set({studentId:path.endsWith('stay')?peer.uid:uid,score:8})));
    await functions.deleteManagedAccount.run({auth:manager.auth,data:{uid}});
    for(const path of [...cleanup,'profileControl/purge_'+uid])assert.equal((await db.doc(path).get()).exists,false);
    for(const path of untouched){assert.equal((await db.doc(path).get()).data().score,8);await db.doc(path).delete();}
    const {retryPurges}=functionsRequire('./profileCleanup');
    const queued=db.doc('profileControl/purge_'+uid);
    const liveMarker=db.doc('profileControl/purge_'+peer.uid);
    await queued.set({uid,pendingRemoval:true});
    await liveMarker.set({uid:peer.uid,pendingRemoval:true});
    await db.doc('profileEvents/retry').set({studentId:uid});
    await retryPurges(db);
    assert.equal((await db.doc('profileEvents/retry').get()).exists,false);
    assert.equal((await queued.get()).exists,false);
    assert.ok((await liveMarker.get()).exists);
    await liveMarker.delete();
    console.log('PASS: retry purges interrupted profile cleanup and skips existing accounts');
    console.log('PASS: scoped account cleanup preserves results, submissions and unrelated profiles');
  }
  const avatarName = '303bcd20-8132-4e78-8308-70afa03a0ad0.jpg';
  const avatarFile = ref(student.storage, `student-avatar-uploads/${student.uid}/${avatarName}`);
  const studentProfile = doc(student.firestore, `users/${student.uid}`);
  const setAvatar = (account, isOwnPhoto, fileName = avatarName) => functions.setStudentAvatar.run({
    auth: account.auth, data: { fileName, isOwnPhoto },
  });
  const reviewAvatar = (account, action, fileName = avatarName, reason) => functions.reviewStudentAvatar.run({
    auth: account.auth, data: { studentId: student.uid, action, fileName, reason },
  });
  const classroom = { studentIds: [student.uid, peer.uid], teacherId: teacher.uid, teacherIds: [coTeacher.uid] };
  await db.doc('subjects/python').set({ subjectName: 'Python' });
  await db.doc('classes/class').set({ ...classroom, className: 'Lớp Kiểm Thử', subjectId: 'python' });
  await db.doc('classes/not-enrolled').set({ studentIds: [], className: 'Lớp khác' });
  await db.doc('lessons/class-scope-fixture').set({ classId: 'class', teacherId: otherTeacher.uid, status: 'scheduled' });
  await db.doc('lessons/outside-class-fixture').set({ classId: 'not-enrolled', teacherId: teacher.uid, status: 'scheduled' });
  const assignedLessons = account => query(collection(account.firestore, 'lessons'), where('classId', '==', 'class'));
  assert.equal((await getDocs(assignedLessons(teacher))).size, 1);
  assert.equal((await getDocs(assignedLessons(coTeacher))).size, 1);
  await assert.rejects(getDocs(assignedLessons(otherTeacher)), { code: 'permission-denied' });
  await assert.rejects(getDocs(collection(teacher.firestore, 'lessons')), { code: 'permission-denied' });
  await assert.rejects(getDoc(doc(teacher.firestore, 'lessons/outside-class-fixture')), { code: 'permission-denied' });
  assert.equal((await getDocs(collection(manager.firestore, 'lessons'))).size, 2);
  await Promise.all(['class-scope-fixture', 'outside-class-fixture'].map(key => db.doc(`lessons/${key}`).delete()));
  await functions.syncStaffDirectory.run({ params: { uid: student.uid } });
  await assert.rejects(getDoc(doc(teacher.firestore, `users/${student.uid}`)), { code: 'permission-denied' });
  await assert.rejects(getDocs(collection(teacher.firestore, 'users')), { code: 'permission-denied' });
  const directoryRow = (await getDoc(doc(teacher.firestore, `staffDirectory/${student.uid}`))).data();
  assert.equal(directoryRow.role, 'student');
  assert.equal(directoryRow.personalEmail, undefined);
  assert.equal(directoryRow.email, undefined);
  await assert.rejects(getDoc(doc(student.firestore, `staffDirectory/${teacher.uid}`)), { code: 'permission-denied' });
  assert.equal((await getDoc(doc(manager.firestore, `users/${student.uid}`))).data().personalEmail, 'recovery@example.test');
  await assert.rejects(updateDoc(doc(teacher.firestore, `staffDirectory/${student.uid}`), { personalEmail: 'fixture' }),
    { code: 'permission-denied' });
  console.log('PASS: lesson reads follow the class assignment for primary and co-teachers');
  await db.doc('assignments/scope-work').set({ classId: 'class', teacherId: teacher.uid });
  await db.doc('submissions/scope-fixture').set({ assignmentId: 'scope-work', classId: 'class', studentId: student.uid, status: 'submitted' });
  const byField = (account, name, field, value) => getDocs(query(collection(account.firestore, name), where(field, '==', value)));
  assert.equal((await byField(coTeacher, 'submissions', 'assignmentId', 'scope-work')).size, 1);
  assert.equal((await byField(teacher, 'submissions', 'classId', 'class')).size, 1);
  assert.equal((await byField(otherTeacher, 'submissions', 'classId', 'class').then(() => 'allowed', e => e.code)), 'permission-denied');
  await assert.rejects(updateDoc(doc(otherTeacher.firestore, 'submissions/scope-fixture'), { grade: 9 }), { code: 'permission-denied' });
  await updateDoc(doc(coTeacher.firestore, 'submissions/scope-fixture'), { grade: 8 });
  await db.doc('risk_cases/scope-fixture').set({ classId: 'class', studentId: student.uid });
  assert.equal((await byField(teacher, 'risk_cases', 'classId', 'class')).size, 1);
  await assert.rejects(byField(otherTeacher, 'risk_cases', 'classId', 'class'), { code: 'permission-denied' });
  await assert.rejects(updateDoc(doc(otherTeacher.firestore, 'risk_cases/scope-fixture'), { notes: 'fixture' }), { code: 'permission-denied' });
  await db.doc('certificates/scope-fixture').set({ studentId: student.uid, classId: 'class', status: 'active' });
  await assert.rejects(setDoc(doc(teacher.firestore, 'certificates/teacher-fixture'), { studentId: student.uid }), { code: 'permission-denied' });
  assert.equal((await functions.listStudentCertificates.run({ auth: teacher.auth, data: { studentId: student.uid } })).length, 1);
  await assert.rejects(functions.listStudentCertificates.run({ auth: otherTeacher.auth, data: { studentId: student.uid } }), { code: 'permission-denied' });
  const examFixture = { teacherId: teacher.uid, classId: 'not-enrolled', recipientId: '', recipientIds: [] };
  await assert.rejects(setDoc(doc(teacher.firestore, 'exams/outside-scope-fixture'), examFixture), { code: 'permission-denied' });
  await setDoc(doc(teacher.firestore, 'exams/inside-scope-fixture'), { ...examFixture, classId: 'class' });
  await updateDoc(doc(teacher.firestore, 'exams/inside-scope-fixture'), { title: 'Updated exam' });
  await assert.rejects(updateDoc(doc(otherTeacher.firestore, 'exams/inside-scope-fixture'), { title: 'Denied' }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(doc(teacher.firestore, 'exams/inside-scope-fixture'), { classId: 'not-enrolled' }), { code: 'permission-denied' });
  const original = new Uint8Array([1, 2, 3]);
  for (const folder of ['exam_submissions', 'capstone_submissions']) {
    const reference = ref(peer.storage, `${folder}/scope-work/${peer.uid}/scope-fixture.zip`);
    // The peer's old onboarding profile is intentionally blocked. Use a fresh account for accepted uploads.
    await assert.rejects(uploadBytes(reference, original), { code: 'storage/unauthorized' });
  }
  const fileOwner = await account('student');
  for (const folder of ['exam_submissions', 'capstone_submissions']) {
    const reference = ref(fileOwner.storage, `${folder}/scope-work/${fileOwner.uid}/scope-fixture.zip`);
    await assert.rejects(uploadBytes(reference, original), { code: 'storage/unauthorized' });
  }
  const accountScope = await account('teacher');
  await assert.rejects(functions.setAccountAccess.run({ auth: teacher.auth, data: { uid: accountScope.uid, suspended: true } }), { code: 'permission-denied' });
  await functions.setAccountAccess.run({ auth: manager.auth, data: { uid: accountScope.uid, suspended: true } });
  assert.equal((await getAdminAuth().getUser(accountScope.uid)).disabled, true);
  await assert.rejects(getDocs(collection(accountScope.firestore, 'classes')), { code: 'permission-denied' });
  await functions.setAccountAccess.run({ auth: manager.auth, data: { uid: accountScope.uid, suspended: false } });
  assert.equal((await getAdminAuth().getUser(accountScope.uid)).disabled, false);
  await assert.rejects(getDocs(collection(accountScope.firestore, 'classes')), { code: 'permission-denied' });
  await Promise.all(['assignments/scope-work', 'submissions/scope-fixture', 'risk_cases/scope-fixture',
    'certificates/scope-fixture', 'exams/inside-scope-fixture'].map(path => db.doc(path).delete()));
  console.log('PASS: teacher work and support scope, certificate issuance, immutable uploads and suspended accounts');


  const temporary = await account('teacher', { forcePasswordChange: true });
  const temporaryAuth = getAuth(temporary.firestore.app);
  const sessionToken = await temporaryAuth.currentUser.getIdToken();
  const authContext = { uid: temporary.uid, token: await getAdminAuth().verifyIdToken(sessionToken) };
  const changePassword = data => functions.changeRequiredPassword.run({ auth: authContext, data: { apiKey: 'local-test', ...data } });
  const sessionProfile = db.doc(`users/${temporary.uid}`);
  await sessionProfile.update({ accessChangedAtSeconds: authContext.token.auth_time + 1 });
  await assert.rejects(changePassword({ currentPassword: 'ExampleLocalPassword123', newPassword: 'ChangedLocalPassword123' }), { code: 'permission-denied' });
  assert.equal((await sessionProfile.get()).data().passwordResetLock, undefined);
  await sessionProfile.update({ accessChangedAtSeconds: authContext.token.auth_time });
  console.log('PASS: forced password change requires a current login before taking the lock');
  const authProfile = doc(temporary.firestore, 'users', temporary.uid);
  assert.equal((await getDoc(authProfile)).data().forcePasswordChange, true);
  await assert.rejects(updateDoc(authProfile, { forcePasswordChange: false }), { code: 'permission-denied' });
  await assert.rejects(getDocs(collection(temporary.firestore, 'classes')), { code: 'permission-denied' });
  await assert.rejects(functions.readClassTeacherAvatars.run({ auth: authContext, data: { classIds: ['class'] } }), { code: 'failed-precondition' });
  await assert.rejects(changePassword({ currentPassword: 'WrongLocalPassword123', newPassword: 'ChangedLocalPassword123' }), { code: 'failed-precondition' });
  assert.equal((await db.doc(`users/${temporary.uid}`).get()).data().forcePasswordChange, true);
  assert.deepEqual(await changePassword({ currentPassword: 'ExampleLocalPassword123', newPassword: 'ChangedLocalPassword123' }), { success: true });
  assert.equal((await db.doc(`users/${temporary.uid}`).get()).data().forcePasswordChange, false);
  await assert.rejects(getDocs(collection(temporary.firestore, 'classes')), { code: 'permission-denied' });
  await assert.rejects(functions.readClassTeacherAvatars.run({ auth: authContext, data: { classIds: ['class'] } }), { code: 'failed-precondition' });
  await temporaryAuth.signOut();
  assert.equal(temporaryAuth.currentUser, null);
  await assert.rejects(signInWithEmailAndPassword(temporaryAuth, authContext.token.email, 'ExampleLocalPassword123'));
  await new Promise(resolve => setTimeout(resolve, 1100));
  await signInWithEmailAndPassword(temporaryAuth, authContext.token.email, 'ChangedLocalPassword123');
  assert.ok((await getDocs(collection(temporary.firestore, 'classes'))).size >= 2);
  console.log('PASS: temporary password gates Firestore and callables until Firebase Auth changes the password');

  const enrollmentClass = db.doc('classes/new-enrollment');
  await enrollmentClass.set({ className: 'Lớp nhập học', type: 'pathway', teacherId: teacher.uid });
  const createManaged = (actor, data) => functions.createManagedAccount.run({ auth: actor.auth, data });
  const enrollment = {
    personalEmail: ' Personal@Example.test ',
    displayName: 'Học viên nhập học', roles: ['student'], password: 'ExampleLocalPassword123',
    studentProfile: { birthDate: '2011-11-25', phoneNumber: '0912345678', schoolName: 'THCS Mẫu' },
    studentClassId: enrollmentClass.id, studentClassName: 'Lớp nhập học', studentEnrollmentDate: '2026-12-10',
  };
  const enrollmentEmail = 'personal@example.test';
  await assert.rejects(createManaged(teacher, enrollment), { code: 'permission-denied' });
  await assert.rejects(createManaged(manager, { ...enrollment, personalEmail: '' }), { code: 'invalid-argument' });
  await assert.rejects(createManaged(manager, { ...enrollment, email: 'enrollment@example.test' }), { code: 'invalid-argument' });
  await assert.rejects(createManaged(manager, { ...enrollment, studentEnrollmentDate: '2026-02-30' }), { code: 'invalid-argument' });
  await assert.rejects(createManaged(manager, { ...enrollment, studentClassName: 'Tên lớp cũ' }), { code: 'failed-precondition' });
  await assert.rejects(getAdminAuth().getUserByEmail(enrollmentEmail), { code: 'auth/user-not-found' });
  const { uid: enrollmentId, email: loginEmail } = await createManaged(manager, enrollment);
  assert.equal(loginEmail, enrollmentEmail);
  assert.equal((await getAdminAuth().getUserByEmail(enrollmentEmail)).uid, enrollmentId);
  const enrolled = (await db.doc(`users/${enrollmentId}`).get()).data();
  const { updatedAt, ...enrollmentProfile } = (await db.doc(`studentPersonalProfiles/${enrollmentId}`).get()).data();
  assert.ok(updatedAt);
  assert.equal(enrolled.email, enrollmentEmail);
  assert.equal(enrolled.personalEmail, enrollmentEmail);
  assert.equal(enrolled.birthDate, undefined);
  assert.equal(enrolled.phoneNumber, undefined);
  assert.deepEqual(enrollmentProfile, enrollment.studentProfile);
  assert.deepEqual((await enrollmentClass.get()).data().studentIds, [enrollmentId]);
  assert.equal((await enrollmentClass.get()).data().studentEnrollmentDates[enrollmentId], '2026-12-10');
  await assert.rejects(createManaged(manager, enrollment), { code: 'already-exists' });
  const classIn = (actor, action, fields) => functions.classInAccount.run({
    auth: actor.auth, data: { classId: enrollmentClass.id, action, ...fields },
  });
  const classInLogin = { name: 'Tài khoản mẫu', countryCode: '+84', phone: '0912345678' };
  const classInPassword = 'Synthetic ClassIn Password';
  assert.deepEqual(await classIn(teacher, 'readSummary'), { account: null });
  await classIn(manager, 'save', { ...classInLogin, password: classInPassword });
  assert.deepEqual(await classIn(teacher, 'readSummary'), { account: classInLogin });
  assert.deepEqual(await classIn(teacher, 'read'), { account: { ...classInLogin, password: classInPassword } });
  await assert.rejects(classIn(otherTeacher, 'readSummary'), { code: 'permission-denied' });
  const studentClass = doc(student.firestore, 'classes/class');
  const details = { displayName: 'Học viên mẫu', birthDate: '2010-11-24', phoneNumber: '+84 912 345 678',
    schoolName: '  THPT Kiểm Thử  ', contactEmail: 'student-contact@example.test', confirmed: true };
  const submitDetails = (account, data = details) => functions.saveStudentPersonalProfile.run({ auth: account.auth, data });
  const personal = account => doc(account.firestore, `studentPersonalProfiles/${student.uid}`);
  await assert.rejects(updateDoc(studentProfile, { studentProfileComplete: true }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(doc(peer.firestore, `users/${peer.uid}`), { studentProfileVersion: 2 }), { code: 'permission-denied' });
  await assert.rejects(getDoc(doc(peer.firestore, 'classes/class')), { code: 'permission-denied' });
  await assert.rejects(functions.listStudentExamResults.run({ auth: peer.auth, data: {} }), { code: 'failed-precondition' });
  await assert.rejects(submitDetails(teacher), { code: 'permission-denied' });
  await assert.rejects(submitDetails(student, { ...details, confirmed: false }), { code: 'failed-precondition' });
  await assert.rejects(submitDetails(peer, { ...details, contactEmail: undefined }), { code: 'failed-precondition' });
  await assert.rejects(submitDetails(peer, { ...details, contactEmail: 'bad-email' }), { code: 'invalid-argument' });
  assert.deepEqual(await submitDetails(student, { action: 'readAccountDetails' }), { classNames: ['Lớp Kiểm Thử'] });
  const readOverview = account => submitDetails(account, { action: 'readProfileOverview', studentId: student.uid });
  const overview = await readOverview(student);
  assert.deepEqual(overview.guardian, { name: 'Phụ huynh mẫu', email: 'parent@example.test', phone: '0912345670' });
  assert.deepEqual(overview.classes, [{
    id: 'class', name: 'Lớp Kiểm Thử', course: 'Python', teachers: ['Giáo viên chính', 'Giáo viên hỗ trợ'], status: 'active',
  }]);
  assert.equal((await readOverview(peer)).guardian, null);
  await assert.rejects(readOverview(parent), { code: 'permission-denied' });
  await assert.rejects(submitDetails(student, { ...details, birthDate: '2010-02-31' }), { code: 'invalid-argument' });
  await assert.rejects(submitDetails(student, { ...details, phoneNumber: 'abc' }), { code: 'invalid-argument' });
  await assert.rejects(submitDetails(student, { ...details, schoolName: '  ' }), { code: 'invalid-argument' });
  await assert.rejects(setAvatar(student, true), { code: 'failed-precondition' });
  const officeDetails = { guardianName: '', relationship: 'Mẹ', phone: '', email: '', enrolledOn: '2026-09-05' };
  await setDoc(personal(manager), { officeDetails, updatedAt: serverTimestamp() }, { merge: true });
  await assert.rejects(setDoc(personal(student), { officeDetails, updatedAt: serverTimestamp() }, { merge: true }), { code: 'permission-denied' });
  await submitDetails(student, { ...details, contactEmail: undefined });
  await submitDetails(student, { ...details, contactEmail: 'ignored@example.test' });
  await submitDetails(peer, { ...details, displayName: 'Học viên cũ' });
  const updatedPeer = (await getDoc(doc(peer.firestore, `users/${peer.uid}`))).data();
  assert.equal(updatedPeer.photoURL, peer.profile.photoURL);
  assert.equal(updatedPeer.personalEmail, undefined);
  const updatedProfile = (await getDoc(studentProfile)).data();
  assert.equal(updatedProfile.studentProfileComplete, true);
  assert.equal(updatedProfile.studentProfileVersion, 2);
  assert.equal(updatedProfile.displayName, details.displayName);
  assert.equal(updatedProfile.personalEmail, 'recovery@example.test');
  assert.equal(updatedProfile.phoneNumber, undefined);
  const savedDetails = (await getDoc(personal(student))).data();
  assert.equal(savedDetails.birthDate, details.birthDate);
  assert.equal(savedDetails.phoneNumber, '+84912345678');
  assert.equal(savedDetails.schoolName, details.schoolName.trim());
  assert.equal(savedDetails.contactEmail, undefined);
  const emails = await loadStudentNotificationEmails(db, [[student.uid, updatedProfile], [peer.uid, updatedPeer]]);
  assert.equal(emails.get(student.uid), updatedProfile.personalEmail);
  assert.equal(emails.get(peer.uid), details.contactEmail);
  assert.deepEqual(savedDetails.officeDetails, officeDetails);
  await updateDoc(personal(manager), { officeDetails: { ...officeDetails, relationship: 'Người giám hộ' }, updatedAt: serverTimestamp() });
  assert.equal((await getDoc(personal(student))).data().officeDetails.relationship, 'Người giám hộ');
  await assert.rejects(getDoc(personal(peer)), { code: 'permission-denied' });
  await assert.rejects(getDoc(personal(parent)), { code: 'permission-denied' });
  await assert.rejects(getDoc(personal(teacher)), { code: 'permission-denied' });
  assert.ok((await getDoc(personal(manager))).exists());
  await assert.rejects(updateDoc(personal(student), { schoolName: 'Thay đổi trực tiếp' }), { code: 'permission-denied' });
  console.log('PASS: required personal details, approved legacy photo preserved and private data limited to account owner and admin');
  await assert.rejects(updateDoc(studentProfile, { studentPhoto: { confirmedAt: new Date() } }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(studentProfile, { photoURL: 'https://example.test/image.jpg' }), { code: 'permission-denied' });
  await assert.rejects(getDoc(studentClass), { code: 'permission-denied' });
  const jpeg = readFileSync('public/brand/artwork/light-tech-no-text.jpg');
  await assert.rejects(uploadBytes(ref(student.storage, `profile-avatars/${student.uid}/${avatarName}`), jpeg,
    { contentType: 'image/jpeg' }), { code: 'storage/unauthorized' });
  await uploadBytes(avatarFile, jpeg, { contentType: 'image/jpeg' });
  await assert.rejects(setAvatar(student, false), { code: 'invalid-argument' });
  await assert.rejects(setAvatar(peer, true), { code: 'not-found' });
  await assert.rejects(setAvatar(parent, true), { code: 'permission-denied' });
  assert.deepEqual(await setAvatar(student, true), { status: 'pending' });
  assert.equal((await getDoc(studentProfile)).data().photoURL, undefined);
  assert.ok((await getDoc(studentClass)).exists());
  await assert.rejects(updateDoc(studentProfile, { personalEmail: 'unverified@example.test' }), { code: 'permission-denied' });
  assert.deepEqual(await functions.listStudentExamResults.run({ auth: student.auth, data: {} }), []);
  const assignmentWindow = {
    assignmentFormat: 'file_upload', opensAt: new Date(Date.now() - 60_000),
    closesAt: new Date(Date.now() + 60 * 60_000)
  };
  await db.doc('assignments/photo-check').set({ classId: 'class', ...assignmentWindow });
  const issueUpload = (account, assignmentId, bytes = 1) => functions.authorizeAssignmentUpload.run({
    auth: account.auth, data: { assignmentId, name: 'test.pdf', bytes },
  });
  const learningFile = ref(student.storage, (await issueUpload(student, 'photo-check')).path);
  await uploadBytes(learningFile, new Uint8Array([1]));
  const laterFile = ref(student.storage, (await issueUpload(student, 'photo-check', 2)).path);
  await assert.rejects(reviewAvatar(teacher, 'view'), { code: 'permission-denied' });
  const avatarReview = await reviewAvatar(manager, 'view');
  assert.equal(avatarReview.preview, jpeg.toString('base64'));
  await assert.rejects(reviewAvatar(manager, 'reject'), { code: 'invalid-argument' });
  await reviewAvatar(manager, 'reject', avatarName, 'Hãy dùng ảnh rõ mặt.');
  await assert.rejects(getDoc(studentClass), { code: 'permission-denied' });
  await assert.rejects(functions.listStudentExamResults.run({ auth: student.auth, data: {} }), { code: 'failed-precondition' });
  await assert.rejects(uploadBytes(laterFile, new Uint8Array([2])), { code: 'storage/unauthorized' });
  await db.doc('assignments/photo-check').delete();
  assert.equal((await getDoc(doc(student.firestore, `studentAvatarReviews/${student.uid}`))).data().reason, 'Hãy dùng ảnh rõ mặt.');
  await assert.rejects(getDoc(doc(peer.firestore, `studentAvatarReviews/${student.uid}`)), { code: 'permission-denied' });
  await assert.rejects(setAvatar(student, true), { code: 'failed-precondition' });
  const duplicate = '69204b0c-4fa5-428e-9e7f-0e54801d1e51.jpg';
  await uploadBytes(ref(student.storage, `student-avatar-uploads/${student.uid}/${duplicate}`), jpeg, { contentType: 'image/jpeg' });
  await assert.rejects(setAvatar(student, true, duplicate), /Ảnh này đã bị từ chối/);
  const replacement = 'bce01295-055e-43d5-ac29-b5f0bbb3ca20.jpg';
  const anotherJpeg = readFileSync('public/brand/artwork/hero-mascot-no-text.jpg');
  await uploadBytes(ref(student.storage, `student-avatar-uploads/${student.uid}/${replacement}`), anotherJpeg, { contentType: 'image/jpeg' });
  await setAvatar(student, true, replacement);
  assert.ok((await getDoc(studentClass)).exists());
  await assert.rejects(reviewAvatar(manager, 'approve'), { code: 'aborted' });
  await reviewAvatar(manager, 'approve', replacement);
  const firstApproval = (await getDoc(studentProfile)).data();
  const portraitFor = (account, url) => functions.readProfileImage.run({ auth: account?.auth, data: { url } });
  assert.equal(new URL(firstApproval.photoURL).search, '');
  assert.equal((await portraitFor(student, firstApproval.photoURL)).image, 'data:image/jpeg;base64,' + anotherJpeg.toString('base64'));
  assert.ok((await getDoc(studentClass)).exists());
  await reviewAvatar(manager, 'reject', replacement, 'Hãy tải ảnh của chính mình.');
  await assert.rejects(getDoc(studentClass), { code: 'permission-denied' });
  const finalReplacement = '68861fcd-6666-4357-97fa-8f12f5bf6a37.jpg';
  await uploadBytes(ref(student.storage, `student-avatar-uploads/${student.uid}/${finalReplacement}`), jpeg, { contentType: 'image/jpeg' });
  await setAvatar(student, true, finalReplacement);
  await reviewAvatar(manager, 'approve', finalReplacement);
  const savedPhoto = (await getDoc(studentProfile)).data();
  assert.equal(savedPhoto.studentPhoto.url, savedPhoto.photoURL);
  assert.equal(savedPhoto.studentPhoto.status, 'approved');
  await assert.rejects(portraitFor(student, firstApproval.photoURL), { code: 'permission-denied' });
  await assert.rejects(portraitFor(null, savedPhoto.photoURL), { code: 'unauthenticated' });
  await assert.rejects(portraitFor(peer, savedPhoto.photoURL), { code: 'permission-denied' });
  assert.equal((await portraitFor(manager, savedPhoto.photoURL)).image, 'data:image/jpeg;base64,' + jpeg.toString('base64'));
  assert.equal((await portraitFor(student, savedPhoto.photoURL + '?alt=media&token=legacy')).image, 'data:image/jpeg;base64,' + jpeg.toString('base64'));
  console.log('PASS: scoped profile images preserve exact bytes and support legacy URLs');
  await db.doc('lessons/portrait-report').set({
    classId: 'class', periodicStudentReports: { [student.uid]: { isPublished: true } },
  });
  const reportPortrait = viewer => functions.readReportStudentPortrait.run({
    auth: viewer.auth, data: { lessonId: 'portrait-report', studentId: student.uid },
  });
  for (const viewer of [manager, teacher, coTeacher, student, parent]) {
    assert.deepEqual(await reportPortrait(viewer), { portrait: `data:image/jpeg;base64,${jpeg.toString('base64')}` });
  }
  await assert.rejects(reportPortrait(otherTeacher), { code: 'permission-denied' });
  const roster = db.doc('classes/class');
  await roster.update({ teacherIds: [] });
  await assert.rejects(reportPortrait(coTeacher), { code: 'permission-denied' });
  await roster.update({ teacherIds: classroom.teacherIds });
  const guardian = db.doc(`users/${parent.uid}`);
  await guardian.update({ studentId: peer.uid });
  await assert.rejects(reportPortrait(parent), { code: 'permission-denied' });
  await guardian.update({ studentId: student.uid });
  assert.ok((await reportPortrait(parent)).portrait);
  console.log('PASS: report portrait access follows current staff and guardian assignments');
  console.log('PASS: report portrait export reads the actual approved JPEG from Storage under report permissions');
  console.log('PASS: access starts after upload, stops after rejection, and resumes only after a different photo is submitted');
  {
    const desk=(account,data)=>functions.profileDesk.run({auth:account.auth,data});
    const history=()=>desk(manager,{action:'list',studentId:student.uid});
    await assert.rejects(desk(student,{action:'list'}),{code:'permission-denied'});
    await assert.rejects(desk(teacher,{action:'configure'}),{code:'permission-denied'});
    await submitDetails(student,{...details,schoolName:'Campus Test'});
    const log=(await history()).events.find(e=>e.kind==='change'&&e.fields.some(f=>f.label==='Trường học'));
    assert.ok(log.restore && !JSON.stringify(log).includes('Campus Test'));
    const fire=async key=>functions.processProfileEvent.run({params:{key},data:await db.doc('profileEvents/'+key).get()});
    const protectedLog=db.doc('profileEvents/'+log.key);
    const eventData=(await protectedLog.get()).data();
    assert.ok(eventData.rollback && !JSON.stringify(eventData).includes('Campus Test') && !JSON.stringify(eventData).includes(details.schoolName.trim()));
    await fire(log.key); await fire(log.key);
    assert.ok((await db.doc('notifications/profile_'+log.key+'_'+manager.uid).get()).exists);
    await assert.rejects(getDoc(doc(student.firestore,'profileEvents/'+log.key)),{code:'permission-denied'});
    await desk(manager,{action:'restore',key:log.key});
    assert.equal((await getDoc(personal(student))).data().schoolName,details.schoolName.trim());
    assert.equal((await protectedLog.get()).data().rollback,undefined);
    await assert.rejects(desk(manager,{action:'restore',key:log.key}),{code:'failed-precondition'});
    console.log('PASS: private history, masked updates, notifications and guarded restore');
    const upload=async name=>{
      const file=require('node:crypto').randomUUID()+'.jpg';
      await uploadBytes(ref(student.storage,'student-avatar-uploads/'+student.uid+'/'+file),readFileSync('public/brand/avatar-guide/'+name+'.jpg'),{contentType:'image/jpeg'});
      await setAvatar(student,true,file);
      const event=(await history()).events.find(e=>e.kind==='upload');
      await fire(event.key); await fire(event.key);
      return file;
    };
    const retry=await upload('covered-face');
    assert.equal((await reviewAvatar(manager,'view')).analysis.kind,'retake');
    await desk(student,{action:'appeal',key:retry});
    assert.ok((await history()).queue[0].urgent);
    assert.equal((await reportPortrait(parent)).portrait,'data:image/jpeg;base64,'+jpeg.toString('base64'));
    await reviewAvatar(manager,'reject',retry,'Ảnh không rõ.');
    assert.equal((await getDoc(studentProfile)).data().photoURL,savedPhoto.photoURL);
    const configure=(mode,limit)=>desk(manager,{action:'configure',mode,limit,days:30});
    await configure('auto',0);
    const fallback=await upload('clear-portrait');
    assert.equal((await reviewAvatar(manager,'view')).analysis.kind,'manual');
    await reviewAvatar(manager,'reject',fallback,'Ảnh khác');
    await configure('auto',20);
    await upload('covered-face');
    await upload('clear-portrait');
    const approved=(await history()).events.find(e=>e.kind==='auto');
    assert.ok(approved.restore);
    await desk(manager,{action:'restore',key:approved.key});
    assert.equal((await getDoc(studentProfile)).data().photoURL,savedPhoto.photoURL);
    await configure('assist',200);
    console.log('PASS: local AI, duplicate deliveries, appeal, quota fallback, automatic approval and portrait restore');
  }
  const teacherPhoto = 'https://example.test/teacher.jpg';
  const coTeacherPhoto = 'https://example.test/co-teacher.jpg';
  await Promise.all([
    db.doc(`users/${teacher.uid}`).update({ photoURL: teacherPhoto }),
    db.doc(`users/${coTeacher.uid}`).update({ photoURL: coTeacherPhoto }),
    db.doc('classes/avatar-scope').set({ ...classroom, teacherIds: [coTeacher.uid, student.uid] }),
  ]);
  const classPhotos = auth => functions.readClassTeacherAvatars.run({ auth, data: { classId: 'avatar-scope' } });
  const visitor = await account('student');
  const expectedPhotos = { [teacher.uid]: teacherPhoto, [coTeacher.uid]: coTeacherPhoto };
  assert.deepEqual(await classPhotos(student.auth), expectedPhotos);
  assert.deepEqual(await classPhotos(parent.auth), expectedPhotos);
  await assert.rejects(classPhotos(visitor.auth), { code: 'permission-denied' });
  await assert.rejects(classPhotos(undefined), { code: 'unauthenticated' });
  console.log('PASS: enrolled students and linked parents receive only class staff avatars');
  await db.doc('classes/team-scope').set({ ...classroom, studentIds: [...classroom.studentIds, visitor.uid] });
  await db.doc('capstone_projects/team-scope').set({ classId: 'team-scope', type: 'GROUP',
    groups: [{ memberIds: [student.uid, peer.uid] }, { memberIds: [visitor.uid] }] });
  const teamProfiles = auth => functions.readCapstoneTeamProfiles.run({ auth, data: { projectId: 'team-scope' } });
  assert.deepEqual(await teamProfiles(student.auth), [{ key: peer.uid, displayName: 'Học viên cũ', photoURL: peer.profile.photoURL }]);
  assert.deepEqual(await teamProfiles(visitor.auth), []);
  await assert.rejects(teamProfiles(parent.auth), { code: 'permission-denied' });
  await db.doc('classes/team-scope').update({ studentIds: [student.uid, visitor.uid] });
  assert.deepEqual(await teamProfiles(student.auth), []);
  await db.doc('classes/team-scope').update({ studentIds: [visitor.uid] });
  await assert.rejects(teamProfiles(student.auth), { code: 'permission-denied' });
  console.log('PASS: team access follows current class membership');
  console.log('PASS: student sees only display names and approved photos of project teammates');
  const opensAt = Date.now() + 2500;
  const imagePath = `exam-question-images/${teacher.uid}/test-diagram`;
  await uploadBytes(ref(teacher.storage, imagePath), new Uint8Array([1, 2, 3]), { contentType: 'image/png' });
  await assert.rejects(deleteObject(ref(otherTeacher.storage, imagePath)), { code: 'storage/unauthorized' });
  await assert.rejects(deleteObject(ref(teacher.storage, imagePath)), { code: 'storage/unauthorized' });
  const removableImage = ref(manager.storage, `exam-question-images/${manager.uid}/admin-fixture`);
  await uploadBytes(removableImage, new Uint8Array([1]), { contentType: 'image/png' });
  await deleteObject(removableImage);
  await assert.rejects(getMetadata(ref(student.storage, imagePath)), { code: 'storage/unauthorized' });
  const { url: imageUrl } = await functions.paperMedia.run({
    auth: teacher.auth, data: { path: imagePath, finalizeUpload: true },
  });
  const [protectedImage] = await adminStorage.bucket(bucket).file(imagePath).getMetadata();
  assert.equal(protectedImage.cacheControl, 'private, no-store');
  // Emulator stores downloadTokens separately from custom metadata. Check the removal PATCH in privateFile.test.js.
  assert.equal(new URL(imageUrl).search, '');
  console.log('PASS: finalized paper images use private cache policy and token-free references');
  const exam = {
    classId: 'class', teacherId: teacher.uid, title: 'Test', opensAt: Timestamp.fromMillis(opensAt),
    closesAt: Timestamp.fromMillis(opensAt + 600000), durationMinutes: 10, paperMode: 'multiple',
    paperDistribution: 'balanced', paperAssignments: {},
    paperVariants: [
      { code: 'A01', mcQuestions: [{ questionText: 'One', correctAnswer: 'A', questionImages: [{ url: imageUrl }] }] },
      { code: 'A02', mcQuestions: [{ questionText: 'Two', correctAnswer: 'B', questionImages: [{ url: imageUrl }] }] },
    ],
  };
  await setDoc(doc(teacher.firestore, 'exams/exam'), exam);
  const examSource = db.doc('exams/exam');
  await functions.syncExamMediaReferences.run({ authId: teacher.uid, params: { recordId: 'exam' },
    data: { after: await examSource.get() } });
  const staffRead = account => functions.paperMedia.run({ auth: account.auth, data: { path: imagePath } });
  assert.equal((await staffRead(coTeacher)).image, 'AQID');
  await assert.rejects(staffRead(otherTeacher), { code: 'permission-denied' });
  const forgedRecord = db.doc('question_bank/untrusted-reference');
  await forgedRecord.set({ questionImages: [{ url: imageUrl }] });
  await functions.syncQuestionMediaReferences.run({ authId: otherTeacher.uid, params: { recordId: forgedRecord.id },
    data: { after: await forgedRecord.get() } });
  await assert.rejects(staffRead(otherTeacher), { code: 'permission-denied' });
  await forgedRecord.delete();
  await assert.rejects(functions.paperMedia.run({ auth: otherTeacher.auth, data: { path: imagePath, finalizeUpload: true } }),
    { code: 'permission-denied' });
  const coTeacherExams = await getDocs(query(collection(coTeacher.firestore, 'exams'), where('classId', '==', 'class')));
  assert.ok(coTeacherExams.docs.some(entry => entry.id === 'exam'));
  await setDoc(doc(teacher.firestore, `examAuthorDrafts/${teacher.uid}`), { revision: 'local-draft', values: { title: 'Draft' } });
  assert.equal((await getDoc(doc(teacher.firestore, `examAuthorDrafts/${teacher.uid}`))).data().values.title, 'Draft');
  await assert.rejects(getDoc(doc(student.firestore, `examAuthorDrafts/${teacher.uid}`)), { code: 'permission-denied' });
  await assert.rejects(getDoc(doc(otherTeacher.firestore, `examAuthorDrafts/${teacher.uid}`)), { code: 'permission-denied' });
  await functions.notifyLearnerExamCreated.run({ id: 'test-new-exam', params: { examId: 'exam' }, data: { data: () => exam } });
  await functions.notifyLearnerExamCreated.run({ id: 'test-new-exam', params: { examId: 'exam' }, data: { data: () => exam } });
  assert.equal((await db.doc(`notifications/learner_test-new-exam_${student.uid}`).get()).data().examId, 'exam');
  await functions.syncLearnerExam.run({ params: { examId: 'exam' } });
  const metadata = await getDoc(doc(student.firestore, 'learnerExams/exam'));
  assert.equal(metadata.data().paperVariants, undefined);
  await new Promise(resolve => setTimeout(resolve, Math.max(0, opensAt - Date.now() + 50)));
  const paper = account => functions.readExamPaper.run({ auth: account.auth, data: { examId: 'exam', mode: 'take' } });
  const start = account => functions.readExamPaper.run({ auth: account.auth, data: { examId: 'exam', mode: 'start' } });
  // Use the same open exam and student for both checks to isolate the allowed entry state.
  const entry = doc(student.firestore, `examResults/exam_${student.uid}`);
  const identity = { examId: 'exam', studentId: student.uid };
  await assert.rejects(setDoc(entry, { ...identity, status: 'in_progress' }), { code: 'permission-denied' });
  await setDoc(entry, { ...identity, status: 'preflight' });
  assert.equal((await getDoc(entry)).data().status, 'preflight');
  const waiting = await paper(student);
  assert.equal(waiting.preflight, true);
  assert.equal(waiting.mcQuestions, undefined);
  const [{ paper: first }, { paper: second }] = await Promise.all([start(student), start(peer)]);
  assert.notEqual(first.paperCode, second.paperCode);
  assert.equal(first.mcQuestions[0].correctAnswer, undefined);
  const ticket = first.mcQuestions[0].questionImages[0].url.replace('/paper-media/', '');
  const getImage = account => functions.paperMedia.run({ auth: account?.auth, data: { path: imagePath, ticket } });
  await assert.rejects(getImage(), { code: 'unauthenticated' });
  await assert.rejects(getImage(peer), { code: 'permission-denied' });
  assert.deepEqual(await getImage(student), { contentType: 'image/png', image: 'AQID' });
  const key = `examResults/exam_${student.uid}`;
  const attempt = doc(student.firestore, key);
  const answers = { mcAnswers: [first.paperCode === 'A01' ? 'A' : 'B'] };
  await updateDoc(attempt, { answers, answersSavedAt: Date.now() });
  await disableNetwork(student.firestore);
  await enableNetwork(student.firestore);
  assert.equal((await paper(student)).paperCode, first.paperCode);
  assert.deepEqual((await getDoc(attempt)).data().answers, answers);
  assert.deepEqual(await submission({ db, root: db.doc('examMonitoring/exam'), examId: 'exam', uid: student.uid,
    classroom, data: { action: 'requestSubmission', answers }, now: Date.now(), student: true }), { status: 'completed' });
  await updateDoc(doc(teacher.firestore, key), { status: 'graded', score: 8, gradedAt: new Date(), isPublished: false });
  for (const changed of [{ examId: 'outside-exam' }, { classId: 'not-enrolled' }, { studentId: peer.uid }, { teacherId: otherTeacher.uid }]) {
    await assert.rejects(updateDoc(doc(teacher.firestore, key), changed), { code: 'permission-denied' });
  }
  const parentResults = () => functions.listParentExamResults.run({ auth: parent.auth, data: {} });
  const studentResults = () => functions.listStudentExamResults.run({ auth: student.auth, data: {} });
  assert.deepEqual(await parentResults(), []);
  await assert.rejects(getDoc(doc(parent.firestore, key)), { code: 'permission-denied' });
  await assert.rejects(getDoc(attempt), { code: 'permission-denied' });
  await assert.rejects(getDocs(query(collection(student.firestore, 'examResults'), where('studentId', '==', student.uid))),
    { code: 'permission-denied' });
  assert.deepEqual((await studentResults())[0], { key: attempt.id, examId: 'exam', status: 'graded', submissionState: 'completed' });
  const draft = (await db.doc(key).get()).data();
  await updateDoc(doc(teacher.firestore, key), { isPublished: true });
  const published = (await db.doc(key).get()).data();
  await functions.notifyLearnerExamPublished.run({ id: 'test-publish', time: new Date().toISOString(),
    data: { before: { data: () => draft }, after: { data: () => published } } });
  const revision = `parentExamRevisions/${student.uid}`;
  assert.equal((await getDoc(doc(parent.firestore, revision))).data().revision, 'test-publish');
  await assert.rejects(getDoc(doc(otherTeacher.firestore, revision)), { code: 'permission-denied' });
  assert.equal((await parentResults())[0].score, 8);
  assert.equal((await studentResults())[0].score, 8);
  const review = await functions.readExamPaper.run({ auth: parent.auth, data: { examId: 'exam', mode: 'review' } });
  assert.equal(review.paperCode, first.paperCode);
  assert.equal(review.answerKeyAvailable, false);
  assert.equal(review.mcQuestions, undefined);
  assert.equal(review.reviewResult.answers, undefined);
  await db.doc('examResults/old').set({ examId: 'old', studentId: student.uid, status: 'graded', score: 7, gradedAt: new Date() });
  assert.equal((await parentResults()).find(item => item.examId === 'old').score, 7);
  console.log('PASS: create multiple papers, resume, submit, grade, and publish for parent');

  const gradebookExams = Array.from({ length: 12 }, (_, index) => `gradebook-exam-${index}`);
  const batch = db.batch();
  gradebookExams.forEach((examId, index) => {
    batch.set(db.doc(`exams/${examId}`), { classId: 'class', teacherId: teacher.uid, hocPhan: 10 });
    batch.set(db.doc(`examResults/${examId}_${student.uid}`), { examId, studentId: student.uid, ...(index !== 0 && { teacherId: teacher.uid, classId: 'class' }),
      status: index === 11 ? 'completed' : 'graded', isPublished: index !== 10, score: 80 });
  });
  batch.set(db.doc(`examResults/exam_${peer.uid}`), { examId: 'exam', studentId: peer.uid, teacherId: teacher.uid,
    classId: 'class', status: 'in_progress', submissionState: 'pending' }, { merge: true });
  await batch.commit();
  const results = collection(teacher.firestore, 'examResults');
  const gradebook = await Promise.all(gradebookExams.map(examId => getDocs(query(results, where('examId', '==', examId)))));
  assert.equal(gradebook.reduce((count, snapshot) => count + snapshot.size, 0), 12);
  await assert.rejects(getDocs(query(collection(parent.firestore, 'examResults'), where('studentId', '==', student.uid),
    where('status', '==', 'graded'))), { code: 'permission-denied' });
  assert.ok((await parentResults()).some(row => row.examId === gradebookExams[0]));
  assert.ok(!(await parentResults()).some(row => row.examId === gradebookExams[10]));
  for (const [field, comparator, value] of [
    ['status', 'in', ['submitted', 'completed']], ['submissionState', '==', 'pending'], ['isPublished', '==', false],
  ]) {
    assert.equal((await getDocs(query(results, where(field, comparator, value), where('classId', '==', 'class')))).size, 1);
  }
  await db.doc('assignments/current-review-work').set({ classId: 'class', teacherId: teacher.uid });
  for (const [name, current] of [['assignments', 'current-review-work'], ['exams', gradebookExams[0]]]) {
    const lookup = (viewer, workId, filters = []) => getDocsFromServer(query(collection(viewer.firestore, name),
      ...filters, orderBy(documentId()), startAt(workId), endAt(workId)));
    for (const [viewer, filters] of [[manager, []], [teacher, [where('classId', '==', 'class')]]]) {
      assert.equal((await lookup(viewer, 'removed-review-work', filters)).empty, true);
      assert.deepEqual((await lookup(viewer, current, filters)).docs.map(row => row.id), [current]);
    }
    await assert.rejects(lookup(otherTeacher, current, [where('classId', '==', 'class')]), { code: 'permission-denied' });
  }
  await db.doc('assignments/current-review-work').delete();
  console.log('PASS: dashboard review skips removed work, resolves current work and preserves class permissions');
  console.log('PASS: gradebook loads more than ten exams, parent service preserves publication filtering, and teacher queue queries are authorized');

  await db.doc('assignments/work').set({ classId: 'class', teacherId: teacher.uid, ...assignmentWindow });
  await db.doc('assignments/other-class-upload').set({ classId: 'not-enrolled', ...assignmentWindow });
  await db.doc('assignments/link-only-upload').set({ classId: 'class', ...assignmentWindow, assignmentFormat: 'file_link' });
  await db.doc('assignments/direct-upload').set({ classId: '', recipientId: student.uid, ...assignmentWindow });
  await assert.rejects(issueUpload(student, 'missing-upload'), { code: 'permission-denied' });
  await assert.rejects(issueUpload(student, 'other-class-upload'), { code: 'permission-denied' });
  await assert.rejects(issueUpload(student, 'link-only-upload'), { code: 'failed-precondition' });
  await assert.rejects(issueUpload(student, 'work', 100 * 1024 * 1024 + 1), { code: 'invalid-argument' });
  const directPath = (await issueUpload(student, 'direct-upload')).path;
  await uploadBytes(ref(student.storage, directPath), new Uint8Array([1]));
  await assert.rejects(uploadBytes(ref(student.storage, `assignment_submissions/work/${student.uid}/test.pdf`),
    new Uint8Array([1])), { code: 'storage/unauthorized' });
  await assert.rejects(functions.authorizeAssignmentUpload.run({ auth: student.auth,
    data: { assignmentId: 'work', name: 'test\u202e.pdf', bytes: 3 } }), { code: 'invalid-argument' });
  await assert.rejects(functions.authorizeProtectedSubmissionUpload.run({ auth: student.auth,
    data: { kind: 'exam', workId: 'exam', name: 'test\u202e.zip', bytes: 3 } }), { code: 'invalid-argument' });
  const workPath = (await issueUpload(student, 'work', 3)).path;
  await assert.rejects(uploadBytes(ref(student.storage, workPath), new Uint8Array([1])), { code: 'storage/unauthorized' });
  const upload = await uploadBytes(ref(student.storage, workPath), new Uint8Array([1, 2, 3]));
  assert.equal(upload.metadata.size, 3);
  await assert.rejects(getMetadata(ref(student.storage, workPath)), { code: 'storage/unauthorized' });
  await assert.rejects(uploadBytes(ref(student.storage, workPath), new Uint8Array([4])), { code: 'storage/unauthorized' });
  await assert.rejects(getMetadata(ref(otherTeacher.storage, workPath)), { code: 'storage/unauthorized' });
  await assert.rejects(functions.submissionFileAccess.run({ auth: otherTeacher.auth, data: { path: workPath } }),
    { code: 'permission-denied' });
  const storedWork = adminStorage.bucket(bucket).file(workPath);
  const [beforeProtection] = await storedWork.getMetadata();
  await functions.protectCampusUpload.run({ data: { bucket, name: workPath, generation: beforeProtection.generation } });
  const [afterProtection] = await storedWork.getMetadata();
  assert.equal(afterProtection.cacheControl, 'private, no-store');
  assert.equal(afterProtection.generation, beforeProtection.generation);
  console.log('PASS: private submission metadata, scoped download and upload filename checks');
  assert.equal(await canDownload(db, teacher.uid, teacher.profile, workPath, bucket), true);
  assert.equal(await canDownload(db, otherTeacher.uid, otherTeacher.profile, workPath, bucket), false);
  await roster.update({ teacherIds: [] });
  assert.equal(await canDownload(db, coTeacher.uid, coTeacher.profile, workPath, bucket), false);
  await roster.update({ teacherIds: classroom.teacherIds });
  assert.equal(await canDownload(db, coTeacher.uid, coTeacher.profile, workPath, bucket), true);
  console.log('PASS: file access follows current teaching assignment');
  await assert.rejects(functions.databaseConsole.run({ auth: manager.auth, data: { action: 'delete', path: key } }), { code: 'permission-denied' });

  const classPeer = await account('student');
  const outsideStudent = await account('student');
  await db.doc('classes/class').update({ studentIds: [...classroom.studentIds, classPeer.uid] });
  const projectRef = db.doc('capstone_projects/privacy-fixture');
  await projectRef.set({ classId: 'class', type: 'GROUP', requiresWeeklyProgress: true, weeklyProgressCount: 1,
    groups: [{ leaderId: student.uid, memberIds: [student.uid, peer.uid] }] });
  const sharedProject = db.doc('capstone_projects/shared-submission-test');
  await sharedProject.set({classId:'class',type:'GROUP',submissionTypes:['zipFile'],
    groups:[{leaderId:student.uid,memberIds:[student.uid,classPeer.uid]}]});
  const sendShared = (actor, baseSubmission) => functions.submitLearnerCapstone.run({
    auth:actor.auth,data:{projectId:sharedProject.id,projectName:'Demo',baseSubmission}
  });
  const uploadShared = () => functions.authorizeProtectedSubmissionUpload.run({auth:classPeer.auth,
    data:{kind:'capstone',workId:sharedProject.id,name:'file.zip',bytes:100}});
  await sharedProject.update({groupSubmissionPolicy:'leader'});
  await assert.rejects(sendShared(classPeer,null),{code:'permission-denied'});
  await assert.rejects(uploadShared(),{code:'permission-denied'});
  await sharedProject.update({groupSubmissionPolicy:'first'});
  const sharedKey=(await sendShared(classPeer,null)).key;
  const sharedRef=db.doc('capstone_submissions/'+sharedKey);
  const base={key:sharedKey,submittedAt:(await sharedRef.get()).data().submittedAt};
  await assert.rejects(sendShared(classPeer,base),{code:'permission-denied'});
  await assert.rejects(uploadShared(),{code:'permission-denied'});
  await sharedProject.update({groupSubmissionPolicy:'all'});
  await assert.rejects(sendShared(classPeer,null),{code:'aborted'});
  assert.ok((await uploadShared()).path.includes(classPeer.uid));
  assert.equal((await sendShared(classPeer,base)).key,sharedKey);
  const sharedData=(await sharedRef.get()).data();
  assert.equal(sharedData.submittedBy,classPeer.uid);
  assert.equal(sharedData.studentId,student.uid);
  await assert.rejects(sendShared(student,base),{code:'aborted'});
  await sharedRef.update({isPublished:true});
  await assert.rejects(sendShared(classPeer,base),{code:'failed-precondition'});
  await sharedRef.delete();
  await sharedProject.delete();
  const capstone = db.doc('capstone_submissions/privacy-fixture');
  await capstone.set({
    projectId: 'privacy-fixture', projectName: 'Đồ án kiểm thử', memberIds: [student.uid, peer.uid],
    teacherScoreTotal: 8, teacherFeedback: 'Nhận xét chưa công bố', rubricFeedback: { demo: 'Tốt' },
    memberAllocations: [{ studentId: student.uid, score: 8 }, { studentId: peer.uid, score: 7 }],
    zipFileUrl: 'private-zip',
  });
  const listCapstone = account => functions.listLearnerCapstoneSubmissions.run({
    auth: account.auth, data: { projectId: 'privacy-fixture' },
  });
  const capstoneDoc = account => doc(account.firestore, capstone.path);
  for (const account of [student, parent, classPeer, otherTeacher]) {
    await assert.rejects(getDoc(capstoneDoc(account)), { code: 'permission-denied' });
  }
  assert.equal((await byField(coTeacher, 'capstone_submissions', 'projectId', 'privacy-fixture')).size, 1);
  assert.equal((await getDoc(capstoneDoc(teacher))).data().teacherScoreTotal, 8);
  assert.equal((await getDoc(capstoneDoc(manager))).data().teacherScoreTotal, 8);
  await assert.rejects(listCapstone(outsideStudent), { code: 'permission-denied' });
  for (const account of [student, parent, classPeer]) {
    const [row] = await listCapstone(account);
    assert.equal(row.projectName, 'Đồ án kiểm thử');
    for (const field of ['teacherScoreTotal', 'teacherFeedback', 'rubricFeedback', 'memberAllocations']) {
      assert.equal(Object.hasOwn(row, field), false, field);
    }
  }
  const ownDraft = doc(student.firestore, 'capstone_submissions/privacy-learner-draft');
  await assert.rejects(setDoc(ownDraft, {
    projectId: 'privacy-fixture', memberIds: [student.uid], projectName: 'Bản nộp', isPublished: true,
  }), { code: 'permission-denied' });
  await assert.rejects(setDoc(ownDraft, { projectId: 'privacy-fixture', memberIds: [student.uid] }),
    { code: 'permission-denied' });
  const submit = (account, fields = {}) => functions.submitLearnerCapstone.run({
    auth: account.auth, data: { projectId: projectRef.id, projectName: 'Đồ án kiểm thử', ...fields },
  });
  await assert.rejects(submit(outsideStudent), { code: 'permission-denied' });
  await assert.rejects(submit(classPeer), { code: 'failed-precondition' });
  await assert.rejects(submit(student), { code: 'failed-precondition' });
  await db.doc('weekly_progress_reports/privacy-fixture').set({
    projectId: projectRef.id, classId: 'class', ownerId: student.uid, weekNumber: 1,
  });
  await assert.rejects(submit(student, { linkDemo: 'ftp://example.test/project' }), { code: 'invalid-argument' });
  assert.equal((await submit(student, { memberIds: [classPeer.uid], zipFileUrl: 'private-zip' })).key, capstone.id);
  assert.deepEqual((await capstone.get()).data().memberIds, [student.uid, peer.uid]);
  await assert.rejects(uploadBytes(ref(student.storage, `files/${student.uid}/old.bin`), new Uint8Array([1])),
    { code: 'storage/unauthorized' });
  await updateDoc(capstoneDoc(teacher), { isPublished: true });
  for (const account of [student, parent]) {
    const [row] = await listCapstone(account);
    assert.equal(row.teacherScoreTotal, 8);
    assert.deepEqual(row.memberAllocations, [{ studentId: student.uid, score: 8 }]);
  }
  const [otherWork] = await listCapstone(classPeer);
  assert.equal(otherWork.teacherScoreTotal, undefined);
  assert.equal(otherWork.zipFileUrl, undefined);
  assert.equal((await functions.listLearnerCapstoneSubmissions.run({ auth: student.auth, data: {} }))[0].teacherScoreTotal, 8);
  await db.doc('capstone_projects/privacy-fixture').update({ hocPhan: 7, title: 'Đề đồ án' });
  const portfolioRef = db.doc(`student_portfolios/${student.uid}`);
  await portfolioRef.set({ published: true, projects: [{ projectName: 'Đồ án kiểm thử', hocPhan: 7, title: 'Đề đồ án',
    score: 8, feedback: 'Nhận xét chưa công bố' }], stats: { avgScore: 9 } });
  const publicPortfolio = () => functions.readPublicPortfolio.run({ data: { studentId: student.uid } });
  assert.equal((await publicPortfolio()).projects[0].score, 8);
  assert.equal((await publicPortfolio()).stats.avgScore, '8.0');
  const reportLesson = db.doc('lessons/share-privacy');
  const reportSubmission = db.doc('student_public_reports/share-privacy');
  const reportClient = doc(teacher.firestore, reportSubmission.path);
  const publication = { periodicStudentReports: { [student.uid]: { isPublished: true } } };
  const report = { classId: 'class', lessonId: reportLesson.id, type: 'student_report', studentId: student.uid,
    classInfo: { className: 'Lớp kiểm thử', hocPhan: 7 }, studentInfo: { name: 'Học viên' },
    capstoneData: { project: { key: 'privacy-fixture' }, submission: { key: capstone.id, teacherScoreTotal: 9 } },
    finalSummary: { capstone: 8, gpa10: 8, weights: { cap: 0.4 } } };
  const readShare = () => functions.readSharedReport.run({ data: { code: reportSubmission.id } });
  await reportLesson.set({ classId: 'class', hocPhan: 7, buoi: 12 });
  await assert.rejects(setDoc(reportClient, report), { code: 'permission-denied' });
  await reportLesson.update(publication);
  await assert.rejects(setDoc(doc(otherTeacher.firestore, reportSubmission.path), report), { code: 'permission-denied' });
  await setDoc(reportClient, report);
  await assert.rejects(updateDoc(reportClient, { classId: 'not-enrolled' }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(reportClient, { studentId: classPeer.uid }), { code: 'permission-denied' });
  assert.equal((await readShare()).capstoneData.submission.teacherScoreTotal, 8);
  await reportSubmission.update({ 'capstoneData.submission.key': 'absent' });
  assert.equal((await readShare()).capstoneData, undefined);
  await reportSubmission.update({ 'capstoneData.submission.key': null });
  assert.equal((await readShare()).capstoneData.submission.teacherScoreTotal, 8);
  const secondSubmission = db.doc('capstone_submissions/second-published');
  await secondSubmission.set({ projectId: projectRef.id, memberIds: [student.uid], isPublished: true, teacherScoreTotal: 5 });
  const ambiguous = await readShare();
  assert.equal(ambiguous.capstoneData, undefined);
  assert.equal(ambiguous.finalSummary.gpa10, undefined);
  await reportSubmission.set(report);
  assert.equal((await readShare()).capstoneData.submission.teacherScoreTotal, 8);
  await secondSubmission.delete();
  console.log('PASS: shared grades require an exact submission or a unique legacy match');
  await capstone.update({ isPublished: false });
  assert.equal((await readShare()).capstoneData, undefined);
  assert.equal((await readShare()).finalSummary.gpa10, undefined);
  await reportLesson.update({ periodicStudentReports: { [student.uid]: { isPublished: false } } });
  assert.equal(await readShare(), null);
  await reportLesson.update(publication);
  await reportSubmission.set({ ...report, lessonId: '' });
  assert.equal(await readShare(), null);
  const { writeReportShare, findReportShare } = require('../functions/educationMailReportShare');
  const issue = version => ({ classId: 'class', periodicStudentReports: {
    [student.uid]: { isPublished: true, publicationVersion: version, reviewContent: version },
  } });
  const shareByMail = version => writeReportShare(db, reportLesson.id, { id: student.uid, name: 'An' },
    issue(version), { className: 'A' });
  await reportLesson.set(issue('v1'));
  const link1 = await shareByMail('v1');
  assert.equal(await shareByMail('v1'), link1);
  const shared = code => functions.readSharedReport.run({ data: { code } });
  assert.equal((await shared(link1)).reportData.reviewContent, 'v1');
  await reportLesson.set(issue('v2'));
  assert.equal(await shared(link1), null);
  assert.equal(await findReportShare(db, reportLesson.id, student.uid, issue('v2').periodicStudentReports[student.uid]), undefined);
  await assert.rejects(shareByMail('v1'), { code: 'failed-precondition' });
  const link2 = await shareByMail('v2');
  assert.notEqual(link1, link2);
  assert.equal((await shared(link2)).reportData.reviewContent, 'v2');
  assert.equal(await shared(link1), null);
  console.log('PASS: mail shares follow the publication and stale links stay retired');
  await reportSubmission.delete();
  await reportLesson.delete();
  const archivedView = await publicPortfolio();
  assert.equal(archivedView.projects[0].score, undefined);
  assert.equal(archivedView.projects[0].feedback, undefined);
  assert.equal(archivedView.stats.avgScore, '—');
  await portfolioRef.delete();

  const weekly = 'weekly_progress_reports/privacy-fixture';
  await db.doc(weekly).set({ projectId: 'privacy-fixture', classId: 'class', ownerId: student.uid, weekNumber: 1 });
  assert.equal((await byField(coTeacher, 'weekly_progress_reports', 'projectId', 'privacy-fixture')).size, 1);
  await updateDoc(doc(teacher.firestore, weekly), { teacherFeedback: 'Đã xem' });
  await assert.rejects(updateDoc(doc(teacher.firestore, weekly), { projectId: 'another' }), { code: 'permission-denied' });
  await assert.rejects(byField(otherTeacher, 'weekly_progress_reports', 'projectId', 'privacy-fixture'), { code: 'permission-denied' });
  await assert.rejects(updateDoc(doc(otherTeacher.firestore, weekly), { teacherFeedback: 'Đã xem' }), { code: 'permission-denied' });
  const legacy = 'students/privacy-fixture';
  await setDoc(doc(manager.firestore, legacy), { classId: 'class', name: 'Học viên cũ' });
  await assert.rejects(getDoc(doc(teacher.firestore, legacy)), { code: 'permission-denied' });
  await assert.rejects(updateDoc(doc(otherTeacher.firestore, legacy), { name: 'Changed' }), { code: 'permission-denied' });
  assert.equal((await getDoc(doc(manager.firestore, legacy))).exists(), true);
  const curriculum = 'curriculums/class_7';
  assert.equal((await getDoc(doc(teacher.firestore, curriculum))).exists(), false);
  await assert.rejects(setDoc(doc(teacher.firestore, 'curriculums/not-enrolled_7'), { classId: 'class', hocPhan: 7 }), { code: 'permission-denied' });
  await setDoc(doc(teacher.firestore, curriculum), { classId: 'class', hocPhan: 7 });
  await updateDoc(doc(coTeacher.firestore, curriculum), { stage1: { daHoc: 'Nội dung lớp' } });
  for (const viewer of [teacher, coTeacher, manager]) {
    assert.equal((await getDoc(doc(viewer.firestore, curriculum))).data().stage1.daHoc, 'Nội dung lớp');
  }
  for (const viewer of [student, parent, otherTeacher]) {
    await assert.rejects(getDoc(doc(viewer.firestore, curriculum)), { code: 'permission-denied' });
  }
  await assert.rejects(getDocs(collection(otherTeacher.firestore, 'curriculums')), { code: 'permission-denied' });
  for (const retired of ['reports','evaluations','grades','attendance','schedules','events','projects','portfolios']) {
    await assert.rejects(setDoc(doc(teacher.firestore, retired, 'retired-fixture'), { classId: 'class' }),
      { code: 'permission-denied' });
    await assert.rejects(getDocs(collection(teacher.firestore, retired)), { code: 'permission-denied' });
  }
  await assert.rejects(updateDoc(doc(otherTeacher.firestore, curriculum), { stage1: {} }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(doc(teacher.firestore, curriculum), { classId: 'not-enrolled' }), { code: 'permission-denied' });
  const pcap = `pcap_progress/${student.uid}`;
  await db.doc(pcap).set({ mockExam: { attempts: [] } });
  await updateDoc(doc(teacher.firestore, pcap), { activity: { dates: [] } });
  await assert.rejects(updateDoc(doc(student.firestore, pcap), { verifiedModules: {} }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(doc(student.firestore, pcap), { modules: {} }), { code: 'permission-denied' });
  const pcapSettings = db.doc('pcap_settings/access');
  const previousSettings = await pcapSettings.get();
  await pcapSettings.set({ allowedStudentIds: [student.uid] });
  const bank = Array.from({ length: 22 }, (_, index) => db.doc(`question_bank/assessment-fixture-${index}`));
  await Promise.all(bank.map((item, index) => item.set({
    loCode: 'PCAP-31-03-1.1', type: 'mc', pcapPool: index < 2 ? 'practice' : 'minitest',
    questionText: 'Câu hỏi kiểm thử', optionA: 'Đúng', optionB: 'Sai', correctAnswer: 'A', explanation: 'Giải thích',
  })));
  const assess = (mode, data = {}) => functions.pcapLearnerView.run({
    auth: student.auth, data: { mode, module: 1, slot: 1, ...data },
  });
  await assert.rejects(updateDoc(doc(student.firestore,pcap),{studyClock:{total:999999}}),{code:'permission-denied'});
  await assert.rejects(assess('studyPulse',{kind:'theory',ms:60000,token:'pulse-0001'}));
  for(const mode of ['practiceStart','practiceAnswer','practiceFlags','miniStart','miniSave','miniSubmit','mockStart','mockResume']) {
    await assert.rejects(assess(mode,{module:2}),{code:'failed-precondition'});
  }
  const pulse={kind:'practice',ms:2000,token:'pulse-0002'};
  await assess('studyPulse',pulse);
  await assess('studyPulse',pulse);
  assert.equal((await db.doc(pcap).get()).data().studyClock.total,2000);
  const questionList = (await assess('questions')).rows;
  assert.equal(questionList.find(item => item.key === bank[0].id).correctAnswer, 'A');
  assert.deepEqual(Object.keys(questionList.find(item => item.key === bank[2].id)).sort(),
    ['key', 'loCode', 'pcapPool', 'type']);
  await assert.rejects(assess('mockCatalog'), { code: 'failed-precondition' });
  const { practice } = await assess('practiceStart');
  await assert.rejects(assess('miniStart'), { code: 'failed-precondition' });
  await assess('practiceAnswer', { questionId: practice.questionIds[0], selected: 'A' });
  const savedPractice=(await db.doc(pcap).get()).data();
  assert.ok(savedPractice.verifiedModules[1].practice.answers[practice.questionIds[0]].answeredAt>0);
  assert.ok(savedPractice.activity.dates.length);
  const { attempt: miniAttempt } = await assess('miniStart');
  assert.equal(miniAttempt.questions.length, 20);
  assert.ok(miniAttempt.questions.every(q => !Object.hasOwn(q, 'correctAnswer') && !Object.hasOwn(q, 'explanation')));
  const sealed = doc(student.firestore, `pcapMiniSessions/${student.uid}/attempts/${miniAttempt.id}`);
  await assert.rejects(getDoc(sealed), { code: 'permission-denied' });
  await assess('miniSave', { attemptId: miniAttempt.id, answers: { [miniAttempt.questions[0].key]: 'B' } });
  assert.equal((await assess('miniStart')).attempt.answers[miniAttempt.questions[0].key], 'B');
  const fail = await assess('miniSubmit', { attemptId: miniAttempt.id, answers: {}, score: 100 });
  assert.equal(fail.attempt.score, 0);
  assert.equal(fail.attempt.revealed, false);
  await assert.rejects(assess('miniReview', { attemptId: miniAttempt.id }), { code: 'permission-denied' });
  const retry = (await assess('miniStart')).attempt;
  const choices = Object.fromEntries(retry.questions.map(q => [q.key, 'A']));
  const grade = await assess('miniSubmit', { attemptId: retry.id, answers: choices });
  assert.equal(grade.attempt.score, 100);
  assert.equal((await assess('miniReview', { attemptId: retry.id })).attempt.questions[0].correctAnswer, 'A');
  assert.equal((await db.doc(pcap).get()).data().verifiedModules[1].minitests[1].status, 'passed');
  const legacyRows = [2,3,4,5].map(slot=>({slot,score:95,passed:true,timestamp:123,attemptIdx:0}));
  await db.doc(pcap).update({legacyMinitests:{1:legacyRows}});
  const approve = (actor,mode,slots)=>functions.pcapLearnerView.run({
    auth:actor.auth,data:{mode,studentId:student.uid,module:1,slots},
  });
  for(const actor of [student,teacher]) await assert.rejects(approve(actor,'miniRecognize',[2]),{code:'permission-denied'});
  assert.equal((await approve(manager,'miniReconcile')).count,0);
  const miniRestored=db.doc('pcapMiniSessions/'+student.uid+'/attempts/miniRestored');
  const miniOriginal=(await db.doc('pcapMiniSessions/'+student.uid+'/attempts/'+retry.id).get()).data();
  const miniRestoredAnswers={...miniOriginal.answers};
  delete miniRestoredAnswers[Object.keys(miniRestoredAnswers)[0]];
  await miniRestored.set({...miniOriginal,id:'miniRestored',score:95,answers:miniRestoredAnswers,slot:5,submittedAt:123});
  assert.equal((await approve(manager,'miniReconcile')).count,1);
  assert.equal((await approve(manager,'miniReconcile')).count,0);
  assert.equal((await db.doc(pcap).get()).data().verifiedModules[1].minitests[5].recognition.source,'session');
  await miniRestored.delete();
  await assert.rejects(approve(manager,'miniRecognize',[2,6]),{code:'failed-precondition'});
  assert.equal((await approve(manager,'miniRecognize',[2,3,4])).count,3);
  await assert.rejects(approve(manager,'miniRecognize',[2]),{code:'failed-precondition'});
  const recognized=(await db.doc(pcap).get()).data();
  assert.deepEqual(recognized.legacyMinitests[1],legacyRows);
  assert.equal(recognized.verifiedModules[1].minitests[2].recognition.score,95);
  assert.equal(recognized.verifiedModules[1].minitests[1].attempts.length,2);
  await assert.rejects(assess('practiceStart',{module:2}),{code:'failed-precondition'});
  await assess('practiceAnswer',{questionId:practice.questionIds[1],selected:'A'});
  assert.ok(functionsRequire('./pcapProgressStatus').isPcapModuleComplete((await db.doc(pcap).get()).data().verifiedModules[1]));
  await Promise.all([...bank.map(item => item.delete()), ...[miniAttempt.id,retry.id].map(key =>
    db.doc(`pcapMiniSessions/${student.uid}/attempts/${key}`).delete())]);
  if (previousSettings.exists) await pcapSettings.set(previousSettings.data());
  else await pcapSettings.delete();
  await assert.rejects(updateDoc(doc(teacher.firestore, pcap), { mockExam: { attempts: [{}] } }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(doc(student.firestore, pcap), { mockExam: {} }), { code: 'permission-denied' });
  await db.doc(pcap).delete();
  await db.doc(curriculum).delete();
  console.log('PASS: public reports check current publication, exam identity and media are protected, and curriculum and mock exam writes are restricted');
  console.log('PASS: capstone grades follow publication and membership, legacy records are restricted, and assignment uploads require file grants');
  for (const path of [capstone.path, weekly, legacy, 'capstone_projects/privacy-fixture']) await db.doc(path).delete();
  await db.doc('classes/class').update({ studentIds: classroom.studentIds });

  const now = Date.now();
  await db.doc(`submissions/work_${student.uid}`).set({ classId: 'class', studentId: student.uid, status: 'submitted', submittedAt: new Date(now - 500).toISOString() });
  await db.doc('lessons/lesson').set({ classId: 'class', status: 'completed',
    date: new Date(now + 7 * 3600000).toISOString().slice(0, 10), studentAttendance: { [student.uid]: 'present', [peer.uid]: 'absent' } });
  const activity = await functions.learningActivity.run({ auth: manager.auth, data: { start: now - 3600000, end: now } });
  assert.deepEqual(activity, { activeStudents: 2, classes: [{ classId: 'class', attendance: 1, assignments: 1, examAttempts: 2, students: 2 }] });
  console.log('PASS: scoped storage access, protected admin changes, and learning activity counts');

  const uploadExam = db.doc('exams/authorized-file-fixture');
  const uploadAttempt = db.doc(`examResults/${uploadExam.id}_${student.uid}`);
  await uploadExam.set({ classId: 'class', examFormat: 'file_upload', opensAt: new Date(Date.now() - 60000),
    closesAt: new Date(Date.now() + 300000), durationMinutes: 5 });
  const capstoneUpload = db.doc('capstone_projects/authorized-file-fixture');
  await capstoneUpload.set({ classId: 'class', status: 'active', submissionTypes: ['zipFile'] });
  const authorizeUpload = (account, kind, workId, targetStudentId) =>
    functions.authorizeProtectedSubmissionUpload.run({ auth: account.auth,
      data: { kind, workId, targetStudentId, name: 'nộp-bài.zip', bytes: 3 } });
  await assert.rejects(authorizeUpload(student, 'exam', uploadExam.id), { code: 'failed-precondition' });
  await uploadAttempt.set({ examId: uploadExam.id, studentId: student.uid, status: 'in_progress', startedAtMs: Date.now() });
  await assert.rejects(authorizeUpload(outsideStudent, 'exam', uploadExam.id), { code: 'permission-denied' });
  const examFile = (await authorizeUpload(student, 'exam', uploadExam.id)).path;
  await assert.rejects(uploadBytes(ref(student.storage, examFile + '-unapproved'), original), { code: 'storage/unauthorized' });
  await uploadBytes(ref(student.storage, examFile), original);
  await assert.rejects(uploadBytes(ref(student.storage, examFile), original), { code: 'storage/unauthorized' });
  await uploadAttempt.update({ submissionState: 'pending' });
  await assert.rejects(authorizeUpload(student, 'exam', uploadExam.id), { code: 'failed-precondition' });
  await assert.rejects(authorizeUpload(outsideStudent, 'capstone', capstoneUpload.id), { code: 'permission-denied' });
  await assert.rejects(authorizeUpload(otherTeacher, 'capstone', capstoneUpload.id, student.uid), { code: 'permission-denied' });
  const capstoneFile = (await authorizeUpload(coTeacher, 'capstone', capstoneUpload.id, student.uid)).path;
  await assert.rejects(uploadBytes(ref(student.storage, capstoneFile), original), { code: 'storage/unauthorized' });
  await uploadBytes(ref(coTeacher.storage, capstoneFile), original);
  await assert.rejects(uploadBytes(ref(coTeacher.storage, capstoneFile), original), { code: 'storage/unauthorized' });
  await capstoneUpload.update({ status: 'completed' });
  await assert.rejects(authorizeUpload(student, 'capstone', capstoneUpload.id), { code: 'failed-precondition' });
  await Promise.all([uploadExam.delete(), uploadAttempt.delete(), capstoneUpload.delete()]);
  console.log('PASS: contact fields remain private, paper media respects trusted assignment, and exams and capstones require upload authorization');

  const expiredStart = now - 180000;
  const closedExam = {
    classId: 'class', teacherId: teacher.uid, opensAt: new Date(now - 240000), closesAt: new Date(now - 170000),
    durationMinutes: 1, examFormat: 'mc', mcQuestions: [{ questionText: 'Expired', correctAnswer: 'A' }],
  };
  await db.doc('exams/expired').set(closedExam);
  const forged = doc(student.firestore, `examResults/expired_${student.uid}`);
  await assert.rejects(setDoc(forged, {
    examId: 'expired', studentId: student.uid, status: 'in_progress', startedAt: new Date(expiredStart).toISOString(),
  }), { code: 'permission-denied' });
  await db.doc(forged.path).set({
    examId: 'expired', studentId: student.uid, status: 'in_progress', startedAtMs: expiredStart,
    startedAt: new Date(expiredStart).toISOString(), answers: { mcAnswers: ['B'] },
  });
  await assert.rejects(updateDoc(forged, { answers: { mcAnswers: ['A'] } }), { code: 'permission-denied' });
  const timeout = await submission({ db, root: db.doc('examMonitoring/expired'), examId: 'expired', uid: student.uid, now,
    student: true, classroom, data: { action: 'requestSubmission', answers: { mcAnswers: ['A'] } } });
  assert.equal(timeout.status, 'completed');
  assert.deepEqual((await db.doc(forged.path).get()).data().answers.mcAnswers, ['B']);
  const examPath = `exam_submissions/expired/${student.uid}/answer.pdf`;
  await db.doc(forged.path).update({ status: 'graded', isPublished: true, score: 7,
    generalFeedback: 'PRIVATE_REVIEW', questionNoticesAtGrading: { MC_0: { text: 'PRIVATE_NOTICE' } },
    itemizedGrades: { essayGrades: [{ score: 3, feedback: 'PRIVATE_GRADE' }] },
    'answers.fileLinkAnswer': `https://example.test/submission-file?path=${encodeURIComponent(examPath)}` });
  const shareResult = (audience, action = 'create') => functions.manageExamReport.run({ auth: teacher.auth,
    data: { examId: 'expired', resultId: forged.id, action, audience, showFeedback: true } });
  const publicLink = await shareResult('public');
  const familyLink = await shareResult('parent');
  const publicView = () => functions.readExamReport.run({ data: { token: publicLink.token } });
  const familyView = () => functions.readParentExamReport.run({ auth: parent.auth, data: { token: familyLink.token } });
  const parentDownload = () => canDownload(db, parent.uid, parent.profile, examPath, bucket);
  assert.equal(await parentDownload(), true);
  await db.doc(`examMonitoring/expired/controls/${peer.uid}`).set({ extraTimeSeconds: 180 });
  const reviewClosed = () => functions.readExamPaper.run({ auth: parent.auth, data: { examId: 'expired', mode: 'review' } });
  assert.equal((await reviewClosed()).answerKeyAvailable, false);
  const hiddenDetail = await familyView();
  assert.equal(hiddenDetail.result.score, 7);
  assert.deepEqual(hiddenDetail.result.questionNoticesAtGrading, {});
  assert.deepEqual(hiddenDetail.result.itemizedGrades.essayGrades, []);
  assert.deepEqual(hiddenDetail.result.answers.mcAnswers, []);
  assert.equal(hiddenDetail.result.answers.fileLinkAnswer, '');
  assert.equal(hiddenDetail.exam.mcQuestions, undefined);
  assert.equal((await publicView()).answerKeyAvailable, false);
  for (const view of [hiddenDetail, await publicView(), await studentResults(), await parentResults()]) {
    assert.doesNotMatch(JSON.stringify(view), /PRIVATE_|answer[.]pdf/);
  }
  console.log('PASS: extended time keeps answer details out of both report views and grade lists');
  await db.doc(`examMonitoring/expired/controls/${peer.uid}`).update({ extraTimeSeconds: 0 });
  assert.equal((await reviewClosed()).mcQuestions[0].correctAnswer, 'A');
  assert.equal((await familyView()).result.questionNoticesAtGrading.MC_0.text, 'PRIVATE_NOTICE');
  assert.equal((await publicView()).score, 7);
  await shareResult('public', 'revoke');
  assert.equal(await publicView(), null);
  assert.equal((await familyView()).result.score, 7);
  await db.doc(forged.path).update({ isPublished: false });
  assert.equal(await familyView(), null);
  assert.equal(await parentDownload(), false);
  assert.equal((await parentResults()).some(row => row.examId === 'expired'), false);
  assert.equal((await studentResults()).find(row => row.examId === 'expired').score, undefined);
  console.log('PASS: independent report revocation and unpublishing withdraw family grade and file access');
  console.log('PASS: timed autosave, server snapshot after timeout, and answer release after extra time');

  const assignment = {
    classId: 'class', teacherId: teacher.uid, title: 'Bài tập có đáp án',
    opensAt: new Date(now - 3600000), closesAt: new Date(now + 3600000),
    dueDate: new Date(now + 3600000), assignmentFormat: 'mc', answerRelease: 'after_grading',
    mcQuestions: [{ questionText: 'Choose', optionA: 'One', optionB: 'Two', correctAnswer: 'A', explanation: 'Secret before grading' }],
  };
  await db.doc('assignments/paper').set(assignment);
  await functions.syncLearnerAssignment.run({ params: { assignmentId: 'paper' } });
  const projection = await getDoc(doc(student.firestore, 'learnerAssignments/paper'));
  assert.equal(projection.data().title, assignment.title);
  assert.equal(projection.data().mcQuestions, undefined);
  for (const learner of [student, parent]) await assert.rejects(getDoc(doc(learner.firestore, 'assignments/paper')), { code: 'permission-denied' });
  const assignmentPaper = (account, review = false) => functions.readAssignmentPaper.run({ auth: account.auth, data: { assignmentId: 'paper', review } });
  assert.equal((await assignmentPaper(student)).mcQuestions[0].correctAnswer, undefined);
  const compressedInput = gzipSync('5 3\n').toString('base64');
  await db.doc('assignments/paper').update({ codeProblems: [{
    languages: ['cpp'],
    codeClass: { time: 2, tests: [{ input: '1 1', output: '2' }] },
    testCases: [{ input: '2 3', output: '5' }, { inputGzip: compressedInput, output: '8', internal: 'not shared' }],
  }] });
  const getPracticeSuite = account => functions.readAssignmentPaper.run({
    auth: account.auth, data: { assignmentId: 'paper', practiceProblemIndex: 0 },
  });
  await assert.rejects(getPracticeSuite(student), { code: 'permission-denied' });
  await db.doc('assignments/paper').update({ allowFullPracticeTests: true });
  assert.deepEqual((await assignmentPaper(student)).codeProblems[0].languages, ['cpp']);
  assert.equal((await assignmentPaper(student)).codeProblems[0].practiceTestCount, 2);
  assert.equal((await assignmentPaper(student)).codeProblems[0].testCases, undefined);
  assert.deepEqual((await getPracticeSuite(student)).tests, [{ input: '2 3', output: '5' }, { inputGzip: compressedInput, output: '8' }]);
  await assert.rejects(getPracticeSuite(otherTeacher), { code: 'permission-denied' });
  await db.doc('assignments/paper').update({ scheduleDisabled: true });
  await assert.rejects(assignmentPaper(student), { code: 'failed-precondition' });
  await db.doc('assignments/paper').update({ scheduleDisabled: false });
  await assert.rejects(assignmentPaper(parent, true), { code: 'permission-denied' });
  const submissionId = `paper_${student.uid}`;
  const submittedAt = new Date().toISOString();
  const submissionRef = doc(student.firestore, 'submissions', submissionId);
  await setDoc(submissionRef, { assignmentId: 'paper', classId: 'class', studentId: student.uid,
    submittedAt, status: 'submitted', answers: { mcAnswers: ['A'] } });
  await assert.rejects(updateDoc(submissionRef, { status: 'draft', answers: { mcAnswers: ['B'] } }), { code: 'permission-denied' });
  assert.equal((await assignmentPaper(student, true)).showKey, false);
  await db.doc(`submissions/${submissionId}`).update({ status: 'graded', grade: 10, gradedAt: new Date() });
  assert.equal((await assignmentPaper(parent, true)).mcQuestions[0].correctAnswer, 'A');
  const reviewPractice = account => functions.readAssignmentPaper.run({
    auth: account.auth, data: { assignmentId: 'paper', practiceProblemIndex: 0, review: true },
  });
  assert.equal((await reviewPractice(student)).tests.length, 2);
  await assert.rejects(reviewPractice(parent), { code: 'permission-denied' });
  const returnData = { submissionId, submittedAt: Date.parse(submittedAt), note: 'Revise the answer.', deadline: Date.now() + 60000 };
  await assert.rejects(functions.returnAssignmentSubmission.run({ auth: otherTeacher.auth, data: returnData }), { code: 'permission-denied' });
  await functions.returnAssignmentSubmission.run({ auth: teacher.auth, data: returnData });
  const archiveRef = doc(parent.firestore, 'submissions', submissionId, 'attempts', '1');
  const archivedPath = `assignment_submissions/paper/${student.uid}/archived.pdf`;
  await db.doc(archiveRef.path).update({ 'answers.fileUploadAnswer.url':
    `https://example.test/submission-file?path=${encodeURIComponent(archivedPath)}` });
  assert.equal(await canDownload(db, parent.uid, parent.profile, archivedPath, bucket), true);
  assert.equal(await canDownload(db, parent.uid, parent.profile, archivedPath + '.other', bucket), false);
  console.log('PASS: a parent can retrieve the exact archived assignment file after return');
  assert.deepEqual((await getDoc(archiveRef)).data().answers.mcAnswers, ['A']);
  await assert.rejects(updateDoc(doc(student.firestore, 'submissions', submissionId, 'attempts', '1'), { grade: 0 }), { code: 'permission-denied' });
  assert.equal((await assignmentPaper(student, true)).showKey, false);
  await updateDoc(submissionRef, { status: 'returned', answers: { mcAnswers: ['B'] } });
  await db.doc(`submissions/${submissionId}`).update({ resubmitBy: new Date(Date.now() - 1000) });
  await assert.rejects(updateDoc(submissionRef, { status: 'submitted' }), { code: 'permission-denied' });
  await db.doc(`submissions/${submissionId}`).update({ resubmitBy: new Date(Date.now() + 60000) });
  await updateDoc(submissionRef, { status: 'submitted', submittedAt: new Date().toISOString() });
  await assert.rejects(updateDoc(submissionRef, { answers: { mcAnswers: ['A'] } }), { code: 'permission-denied' });
  assert.deepEqual((await getDoc(archiveRef)).data().answers.mcAnswers, ['A']);
  const futureDeadline = Date.now() + 30 * 60_000;
  const oldDeadline = Date.now() - 60_000;
  await db.doc('assignments/paper').update({
    answerRelease: 'after_due', dueDate: new Date(oldDeadline), closesAt: new Date(futureDeadline),
  });
  const earlyReview = await assignmentPaper(student, true);
  assert.equal(earlyReview.showKey, false);
  assert.equal(earlyReview.answerReleaseAt, futureDeadline);
  await db.doc('assignments/paper').update({ closesAt: new Date(oldDeadline) });
  await db.doc(`submissions/${submissionId}`).update({ resubmitBy: new Date(oldDeadline) });
  const peerReturn = db.doc(`submissions/paper_${peer.uid}`);
  await peerReturn.set({ assignmentId: 'paper', classId: 'class', studentId: peer.uid,
    status: 'returned', resubmitBy: new Date(futureDeadline) });
  const extendedReview = await assignmentPaper(student, true);
  assert.equal(extendedReview.showKey, false);
  assert.equal(extendedReview.answerReleaseAt, futureDeadline);
  await peerReturn.update({ resubmitBy: new Date(oldDeadline) });
  assert.equal((await assignmentPaper(student, true)).mcQuestions[0].correctAnswer, 'A');
  await peerReturn.delete();
  console.log('PASS: assignment key release, frozen submissions, return deadline, and archived answers');

  const searchBatch = db.batch();
  for (let n = 0; n < 45; n++) searchBatch.set(db.doc(`testSearch/record-${String(n).padStart(2, '0')}`),
    n === 42 ? { displayName: 'Đặng Nguyễn', email: 'nguyen@example.test' } : { displayName: `Record ${n}` });
  await searchBatch.commit();
  const search = term => functions.databaseConsole.run({ auth: manager.auth, data: { action: 'search', path: 'testSearch', term } });
  for (const term of ['dang nguyen', 'nguyen@example.test', 'record-42']) {
    const result = await search(term);
    assert.equal(result.records[0].id, 'record-42');
    assert.equal(result.scanned, 45);
  }
  console.log('PASS: database search finds a record beyond page one by name, email, or ID');

  await verifyAdminAccountEdit({ student, peer, teacher, parent, manager, avatarName, jpeg });
  await verifyCoordinator({ student, peer, teacher, parent, manager, jpeg });
}

async function verifyAdminAccountEdit({ student, peer, teacher, parent, manager, avatarName, jpeg }) {
  const accountToEdit = await account('student', { studentProfileComplete: false, phoneNumber: '0900000000' });
  const managedUser = db.doc(`users/${accountToEdit.uid}`);
  const managedDetails = db.doc(`studentPersonalProfiles/${accountToEdit.uid}`);
  const editedEmail = 'updated-login@example.test';
  const editAccount = (actor, fields) => functions.adminUpdateAccountProfile.run({
    auth: actor.auth, data: { uid: accountToEdit.uid, ...fields },
  });
  const patch = {
    account: { email: editedEmail, displayName: 'Học viên đã sửa', parentId: parent.uid, studentCode: 'HV-002',
      personalEmail: 'personal@example.test', status: 'active' },
    personal: { birthDate: '2012-05-20', schoolName: 'THCS Kiểm Thử', phoneNumber: '+84 912 345 679',
      contactEmail: 'contact@example.test', officeDetails: { guardianName: 'Người giám hộ', enrolledOn: '2026-05-20' } },
    addClasses: ['class'],
    avatarFile: avatarName,
  };
  const stagedAvatarPath = `admin-avatar-uploads/${manager.uid}/${avatarName}`;
  await assert.rejects(editAccount(teacher, patch), { code: 'permission-denied' });
  await assert.rejects(uploadBytes(ref(student.storage, stagedAvatarPath), jpeg, { contentType: 'image/jpeg' }),
    { code: 'storage/unauthorized' });
  await uploadBytes(ref(manager.storage, stagedAvatarPath), jpeg, { contentType: 'image/jpeg' });
  assert.deepEqual(await editAccount(manager, patch), { success: true });
  const updated = (await managedUser.get()).data();
  assert.equal((await getAdminAuth().getUser(accountToEdit.uid)).email, editedEmail);
  assert.equal(updated.email, editedEmail);
  assert.equal(updated.personalEmail, patch.account.personalEmail);
  assert.equal(updated.parentId, parent.uid);
  assert.equal(updated.studentCode, 'HV-002');
  assert.equal(updated.phoneNumber, undefined);
  assert.equal(updated.studentProfileComplete, false);
  assert.equal(updated.studentPhoto.status, 'approved');
  const review = (await db.doc(`studentAvatarReviews/${accountToEdit.uid}`).get()).data();
  assert.ok(review.publishedPath.startsWith(`profile-avatars/${accountToEdit.uid}/`));
  assert.equal(review.reviewedBy, manager.uid);
  assert.deepEqual((await db.doc('classes/class').get()).data().studentIds, [student.uid, peer.uid, accountToEdit.uid]);
  const privateFields = (await managedDetails.get()).data();
  assert.equal(privateFields.birthDate, patch.personal.birthDate);
  assert.equal(privateFields.phoneNumber, '+84912345679');
  assert.deepEqual(privateFields.officeDetails, patch.personal.officeDetails);
  await assert.rejects(editAccount(manager, { account: {}, personal: { birthDate: '2012-02-31' } }), { code: 'invalid-argument' });
  await assert.rejects(editAccount(manager, { account: { email: (await getAdminAuth().getUser(teacher.uid)).email } }),
    { code: 'already-exists' });
  await assert.rejects(editAccount(manager, { account: { email: 'reverted@example.test', parentId: teacher.uid } }),
    { code: 'invalid-argument' });
  assert.equal((await getAdminAuth().getUser(accountToEdit.uid)).email, editedEmail);
  assert.equal((await managedUser.get()).data().email, editedEmail);
  await editAccount(manager, { account: {}, personal: { officeDetails: { relationship: 'Mẹ' } }, removeClasses: ['class'] });
  assert.deepEqual((await managedDetails.get()).data().officeDetails, { ...patch.personal.officeDetails, relationship: 'Mẹ' });
  assert.deepEqual((await db.doc('classes/class').get()).data().studentIds, [student.uid, peer.uid]);
  await editAccount(manager, { account: { personalEmail: 'notifications@example.test' } });
  assert.equal((await managedDetails.get()).data().contactEmail, '');
  assert.equal((await loadStudentNotificationEmails(db, [[accountToEdit.uid, (await managedUser.get()).data()]]))
    .get(accountToEdit.uid), 'notifications@example.test');
  await editAccount(manager, { account: { personalEmail: '' } });
  assert.equal((await loadStudentNotificationEmails(db, [[accountToEdit.uid, (await managedUser.get()).data()]]))
    .has(accountToEdit.uid), false);
  await functions.adminUpdateAccountProfile.run({
    auth: manager.auth, data: { uid: teacher.uid, account: { phoneNumber: '0912345678', status: 'inactive' } },
  });
  assert.equal((await db.doc(`users/${teacher.uid}`).get()).data().phoneNumber, '0912345678');

  await db.doc('classes/role-change-second').set({ className: 'Lớp thứ hai', studentIds: [] });
  const originalPersonal = (await managedDetails.get()).data();
  const assigned = ['class', 'role-change-second'];
  await assert.rejects(editAccount(teacher, { account: { roles: ['coordinator'], coordinatorClassIds: assigned } }),
    { code: 'permission-denied' });
  await editAccount(manager, { account: { roles: ['coordinator'], coordinatorClassIds: assigned } });
  const changedRole = (await managedUser.get()).data();
  assert.deepEqual(changedRole.roles, ['coordinator']);
  assert.deepEqual(changedRole.coordinatorClassIds, assigned);
  assert.deepEqual((await managedDetails.get()).data(), originalPersonal);
  assert.deepEqual((await db.doc('classes/role-change-second').get()).data().studentIds, []);
  const coordinatorClasses = await functions.coordinatorWorkspace.run({
    auth: accountToEdit.auth, data: { action: 'classes' },
  });
  assert.deepEqual(coordinatorClasses.rows.map(row => row.id).sort(), assigned);
  await editAccount(manager, { account: { roles: ['student'] } });
  assert.equal((await managedUser.get()).data().coordinatorClassIds, undefined);
  console.log('PASS: admin-only account editing, Auth email sync and rollback, private profile, classes, and photo');
}

async function verifyCoordinator({ student, peer, teacher, parent, manager, jpeg }) {
  const coordinator = await account('coordinator', { roles: ['coordinator', 'parent'], studentId: student.uid });
  const otherCoordinator = await account('coordinator', { coordinatorClassIds: ['office-elsewhere'] });
  const adminTeacher = await account('teacher', { roles: ['teacher', 'coordinator'] });
  const call = (actor, action, data = {}) => functions.coordinatorWorkspace.run({ auth: actor.auth, data: { action, ...data } });
  const scope = { classId: 'office-class' };
  const deny = { code: 'permission-denied' };
  const writes = {
    'classes/office-class': { className: 'Lớp Văn phòng', teacherId: teacher.uid, studentIds: [student.uid] },
    'classes/office-second': { className: 'Lớp Cơ bản', studentIds: [student.uid] },
    'classes/office-elsewhere': { className: 'Lớp khác', studentIds: [peer.uid] },
    'assignments/office-assignment': { title: 'Bài tập 1', ...scope, hocPhan: 1, mcQuestions: ['PRIVATE_QUESTION'] },
    'assignments/office-module-two': { title: 'Bài tập học phần 2', ...scope, hocPhan: '2' },
    'assignments/unassigned-work': { title: 'Bài tập khác', classId: 'office-elsewhere' },
    'exams/office-exam': { title: 'Bài thi 1', ...scope, teacherId: teacher.uid, essayQuestions: ['PRIVATE_QUESTION'] },
    'exams/office-unassigned-exam': { title: 'Bài thi 2', ...scope, teacherId: teacher.uid },
    'exams/office-other-exam': { title: 'Bài thi lớp khác', classId: 'office-elsewhere', proctorIds: [coordinator.uid] },
    'submissions/office-submission': { assignmentId: 'office-assignment', userId: student.uid, ...scope,
      grade: 0, status: 'graded', answers: ['PRIVATE_ANSWER'], files: ['PRIVATE_FILE'] },
    'examResults/office-attempt': { examId: 'office-exam', studentId: student.uid, ...scope,
      score: 8, status: 'in_progress', answers: ['PRIVATE_ANSWER'], screenPeerId: 'PRIVATE_STREAM', tabViolations: 2 },
    'examMonitoring/office-exam/requests/office-message': { studentId: student.uid, status: 'pending', kind: 'help', text: 'Em cần hỗ trợ.', attachments: ['PRIVATE_FILE'] },
    'lessons/office-lesson': { ...scope, hocPhan: 1, buoi: 1, periodicStudentReports: {
      [student.uid]: { isPublished: false, reviewContent: '<p>Cần luyện thêm.</p>', publicToken: 'PRIVATE_SHARE' },
      [peer.uid]: { isPublished: true, reviewContent: 'PRIVATE_PEER' },
    } },
    'lessons/office-hp-two': { ...scope, hocPhan: 2, buoi: 1, periodicStudentReports: {
      [student.uid]: { reviewContent: 'Đánh giá học phần 2.' },
    } },
    'risk_cases/office-assigned': { ...scope, studentId: student.uid, responsibleId: coordinator.uid, status: 'new_request' },
    'risk_cases/office-unassigned': { ...scope, studentId: student.uid, responsibleId: otherCoordinator.uid },
    'risk_cases/office-other-case': { classId: 'office-elsewhere', studentId: peer.uid, responsibleId: coordinator.uid },
  };
  const batch = db.batch();
  for (const [path, row] of Object.entries(writes)) batch.set(db.doc(path), row);
  batch.update(db.doc(`users/${student.uid}`), { displayName: 'Học viên hỗ trợ' });
  batch.update(db.doc(`users/${peer.uid}`), { displayName: 'PRIVATE_PEER' });
  await batch.commit();

  assert.deepEqual((await call(coordinator, 'classes')).rows, []);
  const edit = (actor, fields) => functions.adminUpdateAccountProfile.run({
    auth: actor.auth, data: { uid: coordinator.uid, account: fields },
  });
  await assert.rejects(edit(coordinator, { coordinatorClassIds: [scope.classId] }), deny);
  await assert.rejects(edit(manager, { coordinatorClassIds: ['office-missing'] }), { code: 'invalid-argument' });
  await edit(manager, { coordinatorClassIds: [scope.classId, 'office-second'] });
  assert.deepEqual(new Set((await call(coordinator, 'classes')).rows.map(row => row.id)), new Set([scope.classId, 'office-second']));
  assert.deepEqual((await db.doc('classes/office-class').get()).data().studentIds, [student.uid]);
  await assert.rejects(functions.createManagedAccount.run({ auth: coordinator.auth, data: {} }), deny);
  await assert.rejects(updateDoc(doc(coordinator.firestore, 'users', coordinator.uid), { coordinatorClassIds: ['office-elsewhere'] }), deny);

  function assertSafe(data) { assert.doesNotMatch(JSON.stringify(data), /PRIVATE_/); }
  const assignment = await call(coordinator, 'results', { ...scope, module: '1' });
  assert.equal(assignment.rows[0].score, 0);
  assert.deepEqual(assignment.modules, [1, 2]);
  const secondModule = await call(coordinator, 'results', { ...scope, module: '2', workId: 'office-assignment' });
  assert.deepEqual(secondModule.works.map(row => row.id), ['office-module-two']);
  assert.equal(secondModule.selected, 'office-module-two');
  const exams = await call(coordinator, 'results', { ...scope, kind: 'exam', workId: 'office-exam' });
  assert.equal(exams.rows[0].score, 8);
  const report = await call(coordinator, 'reports', { ...scope, module: 1 });
  assert.equal(report.rows[0].review, 'Cần luyện thêm.');
  assert.equal(report.rows[0].published, false);
  assert.deepEqual(report.modules, [1, 2]);
  assert.equal((await call(coordinator, 'reports', { ...scope, module: 2 })).rows[0].review, 'Đánh giá học phần 2.');
  const directory = await call(coordinator, 'directory', scope);
  assert.deepEqual(directory.rows.map(row => row.id), [student.uid]);
  assert.equal(directory.rows[0].canReset, true);
  assert.ok(directory.rows.every(row => row.personalEmail === undefined));
  [assignment, exams, report, directory].forEach(assertSafe);
  for (const action of ['results', 'reports', 'directory', 'certificates', 'monitorList']) {
    await assert.rejects(call(coordinator, action, { classId: 'office-elsewhere' }), deny);
  }
  for (const path of ['classes/office-class', 'assignments/office-assignment', 'submissions/office-submission',
    'exams/office-exam', 'examResults/office-attempt', 'lessons/office-lesson', 'risk_cases/office-assigned', `users/${student.uid}`]) {
    await assert.rejects(getDoc(doc(coordinator.firestore, path)), deny);
  }
  await assert.rejects(uploadBytes(ref(coordinator.storage, 'exam-question-images/office.jpg'), jpeg, { contentType: 'image/jpeg' }),
    { code: 'storage/unauthorized' });
  await assert.rejects(functions.readExamPaper.run({ auth: coordinator.auth, data: { examId: 'office-exam' } }), deny);
  await assert.rejects(functions.examMonitoring.run({ auth: coordinator.auth, data: { examId: 'office-exam', action: 'desk' } }), deny);
  await assert.rejects(functions.educationMail.run({ auth: coordinator.auth, data: {} }), deny);
  await assert.rejects(functions.adminResetPassword.run({ auth: coordinator.auth, data: { uid: student.uid } }), deny);
  await assert.rejects(call(coordinator, 'resetPassword', { ...scope, userId: teacher.uid }), deny);
  await assert.rejects(call(coordinator, 'resetPassword', { ...scope, userId: peer.uid }), deny);
  await assert.rejects(call(coordinator, 'resetPassword', { ...scope, userId: parent.uid }), deny);
  const nodemailer = functionsRequire('nodemailer');
  const originalTransport = nodemailer.createTransport;
  const deliveries = [];
  const recoveryStudent = await account('student', { personalEmail: 'recovery-fixture@example.test' });
  const recoveryClass = db.doc('classes/office-class');
  await recoveryClass.update({ studentIds: [student.uid, recoveryStudent.uid] });
  nodemailer.createTransport = () => ({ verify: async () => true,
    sendMail: async mail => { deliveries.push(mail); return { accepted: [mail.to] }; } });
  try {
    const recovery = { ...scope, userId: recoveryStudent.uid, recipient: 'different@example.test' };
    const address = recoveryStudent.profile.personalEmail;
    assert.deepEqual(await call(coordinator, 'resetPassword', recovery), { success: true, emailSent: true });
    assert.equal(deliveries.length, 1);
    assert.equal(deliveries[0].to, address);
    for (const body of [deliveries[0].text, deliveries[0].html]) {
      assert.match(body, /https:\/\/codersden\.tech\/dat-mat-khau#oobCode=[\w-]+/);
      assert.doesNotMatch(body, /Mật khẩu tạm:|firebaseapp\.com/i);
    }
    await assert.rejects(call(coordinator, 'resetPassword', recovery), { code: 'resource-exhausted' });
    assert.equal(deliveries.length, 1);
  } finally {
    nodemailer.createTransport = originalTransport;
    await recoveryClass.update({ studentIds: [student.uid] });
  }

  const cases = await call(coordinator, 'cases', scope);
  assert.deepEqual(cases.rows.map(row => row.id), ['office-assigned']);
  assert.equal((await call(coordinator, 'caseLocation', { caseId: 'office-assigned' })).classId, scope.classId);
  await assert.rejects(call(coordinator, 'caseUpdate', { ...scope, caseId: 'office-unassigned', note: 'Test' }), deny);
  await assert.rejects(call(coordinator, 'caseLocation', { caseId: 'office-other-case' }), deny);
  await call(coordinator, 'caseUpdate', { ...scope, caseId: 'office-assigned', note: 'Đã phản hồi', status: 'in_progress' });
  assert.equal((await call(coordinator, 'cases', { ...scope, caseId: 'office-assigned' })).selected.logs[0].note, 'Đã phản hồi');

  await assert.rejects(call(coordinator, 'monitor', { ...scope, examId: 'office-exam' }), deny);
  await assert.rejects(call(coordinator, 'setProctors', { examId: 'office-exam', proctorIds: [coordinator.uid] }), deny);
  await assert.rejects(call(manager, 'setProctors', { examId: 'office-exam', proctorIds: [otherCoordinator.uid] }), { code: 'invalid-argument' });
  await assert.rejects(updateDoc(doc(teacher.firestore, 'exams', 'office-exam'), { proctorIds: [coordinator.uid] }), deny);
  await call(manager, 'setProctors', { examId: 'office-exam', proctorIds: [coordinator.uid] });
  assert.deepEqual((await call(coordinator, 'monitorList', scope)).rows.map(row => row.id), ['office-exam']);
  const snapshot = await call(coordinator, 'monitor', { ...scope, examId: 'office-exam' });
  assert.equal(snapshot.rows[0].alerts, 2);
  assertSafe(snapshot);
  await assert.rejects(call(coordinator, 'monitor', { classId: 'office-elsewhere', examId: 'office-other-exam' }), deny);
  await assert.rejects(call(coordinator, 'monitorReply', { ...scope, examId: 'office-exam',
    requestId: 'office-message', note: 'Giữ nguyên trang thi.' }), deny);

  const observer = { ...scope, examId: 'office-exam', studentId: student.uid, peerId: 'observer-peer' };
  const attempt = db.doc(`examResults/office-exam_${student.uid}`);
  await attempt.set({ ...writes['examResults/office-attempt'], screenPeerId: 'student-screen' });
  const studentMonitor = (actor, action, fields = {}) => functions.examMonitoring.run({
    auth: actor.auth, data: { examId: observer.examId, action, ...fields },
  });
  await assert.rejects(call(otherCoordinator, 'observerStart', observer), deny);
  await assert.rejects(call(coordinator, 'observerStart', { ...observer, studentId: peer.uid }), deny);
  assert.deepEqual(await studentMonitor(student, 'observerTargets'), { targets: [] });
  await call(coordinator, 'observerStart', observer);
  assert.deepEqual(await studentMonitor(student, 'observerTargets'), { targets: ['observer-peer'] });
  await assert.rejects(studentMonitor(peer, 'observerTargets'), deny);
  await assert.rejects(call(coordinator, 'observerVerify', { ...observer, incomingPeerId: 'wrong-screen' }), deny);
  await call(coordinator, 'observerVerify', { ...observer, incomingPeerId: 'student-screen' });
  const warning = { ...observer, kind: 'warning', text: 'Giữ nguyên trang thi.', messageId: 'warning-1' };
  await call(coordinator, 'observerSend', warning);
  await call(coordinator, 'observerSend', warning);
  await call(coordinator, 'observerSend', { ...warning, kind: 'reminder', messageId: 'reminder-1' });
  const inbox = await studentMonitor(student, 'inbox');
  assert.deepEqual(inbox.messages.map(message => message.kind).sort(), ['assistantReminder', 'assistantWarning']);
  assert.ok(inbox.messages.every(message => message.text === warning.text));
  assert.equal((await db.doc('examMonitoring/office-exam').get()).exists, false);
  for (const action of ['send', 'correctTime', 'requestSubmission', 'approveSubmission', 'advancedObserve', 'resolveRequest']) {
    await assert.rejects(studentMonitor(coordinator, action, { studentId: student.uid }), deny);
  }
  await attempt.update({ submissionState: 'pending' });
  await assert.rejects(call(coordinator, 'observerSend', warning), { code: 'failed-precondition' });
  assert.deepEqual(await studentMonitor(student, 'observerTargets'), { targets: [] });
  await attempt.update({ submissionState: 'working' });
  await call(coordinator, 'observerStop', observer);
  assert.deepEqual(await studentMonitor(student, 'observerTargets'), { targets: [] });
  await call(coordinator, 'observerStart', observer);
  await call(manager, 'setProctors', { examId: 'office-exam', proctorIds: [] });
  assert.deepEqual(await studentMonitor(student, 'observerTargets'), { targets: [] });
  await assert.rejects(call(coordinator, 'observerSend', warning), deny);
  await call(manager, 'setProctors', { examId: 'office-exam', proctorIds: [coordinator.uid] });
  await attempt.delete();

  await assert.rejects(call(coordinator, 'certificateRequest', { ...scope, studentId: peer.uid, type: 'course' }), deny);
  const request = { ...scope, studentId: student.uid, type: 'course' };
  await call(coordinator, 'certificateRequest', request);
  await call(coordinator, 'certificateRequest', request);
  const queue = await call(manager, 'certificateQueue');
  assert.equal(queue.rows.length, 1);
  const requestId = queue.rows[0].id;
  const decision = { requestId, status: 'approved' };
  await assert.rejects(call(coordinator, 'certificateReview', decision), deny);
  const issued = await call(manager, 'certificateReview', decision);
  assert.equal((await call(manager, 'certificateReview', decision)).certCode, issued.certCode);
  assert.equal((await call(coordinator, 'certificates', scope)).certificates[0].code, issued.certCode);
  {   const desk=(actor,data)=>functions.certificateDesk.run({auth:actor.auth,data});
  const verified=code=>functions.verifyCertificate.run({data:{code}});
  const check=await verified(issued.certCode);
  assert.equal(check.status,'active');
  assert.ok(!check.design && !check.studentId && !check.signature);
  await assert.rejects(desk(coordinator,{action:'publish'}));
  await assert.rejects(updateDoc(doc(manager.firestore,'certificates',issued.certCode),{status:'revoked'}));
  const {current}=await desk(manager,{action:'load'});
  assert.ok(current.design.signature.startsWith('data:image/png'));
  const batch={action:'issue',confirmed:true,version:current.version,kind:'contest',hp:1,course:'Test award',classId:scope.classId,students:[student.uid]};
  await assert.rejects(desk(manager,{...batch,confirmed:false}));
  const result=await desk(manager,batch);
  const emailCheck=await desk(manager,{action:'mailSample',kind:'excellent'});
  assert.ok(emailCheck.html.includes('CERT-DEMO'));
  await assert.rejects(desk(student,{action:'mailSample',kind:'excellent'}));
  const emailRef=(await db.collection('awardAudit').where('code','==',result.codes[0]).get()).docs.find(x=>x.data().action==='issue').ref;
  const actorRef=db.doc('users/'+student.uid);
  const oldEmail=(await actorRef.get()).data().personalEmail;
  await actorRef.update({personalEmail:'demo@example.invalid'});
  const {deliver}=require('../functions/awardMail');
  let calls=0;
  const fakeSend=async job=>{calls++;assert.equal(job.to,'demo@example.invalid');assert.ok(job.html.includes(result.codes[0]));return {success:true}};
  await Promise.all([deliver(emailRef,fakeSend),deliver(emailRef,fakeSend)]);
  assert.equal(calls,1);
  assert.equal((await emailRef.get()).data().mailState,'sent');
  await actorRef.update({personalEmail:oldEmail??''});
  const pc=await desk(manager,{...batch,action:'check',kind:'pcap_module',moduleNumber:2});
  assert.ok(pc.rows.find(x=>x.id===student.uid).checks[0].label.includes('M2'));
  const claimFor=async code=>{
    const notes=await getDocs(query(collection(student.firestore,'notifications'),where('receiverId','==',student.uid)));
    const note=notes.docs.find(n=>n.data().certCode===code);
    assert.ok(note);
    return {action:'claimCelebration',notificationId:note.id,code};
  };
  const claim=await claimFor(result.codes[0]);
  await assert.rejects(desk(parent,claim));
  assert.equal((await desk(student,{...claim,code:issued.certCode})).ok,false);
  const claims=await Promise.all([desk(student,claim),desk(student,claim)]);
  assert.equal(claims.filter(r=>r.ok).length,2);
  const noticeRef=db.doc('notifications/'+claim.notificationId);
  assert.equal((await noticeRef.get()).data().isRead,false);
  await noticeRef.update({celebratedAt:new Date()});
  assert.equal((await desk(student,claim)).ok,true);
  await updateDoc(doc(student.firestore,'notifications',claim.notificationId),{isRead:true});
  assert.equal((await desk(student,claim)).ok,false);
  const legacy={action:'claimCelebration',notificationId:'legacy-award-notice'};
  const oldTime=new Date('2024-06-05T12:00:01Z');
  const oldAward={studentId:student.uid,status:'active',courseName:'Legacy',issuedAt:oldTime};
  await db.doc('notifications/'+legacy.notificationId).set({receiverId:student.uid,type:'certificate',isRead:false,createdAt:oldTime,message:'Legacy'});
  await db.doc('certificates/legacy-one').set(oldAward);
  assert.equal((await desk(student,legacy)).code,'legacy-one');
  await db.doc('certificates/legacy-two').set(oldAward);
  assert.equal((await desk(student,legacy)).ok,false);
  await Promise.all(['certificates/legacy-one','certificates/legacy-two','notifications/'+legacy.notificationId].map(path=>db.doc(path).delete()));
  await assert.rejects(desk(parent,{action:'portfolio',code:result.codes[0],enabled:true}));
  assert.equal((await desk(parent,{action:'criteria'})).grade,7);
  await assert.rejects(desk(manager,batch));
  await assert.rejects(desk(manager,{...batch,kind:'excellent'}));
  await desk(manager,{action:'publish',version:current.version,design:{...current.design,grade:8}});
  assert.equal((await desk(manager,{action:'criteria'})).grade,8);
  const {replacement}=await desk(manager,{action:'reissue',code:result.codes[0],reason:'Fixture'});
  assert.equal((await verified(result.codes[0])).status,'revoked');
  assert.equal((await verified(replacement)).status,'active');
  await desk(manager,{action:'revoke',code:replacement,reason:'Fixture'});
  assert.equal((await verified(replacement)).status,'revoked');
  assert.equal((await desk(student,await claimFor(replacement))).ok,false);
  assert.equal((await verified(issued.certCode)).status,'active');
  const del={action:'delete',code:replacement,confirmCode:replacement,status:'revoked',reason:'Fixture'};
  for (const actor of [student,parent,teacher,coordinator]) await assert.rejects(desk(actor,del));
  for (const change of [{reason:''},{confirmCode:'wrong'},{status:'active'}]) await assert.rejects(desk(manager,{...del,...change}));
  await desk(manager,del);
  assert.equal(await verified(replacement),null);
  await assert.rejects(desk(manager,del));
  const [code]=(await desk(manager,{...batch,version:(await desk(manager,{action:'load'})).current.version})).codes;
  await desk(manager,{...del,code,confirmCode:code,status:'active'});
  assert.equal(await verified(code),null);
  assert.equal((await verified(issued.certCode)).status,'active');
  assert.ok((await desk(manager,{action:'load'})).log.some(l=>l.action==='delete'&&l.code===code));
  for (const actor of [student,parent,teacher,coordinator]) await assert.rejects(desk(actor,{action:'activity'}));
  const events=(await desk(manager,{action:'activity'})).log;
  const removal=events.find(e=>e.code===code&&e.action==='delete');
  assert.equal(removal.award.studentId,student.uid);
  assert.equal(removal.award.category,'contest');
  assert.equal(removal.award.courseName,'Test award');
  assert.ok(!removal.award.design&&!removal.award.celebrationStats);
  assert.ok(events.some(e=>e.action==='reissue'&&e.code===result.codes[0]&&e.replacement===replacement));
  assert.deepEqual((await desk(manager,{action:'load',deferActivity:true})).log,[]);
  assert.equal((await desk(manager,{action:'activity',after:events[0].id})).log[0].id,events[1].id);
  const custom={action:'custom',studentId:student.uid,layout:'project',customTitle:'Sáng tạo',courseName:'Robot',wording:'đã đạt',skills:'Lập trình',confirmed:true,version:(await desk(manager,{action:'load'})).current.version};
  await assert.rejects(desk(teacher,custom));
  await assert.rejects(desk(manager,{...custom,studentId:teacher.uid}));
  await assert.rejects(desk(manager,{...custom,skills:''}));
  const [special]=(await desk(manager,custom)).codes;
  assert.equal((await verified(special)).customTitle,custom.customTitle);
  await assert.rejects(desk(manager,custom));
  const again=(await desk(manager,{action:'reissue',code:special,reason:'Test'})).replacement;
  assert.equal((await verified(again)).customTitle,custom.customTitle);
  assert.equal((await desk(manager,{action:'load'})).current.version,custom.version);
  console.log('PASS: admin custom award validation, duplicate prevention, verification, reissue and settings isolation');
  console.log('PASS: deletion of active and revoked certificates, role, confirmation, public lookup and audit');
  console.log('PASS: certificate lifecycle, immutable original, protected writes and private signature'); }

  const today = studentPauseDate(new Date());
  const tomorrow = studentPauseDate(Date.now() + 86400000);
  const delegateLesson = db.doc('lessons/delegated-today');
  await Promise.all([
    delegateLesson.set({ classId: 'office-elsewhere', date: today, title: 'Buổi dạy thay', hocPhan: 2, buoi: 4,
      status: 'scheduled', studentScores: { [peer.uid]: 10 }, studentEvaluations: { [peer.uid]: 'PRIVATE_FEEDBACK' } }),
    db.doc('lessons/delegated-tomorrow').set({ classId: 'office-elsewhere', date: tomorrow, status: 'scheduled' }),
  ]);
  const delegation = { lessonId: delegateLesson.id, assistantId: coordinator.uid };
  await assert.rejects(call(teacher, 'assignAttendance', delegation), deny);
  await assert.rejects(call(coordinator, 'assignAttendance', delegation), deny);
  await assert.rejects(call(coordinator, 'attendanceDetail', delegation), deny);
  await db.doc('classes/office-elsewhere').update({ teacherId: teacher.uid });
  await assert.rejects(updateDoc(doc(teacher.firestore, delegateLesson.path), { attendanceDelegateId: coordinator.uid }), deny);
  await call(teacher, 'assignAttendance', { ...delegation,
    plan: { content: 'Ôn mảng', materials: 'Tài liệu bài 2', reminders: 'Kiểm tra bài cũ' } });
  await call(manager, 'assignAttendance', { ...delegation, lessonId: 'delegated-tomorrow' });
  const delegated = (await call(coordinator, 'attendanceLessons')).rows;
  assert.deepEqual(delegated.map(row => [row.id, row.open]), [[delegateLesson.id, true], ['delegated-tomorrow', false]]);
  const lessonDetails = await call(coordinator, 'attendanceDetail', delegation);
  assert.deepEqual(lessonDetails.rows.map(row => row.id), [peer.uid]);
  assert.doesNotMatch(JSON.stringify(lessonDetails), /PRIVATE_FEEDBACK|studentScores|studentEvaluations/);
  assert.equal(lessonDetails.handover.plan.content, 'Ôn mảng');
  await assert.rejects(call(coordinator, 'saveHandover', { lessonId: 'delegated-tomorrow', covered: 'Nội dung', nextSteps: '' }),
    { code: 'failed-precondition' });
  await call(coordinator, 'saveHandover', { lessonId: delegation.lessonId, covered: 'Đã ôn mảng', nextSteps: 'Luyện thêm' });
  assert.equal((await delegateLesson.get()).data().attendanceHandoverReport.covered, 'Đã ôn mảng');
  await assert.rejects(updateDoc(doc(teacher.firestore, delegateLesson.path), { attendanceHandoverReport: null }), deny);
  const mark = { studentId: peer.uid, previous: null, status: 'late' };
  const deliver = data => call(coordinator, 'saveAttendance', { lessonId: delegateLesson.id, marks: [mark], ...data });
  await assert.rejects(deliver({ lessonId: 'delegated-tomorrow' }), { code: 'failed-precondition' });
  await assert.rejects(deliver({ marks: [{ ...mark, studentId: student.uid }] }), deny);
  await assert.rejects(updateDoc(doc(coordinator.firestore, delegateLesson.path), { studentScores: { [peer.uid]: 0 } }), deny);
  await deliver();
  await deliver(); // Safe retry with the same mark.
  await assert.rejects(deliver({ marks: [{ ...mark, status: 'absent' }] }), { code: 'aborted' });
  const attendance = (await delegateLesson.get()).data();
  assert.equal(attendance.studentAttendance[peer.uid], 'late');
  assert.equal(attendance.attendanceTakenBy, coordinator.uid);
  assert.equal(attendance.status, 'completed');
  assert.equal(attendance.studentScores[peer.uid], 10);
  assert.equal(attendance.studentEvaluations[peer.uid], 'PRIVATE_FEEDBACK');
  await assert.rejects(call(coordinator, 'directory', { classId: 'office-elsewhere' }), deny);
  await call(teacher, 'assignAttendance', { ...delegation, assistantId: null });
  await assert.rejects(deliver(), deny);
  await assert.rejects(call(coordinator, 'saveHandover', { lessonId: delegation.lessonId, covered: 'Vượt quyền', nextSteps: '' }), deny);
  await assert.rejects(call(coordinator, 'attendanceDetail', delegation), deny);
  console.log('PASS: Teacher Assistant attendance grants, day limit, withdrawn access and attendance-only writes');


  await Promise.all([
    db.doc('lessons/followup-absence-one').set({ ...scope, date: '2026-01-01', hocPhan: 1, buoi: 1, status: 'completed', studentAttendance: { [student.uid]: 'absent' } }),
    db.doc('lessons/followup-absence-two').set({ ...scope, date: '2026-01-02', hocPhan: 1, buoi: 2, status: 'completed', studentAttendance: { [student.uid]: 'absent' } }),
    db.doc('assignments/followup-missing').set({ ...scope, hocPhan: 1, dueDate: '2026-01-02' }),
    db.doc('submissions/office-submission').update({ gradedAt: new Date() }),
    db.doc('assignments/office-assignment').update({ totalPoints: 10 }),
  ]);
  await db.doc(`users/${teacher.uid}`).update({ status: 'active' });
  const followUpScope = { ...scope, module: 1 };
  const suggestions = await call(coordinator, 'followUpSignals', followUpScope);
  const candidate = suggestions.rows.find(row => row.id === student.uid);
  assert.deepEqual([candidate.absences, candidate.missing, candidate.low], [2, 1, 1]);
  assert.equal((await call(coordinator, 'followUpSignals', { ...scope, module: 2 })).rows.length, 0);
  await assert.rejects(call(otherCoordinator, 'followUpSignals', followUpScope), deny);
  const followUpAssignment = { ...followUpScope, studentId: student.uid, responsibleId: coordinator.uid, note: 'Hẹn buổi ôn.' };
  await assert.rejects(call(coordinator, 'followUpAssign', followUpAssignment), deny);
  const assignedCase = await call(teacher, 'followUpAssign', followUpAssignment);
  assert.deepEqual(await call(teacher, 'followUpAssign', followUpAssignment), assignedCase);
  const assignedCaseView = await call(coordinator, 'cases', { ...scope, caseId: assignedCase.id });
  assert.equal(assignedCaseView.selected.details[0].value, 'Hẹn buổi ôn.');

  const recipients = { ...scope, studentId: student.uid };
  await assert.rejects(call(coordinator, 'parentDraftRecipients', recipients), deny);
  assert.deepEqual((await call(teacher, 'parentDraftRecipients', recipients)).rows.map(row => row.id), [parent.uid]);
  const input = { ...scope, studentId: student.uid, subject: 'Trao đổi tiến độ', body: 'Nội dung kiểm thử.',
    requestId: 'parent-draft-1' };
  const fakeDeliveries = [];
  nodemailer.createTransport = () => ({ sendMail: async mail => { fakeDeliveries.push(mail); return { accepted: [mail.to] }; } });
  try {
    const draft = await call(coordinator, 'parentDraftSubmit', input);
    assert.deepEqual(await call(coordinator, 'parentDraftSubmit', input), draft);
    assert.equal(fakeDeliveries.length, 0);
    await assert.rejects(getDoc(doc(coordinator.firestore, 'parentMessageDrafts', draft.id)), deny);
    assert.equal((await call(teacher, 'parentDrafts', scope)).rows[0].status, 'pending');
    const approve = { ...scope, draftId: draft.id, decision: 'approve', parentId: parent.uid };
    await assert.rejects(call(coordinator, 'parentDraftReview', approve), deny);
    await assert.rejects(call(manager, 'parentDraftReview', approve), deny);
    await assert.rejects(call(teacher, 'parentDraftReview', { ...approve, parentId: teacher.uid }), { code: 'failed-precondition' });
    await Promise.all([call(teacher, 'parentDraftReview', approve), call(teacher, 'parentDraftReview', approve)]);
    assert.equal(fakeDeliveries.length, 1);
    assert.equal(fakeDeliveries[0].to, 'parent@example.test');
    assert.equal((await call(teacher, 'parentDrafts', scope)).rows[0].status, 'sent');
    const returned = await call(coordinator, 'parentDraftSubmit', { ...input, requestId: 'parent-draft-2' });
    await call(teacher, 'parentDraftReview', { ...scope, draftId: returned.id, decision: 'reject', reason: 'Bổ sung ngày học.' });
    assert.equal((await call(coordinator, 'parentDrafts', scope)).rows.find(row => row.id === returned.id).reason, 'Bổ sung ngày học.');
    const stale = await call(coordinator, 'parentDraftSubmit', { ...input, requestId: 'parent-draft-3' });
    await db.doc(`users/${parent.uid}`).update({ personalEmail: '' });
    await assert.rejects(call(teacher, 'parentDraftReview', { ...approve, draftId: stale.id }), { code: 'failed-precondition' });
    await db.doc(`users/${parent.uid}`).update({ personalEmail: 'parent@example.test' });
    nodemailer.createTransport = () => ({ sendMail: async () => { throw Object.assign(new Error('SMTP timeout'), { code: 'ETIMEDOUT' }); } });
    const uncertain = { ...approve, draftId: stale.id };
    assert.equal((await call(teacher, 'parentDraftReview', uncertain)).status, 'delivery_unknown');
    nodemailer.createTransport = () => ({ sendMail: async mail => { fakeDeliveries.push(mail); return { accepted: [mail.to] }; } });
    assert.equal((await call(teacher, 'parentDraftReview', uncertain)).status, 'delivery_unknown');
    assert.equal(fakeDeliveries.length, 1);
  } finally {
    nodemailer.createTransport = originalTransport;
  }
  console.log('PASS: handover, module signals, scoped follow-up, draft review and single-recipient single-send semantics');
  await db.doc('classes/office-class').update({ studentIds: [student.uid, peer.uid] });
  await edit(manager, { coordinatorStudentIds: [student.uid] });
  assert.deepEqual((await call(coordinator, 'directory', scope)).rows.filter(row => row.role === 'student').map(row => row.id), [student.uid]);
  assert.deepEqual((await call(coordinator, 'results', scope)).rows.map(row => row.id), [student.uid]);
  await assert.rejects(call(coordinator, 'studentWork', { ...scope, studentId: peer.uid }), deny);
  await assert.rejects(call(coordinator, 'supportRequest', { ...scope, studentId: peer.uid, module: 1, note: 'Không được giao' }), deny);
  const ticket = await call(coordinator, 'supportRequest', { ...scope, studentId: student.uid, module: 1, note: 'Hỗ trợ làm bài' });
  assert.equal((await call(manager, 'supportTickets', scope)).rows[0].status, 'pending');
  const approval = { ...scope, ticketId: ticket.id, decision: 'approve' };
  await assert.rejects(call(teacher, 'supportReview', approval), deny);
  const reviewed = await call(manager, 'supportReview', approval);
  assert.equal((await db.doc(`risk_cases/${reviewed.caseId}`).get()).data().responsibleId, coordinator.uid);
  assert.deepEqual(await call(manager, 'supportReview', approval), reviewed);
  await db.doc('capstone_projects/followup-project').set({ ...scope, title: 'Đồ án mẫu', deadline: '2026-01-04' });
  const workRows = (await call(coordinator, 'studentWork', { ...scope, studentId: student.uid })).rows;
  assert.deepEqual(new Set(workRows.map(row => row.kind)), new Set(['Bài tập', 'Bài thi', 'Đồ án']));
  const reminder = { ...scope, studentId: student.uid, workId: 'followup-project', kind: 'Đồ án' };
  assert.equal((await call(coordinator, 'studentReminder', reminder)).sent, true);
  assert.equal((await call(coordinator, 'studentReminder', reminder)).sent, false);
  await edit(manager, { coordinatorStudentIds: [] });
  assert.deepEqual((await call(coordinator, 'directory', scope)).rows, []);
  await assert.rejects(call(coordinator, 'cases', { ...scope, caseId: reviewed.caseId }), deny);
  await assert.rejects(call(coordinator, 'studentReminder', reminder), deny);
  await edit(manager, { coordinatorStudentIds: null });
  console.log('PASS: per-student TA scope, support approval, scoped work and duplicate reminder prevention');
  await db.doc('classes/office-class').update({ teacherIds: [adminTeacher.uid] });
  assert.equal((await getDoc(doc(adminTeacher.firestore, 'exams', 'office-exam'))).data().title, 'Bài thi 1');
  await edit(manager, { coordinatorClassIds: ['office-second'] });
  await assert.rejects(call(coordinator, 'monitor', { ...scope, examId: 'office-exam' }), deny);
  await assert.rejects(call(coordinator, 'cases', scope), deny);
  assert.deepEqual((await call(coordinator, 'classes')).rows.map(row => row.id), ['office-second']);
  console.log('PASS: coordinator class scope, safe summaries, case ownership, proctor assignment, and admin-only certificate issuance');
}

verify().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  await Promise.all([...apps.map(deleteApp), deleteAdminApp(getAdminApp()), metadataClient?.close()]);
});

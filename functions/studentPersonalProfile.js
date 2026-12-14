const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { FieldPath, FieldValue } = require('firebase-admin/firestore');
const { requireAccount, requiresStudentPhoto, studentPersonalProfileComplete, STUDENT_PROFILE_VERSION } = require('./access');
const { roles } = require('./proctoring/policy');
const { normalizeNotificationEmail } = require('./notificationEmail');

const todayInVietnam = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
const isDocumentId = value => typeof value === 'string' && /^[\w-]{1,160}$/.test(value);
const clean = value => typeof value === 'string' ? value.trim() : '';

async function linkedGuardian(db, uid, parentId) {
  const fields = ['role', 'roles', 'displayName', 'name', 'personalEmail', 'email', 'phoneNumber', 'phone', 'status'];
  const isGuardian = account => account && roles(account).includes('parent') && account.status !== 'inactive';
  let guardian;
  if (isDocumentId(parentId)) {
    const [parent] = await db.getAll(db.doc(`users/${parentId}`), { fieldMask: fields });
    const account = parent.data();
    if (isGuardian(account)) guardian = account;
  }
  if (!guardian) {
    const linked = await db.collection('users').where('studentId', '==', uid).select(...fields).get();
    const guardians = linked.docs.map(item => item.data()).filter(isGuardian);
    if (guardians.length === 1) guardian = guardians[0];
  }
  return guardian ? {
    name: clean(guardian.displayName) || clean(guardian.name),
    email: normalizeNotificationEmail(guardian.personalEmail) || normalizeNotificationEmail(guardian.email),
    phone: clean(guardian.phoneNumber) || clean(guardian.phone),
  } : null;
}

async function classOverview(db, uid) {
  const query = db.collection('classes').where('studentIds', 'array-contains', uid);
  const classrooms = await query.select('className', 'subjectName', 'subjectId', 'teacherId', 'teacherIds',
    new FieldPath('studentStatuses', uid)).get();
  const rows = classrooms.docs.map(item => ({ ...item.data(), id: item.id }));
  const teacherIds = row => [row.teacherId, ...(Array.isArray(row.teacherIds) ? row.teacherIds : [])].filter(isDocumentId);
  const teacherKeys = [...new Set(rows.flatMap(teacherIds))];
  const subjectKeys = [...new Set(rows.map(row => row.subjectId).filter(isDocumentId))];
  const [teacherDocs, subjectDocs] = await Promise.all([
    teacherKeys.length ? db.getAll(...teacherKeys.map(key => db.doc(`users/${key}`)),
      { fieldMask: ['displayName', 'name', 'role', 'roles'] }) : [],
    subjectKeys.length ? db.getAll(...subjectKeys.map(key => db.doc(`subjects/${key}`)),
      { fieldMask: ['subjectName'] }) : [],
  ]);
  const teachers = new Map(teacherDocs.flatMap(doc => {
    const account = doc.data();
    return account && roles(account).some(role => ['admin', 'teacher', 'coordinator'].includes(role))
      ? [[doc.id, clean(account.displayName) || clean(account.name)]] : [];
  }));
  const subjects = new Map(subjectDocs.map(doc => [doc.id, clean(doc.data()?.subjectName)]));
  const today = todayInVietnam.format(new Date());
  return rows.map(row => {
    const enrollment = row.studentStatuses?.[uid];
    const status = enrollment?.status === 'withdrawn' ? 'withdrawn'
      : enrollment?.status === 'paused' && !(enrollment.leave?.date > today) ? 'paused' : 'active';
    return {
      id: row.id,
      name: clean(row.className) || 'Lớp chưa đặt tên',
      course: subjects.get(row.subjectId) || clean(row.subjectName),
      teachers: [...new Set(teacherIds(row).map(key => teachers.get(key)).filter(Boolean))],
      status,
    };
  }).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

exports.saveStudentPersonalProfile = onCall(require('./profileHistory').historyOptions, async request => {
  const { db, uid, user } = await requireAccount(request, ['student'], { allowIncompleteStudentProfile: true });
  if (!requiresStudentPhoto(user)) throw new HttpsError('permission-denied', 'Chức năng này dành cho tài khoản học sinh.');
  if (request.data?.action === 'readAccountDetails') {
    const classrooms = await db.collection('classes').where('studentIds', 'array-contains', uid).select('className').get();
    return { classNames: classrooms.docs.map(item => item.data().className).filter(name => typeof name === 'string' && name.trim())
      .sort((a, b) => a.localeCompare(b, 'vi')) };
  }
  if (request.data?.action === 'readProfileOverview') {
    const [guardian, classes] = await Promise.all([linkedGuardian(db, uid, user.parentId), classOverview(db, uid)]);
    return { guardian, classes };
  }
  if (request.data?.action !== undefined) throw new HttpsError('invalid-argument', 'Thao tác hồ sơ không hợp lệ.');

  const { birthDate, phoneNumber, schoolName, contactEmail, displayName, confirmed } = request.data || {};
  const name = clean(displayName);
  if (displayName !== undefined && (!name || name.length > 160 || /[\r\n\t]/.test(name))) {
    throw new HttpsError('invalid-argument', 'Hãy nhập họ tên hiển thị hợp lệ.');
  }
  const date = typeof birthDate === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(birthDate)
    ? new Date(`${birthDate}T00:00:00Z`) : null;
  if (!date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== birthDate ||
      birthDate > todayInVietnam.format(new Date())) {
    throw new HttpsError('invalid-argument', 'Ngày sinh không hợp lệ.');
  }
  const phone = typeof phoneNumber === 'string' ? phoneNumber.replace(/[\s().-]/g, '') : '';
  if (!/^\+?\d{8,15}$/.test(phone) || phoneNumber.length > 32) {
    throw new HttpsError('invalid-argument', 'Hãy nhập số điện thoại hợp lệ.');
  }
  const school = typeof schoolName === 'string' ? schoolName.trim() : '';
  if (school.length > 160 || !/\p{L}/u.test(school) || /[\r\n\t]/.test(school)) {
    throw new HttpsError('invalid-argument', 'Hãy nhập tên trường đang học.');
  }

  const accountRef = db.doc(`users/${uid}`);
  const personalRef = db.doc(`studentPersonalProfiles/${uid}`);
  await db.runTransaction(async transaction => {
    const account = (await transaction.get(accountRef)).data();
    if (!account || !requiresStudentPhoto(account)) throw new HttpsError('permission-denied', 'Tài khoản đã thay đổi quyền truy cập.');
    const complete = studentPersonalProfileComplete(account);
    const systemEmail = normalizeNotificationEmail(account.personalEmail);
    let newEmail;
    const stored = (await transaction.get(personalRef)).data();
    if (!systemEmail) {
      const storedEmail = normalizeNotificationEmail(stored?.contactEmail);
      if (contactEmail !== undefined && (complete || !storedEmail)) {
        newEmail = normalizeNotificationEmail(contactEmail);
        if (!newEmail) throw new HttpsError('invalid-argument', 'Hãy nhập email nhận thông báo hợp lệ.');
      }
      if (!complete && !storedEmail && !newEmail) {
        throw new HttpsError('failed-precondition', 'Hãy bổ sung email nhận thông báo trước khi tiếp tục.');
      }
    }
    if (!complete && (confirmed !== true || !name)) {
      throw new HttpsError('failed-precondition', 'Hãy xác nhận thông tin cơ bản và liên hệ trước khi tiếp tục.');
    }
    const { record, changes } = require('./profileEvents');
    const fields = changes({ ...stored, displayName: account.displayName }, {
      birthDate, phoneNumber:phone, schoolName:school, ...(name ? {displayName:name}:{}),
      ...(newEmail ? {contactEmail:newEmail}:{}),
    });
    if (!complete || fields.length) record(transaction,db,uid,complete?'change':'first',{fields});
    transaction.set(personalRef, { birthDate, phoneNumber: phone, schoolName: school,
      ...(newEmail ? { contactEmail: newEmail } : {}), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    transaction.update(accountRef, { studentProfileComplete: true, studentProfileVersion: STUDENT_PROFILE_VERSION,
      ...(name ? { displayName: name } : {}), phoneNumber: FieldValue.delete(), phone: FieldValue.delete() });
  });
  return { success: true };
});

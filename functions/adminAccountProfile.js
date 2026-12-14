const { getAuth } = require('firebase-admin/auth');
const { FieldPath, FieldValue } = require('firebase-admin/firestore');
const { studentPauseDate } = require('./studentPause');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount, requiresStudentPhoto, studentPersonalProfileComplete } = require('./access');
const { id, roles } = require('./proctoring/policy');
const { normalizeNotificationEmail } = require('./notificationEmail');
const { publishAdminAvatar, revokePublishedAvatar } = require('./studentAvatar');

const rolesAllowed = ['admin', 'teacher', 'coordinator', 'student', 'parent'];
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

const invalid = label => new HttpsError('invalid-argument', `${label} không hợp lệ.`);

function string(value, label, limit, required = false) {
  if (typeof value !== 'string' || value.trim().length > limit || /[\r\n\t]/.test(value) || (required && !value.trim())) {
    throw invalid(label);
  }
  return value.trim();
}

function email(value, label, required = false) {
  const text = string(value, label, 254, required);
  const address = normalizeNotificationEmail(text);
  if (text && !address) throw invalid(label);
  return address;
}

function phone(value, label) {
  const text = string(value, label, 32);
  const normalized = text.replace(/[\s().-]/g, '');
  if (text && !/^\+?\d{8,15}$/.test(normalized)) throw invalid(label);
  return normalized;
}

function date(value, label, pastOnly = false) {
  const text = string(value, label, 10);
  if (!text) return '';
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(text)) throw invalid(label);
  const parsed = new Date(`${text}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text
      || (pastOnly && text > today.format(new Date()))) throw invalid(label);
  return text;
}

function accountRoles(value) {
  if (!Array.isArray(value) || !value.length || value.some(role => !rolesAllowed.includes(role))) throw invalid('Vai trò');
  return [...new Set(value)];
}

const accountFields = {
  displayName: value => string(value, 'Họ và tên', 160, true),
  email: value => email(value, 'Email đăng nhập', true).toLowerCase(),
  personalEmail: value => email(value, 'Email cá nhân'),
  phoneNumber: value => phone(value, 'Số điện thoại'),
  studentCode: value => string(value, 'Mã học viên', 80),
  roles: accountRoles,
  coordinatorClassIds: classIds,
  coordinatorStudentIds: value => value === null ? null : classIds(value),
  status: value => {
    if (!['active', 'inactive'].includes(value)) throw invalid('Trạng thái');
    return value;
  },
  parentId: value => value === null ? value : id(value, 'Phụ huynh'),
  studentId: value => value === null ? value : id(value, 'Học viên được liên kết'),
};

const officeFields = {
  guardianName: value => string(value, 'Tên người giám hộ', 160),
  relationship: value => string(value, 'Quan hệ với học viên', 80),
  phone: value => phone(value, 'Số điện thoại người giám hộ'),
  email: value => email(value, 'Email người giám hộ'),
  enrolledOn: value => date(value, 'Ngày nhập học'),
};

const studentFields = {
  birthDate: value => date(value, 'Ngày sinh', true),
  schoolName: value => string(value, 'Trường đang học', 160),
  phoneNumber: value => phone(value, 'Số điện thoại học viên'),
  contactEmail: value => email(value, 'Email nhận thông báo'),
  officeDetails: value => validateFields(value, officeFields),
};

exports.validateStudentEnrollmentProfile = value => validateFields(value, {
  birthDate: studentFields.birthDate,
  schoolName: studentFields.schoolName,
  phoneNumber: studentFields.phoneNumber,
});

function validateFields(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('Thông tin cập nhật');
  return Object.fromEntries(Object.entries(value).map(([field, input]) => {
    if (!Object.hasOwn(allowed, field)) throw invalid('Trường thông tin');
    return [field, allowed[field](input)];
  }));
}

function classIds(value) {
  if (!Array.isArray(value) || value.length > 200) throw invalid('Danh sách lớp');
  return [...new Set(value.map(item => id(item, 'Lớp học')))];
}

async function updateLoginEmail(targetId, newEmail) {
  const auth = getAuth();
  try {
    const previous = await auth.getUser(targetId);
    if (previous.email === newEmail) return null;
    await auth.updateUser(targetId, { email: newEmail, emailVerified: false });
    return previous;
  } catch (error) {
    if (error.code === 'auth/email-already-exists') throw new HttpsError('already-exists', 'Email đăng nhập đã được sử dụng.');
    if (error.code === 'auth/user-not-found') throw new HttpsError('not-found', 'Tài khoản đăng nhập không tồn tại trong Firebase Auth.');
    throw error;
  }
}

async function restoreLoginEmail(accountRef, uid, newEmail, oldAuth) {
  try {
    const [account, liveAuth] = await Promise.all([accountRef.get(), getAuth().getUser(uid)]);
    const currentEmail = account.data()?.email || oldAuth.email;
    if (liveAuth.email === newEmail && currentEmail && currentEmail !== newEmail) {
      await getAuth().updateUser(uid, { email: currentEmail,
        emailVerified: currentEmail === oldAuth.email && oldAuth.emailVerified });
    }
  } catch (error) {
    console.error('Could not restore account sign-in email:', error.code);
    throw new HttpsError('internal', 'Chưa đồng bộ được email đăng nhập. Hãy mở lại hồ sơ và lưu lại địa chỉ cần dùng.');
  }
}

exports.adminUpdateAccountProfile = onCall({ enforceAppCheck: true }, async request => {
  const { db, uid: actorId } = await requireAccount(request, ['admin']);
  const { uid, account, personal = {}, addClasses = [], removeClasses = [], avatarFile } = request.data || {};
  const targetId = id(uid, 'Tài khoản');
  const changes = validateFields(account, accountFields);
  const personalChanges = validateFields(personal, studentFields);
  const adding = classIds(addClasses);
  const removing = classIds(removeClasses);
  if (adding.length + removing.length > 200 || adding.some(classId => removing.includes(classId))) throw invalid('Danh sách lớp');
  const links = [['parentId', 'parent'], ['studentId', 'student']].filter(([field]) => changes[field]);
  if (links.some(([field]) => changes[field] === targetId)) throw invalid('Liên kết gia đình');

  const accountRef = db.doc(`users/${targetId}`);
  const personalRef = db.doc(`studentPersonalProfiles/${targetId}`);
  const reviewRef = db.doc(`studentAvatarReviews/${targetId}`);
  const original = (await accountRef.get()).data();
  if (!original) throw new HttpsError('not-found', 'Không tìm thấy tài khoản.');
  let previousAuth;
  let published;
  let previousAvatarPath;

  try {
    if (avatarFile !== undefined) published = await publishAdminAvatar(actorId, targetId, avatarFile);
    if (changes.email) previousAuth = await updateLoginEmail(targetId, changes.email);
    previousAvatarPath = await db.runTransaction(async transaction => {
      const [accountSnapshot, personalSnapshot, reviewSnapshot] = await transaction.getAll(accountRef, personalRef, reviewRef);
      const current = accountSnapshot.data();
      if (!current) throw new HttpsError('not-found', 'Không tìm thấy tài khoản.');
      if (changes.email && current.email !== original.email && current.email !== changes.email) {
        throw new HttpsError('aborted', 'Email đăng nhập vừa được sửa. Hãy mở lại hồ sơ.');
      }
      const next = { ...current, ...changes };
      if (requiresStudentPhoto(next) && Object.hasOwn(changes, 'phoneNumber')) throw invalid('Số điện thoại học viên');
      const beforePersonal = personalSnapshot.data() || {};
      const updatedPersonal = { ...personalChanges };
      // An explicit personal email edit replaces the saved notification destination.
      if (roles(next).includes('student') && Object.hasOwn(changes, 'personalEmail')
          && beforePersonal.contactEmail && !Object.hasOwn(updatedPersonal, 'contactEmail')) {
        updatedPersonal.contactEmail = '';
      }
      const privateProfile = { ...beforePersonal, ...updatedPersonal };
      if (links.length) {
        const related = await transaction.getAll(...links.map(([field]) => db.doc(`users/${changes[field]}`)));
        if (related.some((row, index) => !row.exists || !roles(row.data()).includes(links[index][1]))) {
          throw invalid('Liên kết gia đình');
        }
      }
      if ((Object.keys(personalChanges).length || adding.length) && !roles(next).includes('student')) {
        throw invalid('Vai trò học viên');
      }
      const assignedClasses = changes.coordinatorClassIds || [];
      if (Array.isArray(changes.coordinatorStudentIds)) {
        if (!roles(next).includes('coordinator')) throw invalid('Vai trò Teacher Assistant');
        const scope = next.coordinatorClassIds || [];
        const snapshots = scope.length ? await transaction.getAll(...scope.map(classId => db.doc(`classes/${classId}`))) : [];
        const members = new Set(snapshots.flatMap(row => row.data()?.studentIds || []));
        if (changes.coordinatorStudentIds.some(uid => !members.has(uid))) throw invalid('Học viên trong lớp được phân công');
      }
      if (assignedClasses.length && !roles(next).includes('coordinator')) throw invalid('Vai trò Teacher Assistant');
      const affectedClasses = [...new Set([...adding, ...removing, ...assignedClasses])];
      const classes = affectedClasses.length
        ? await transaction.getAll(...affectedClasses.map(classId => db.doc(`classes/${classId}`))) : [];
      const addingIds = new Set(adding);
      if (classes.some(row => !row.exists && (addingIds.has(row.id) || assignedClasses.includes(row.id)))) throw invalid('Lớp học');
      const updated = { ...changes, updatedAt: new Date().toISOString() };
      if (changes.roles && !roles(next).includes('coordinator')) {
        updated.coordinatorClassIds = FieldValue.delete();
        updated.coordinatorStudentIds = FieldValue.delete();
      }
      if (requiresStudentPhoto(next) && Object.hasOwn(personalChanges, 'phoneNumber')) {
        updated.phoneNumber = FieldValue.delete();
        updated.phone = FieldValue.delete();
      }
      if (requiresStudentPhoto(next) && studentPersonalProfileComplete(current) &&
          (['birthDate', 'schoolName', 'phoneNumber', 'contactEmail'].some(field => Object.hasOwn(personalChanges, field))
            || Object.hasOwn(changes, 'personalEmail')) &&
          (!privateProfile.birthDate || !privateProfile.schoolName || !privateProfile.phoneNumber
            || !(normalizeNotificationEmail(next.personalEmail) || normalizeNotificationEmail(privateProfile.contactEmail)))) {
        updated.studentProfileComplete = false;
      }
      if (published) {
        updated.photoURL = published.url;
        if (requiresStudentPhoto(next)) {
          updated.studentPhoto = { status: 'approved', url: published.url };
          transaction.set(reviewRef, { status: 'approved', fileName: avatarFile, sha256: published.sha256,
            publishedPath: published.file.name, reason: '', reviewedBy: actorId, reviewedAt: FieldValue.serverTimestamp() });
        } else if (reviewSnapshot.exists || current.studentPhoto) {
          updated.studentPhoto = FieldValue.delete();
          if (reviewSnapshot.exists) transaction.delete(reviewRef);
        }
      }
      transaction.update(accountRef, updated);
      if (Object.keys(updatedPersonal).length) {
        transaction.set(personalRef, { ...updatedPersonal, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      }
      for (const classroom of classes) {
        if (!classroom.exists) continue;
        if (addingIds.has(classroom.id) && !classroom.data().studentIds?.includes(targetId)) {
          transaction.update(classroom.ref,
            'studentIds', FieldValue.arrayUnion(targetId),
            new FieldPath('studentEnrollmentDates', targetId), studentPauseDate(Date.now()),
            'updatedAt', FieldValue.serverTimestamp());
        } else if (removing.includes(classroom.id)) {
          transaction.update(classroom.ref, {
            studentIds: FieldValue.arrayRemove(targetId), updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
      return reviewSnapshot.data()?.publishedPath;
    });
  } catch (error) {
    if (published) await published.file.delete({ ignoreNotFound: true }).catch(console.error);
    if (previousAuth) await restoreLoginEmail(accountRef, targetId, changes.email, previousAuth);
    throw error;
  }

  if (published) await revokePublishedAvatar(targetId, previousAvatarPath);
  if (changes.displayName) {
    await getAuth().updateUser(targetId, { displayName: changes.displayName }).catch(error =>
      console.error('Could not synchronize Auth display name:', error.code));
  }
  return { success: true };
});

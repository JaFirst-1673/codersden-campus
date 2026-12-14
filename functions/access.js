const { getFirestore } = require('firebase-admin/firestore');
const { HttpsError } = require('firebase-functions/v2/https');
const { coordinatorOnly } = require('./coordinatorAccess');
const { roles } = require('./proctoring/policy');

const PRIVACY_VERSION = '2026-11-24';
const STUDENT_PROFILE_VERSION = 2;

function requiresStudentPhoto(user) {
  const accountRoles = roles(user);
  return accountRoles.includes('student') && !accountRoles.some(role => ['admin', 'teacher', 'coordinator'].includes(role));
}

function assertStudentOnboardingComplete(user) {
  if (!requiresStudentPhoto(user)) return;
  if (!studentPersonalProfileComplete(user)) {
    throw new HttpsError('failed-precondition', 'Hãy cập nhật thông tin cá nhân trước khi sử dụng EduTrack.');
  }
  const status = user.studentPhoto?.status;
  if (status === 'pending' || (status === 'approved' && user.photoURL && user.studentPhoto.url === user.photoURL)) return;
  if (status === 'rejected') {
    throw new HttpsError('failed-precondition', 'Ảnh đại diện đã bị từ chối. Hãy tải ảnh khác để tiếp tục.');
  }
  throw new HttpsError('failed-precondition', 'Hãy gửi ảnh đại diện trước khi sử dụng EduTrack.');
}

function studentPersonalProfileComplete(user) {
  return user.studentProfileComplete === true && user.studentProfileVersion === STUDENT_PROFILE_VERSION;
}

function assertCurrentPasswordSession(user, token) {
  const revision = token?.campusSession;
  const login = revision === user.deviceRevision ? user.deviceLogin : user.browserSessions?.[revision];
  if (requiresStudentPhoto(user) && (!revision || !login || token?.campusLogin !== login)) {
    throw new HttpsError('permission-denied', 'Thiết bị chưa được duyệt. Hãy đăng nhập lại trên thiết bị đã đăng ký.');
  }
  if (user.accessSuspended === true || (user.accessChangedAtSeconds && !(token?.auth_time >= user.accessChangedAtSeconds))) {
    throw new HttpsError('permission-denied', 'Phiên đăng nhập đã bị khóa hoặc hết hạn.');
  }
  if (user.forcePasswordChange === true || (user.passwordChangedAtSeconds && !(token?.auth_time >= user.passwordChangedAtSeconds))) {
    throw new HttpsError('failed-precondition', 'Hãy đổi mật khẩu tạm và đăng nhập lại để tiếp tục.');
  }
}

async function requireAccount(request, allowedRoles, { allowIncompleteStudentProfile = false, allowCoordinator = false } = {}) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Vui lòng đăng nhập.');
  const db = getFirestore();
  const [profile, receipt] = await Promise.all([
    db.doc(`users/${uid}`).get(),
    db.doc(`privacyConsents/${uid}/versions/${PRIVACY_VERSION}`).get(),
  ]);
  const user = profile.data();
  if (!user || (!allowCoordinator && coordinatorOnly(user)) || (allowedRoles && !roles(user).some(role => allowedRoles.includes(role)))) {
    throw new HttpsError('permission-denied', 'Bạn không có quyền thực hiện thao tác này.');
  }
  assertCurrentPasswordSession(user, request.auth.token);
  if (!receipt.exists) throw new HttpsError('failed-precondition', 'Vui lòng xác nhận chính sách quyền riêng tư.');
  if (!allowIncompleteStudentProfile) assertStudentOnboardingComplete(user);
  return { db, uid, user };
}

module.exports = {
  requireAccount, assertCurrentPasswordSession, requiresStudentPhoto, assertStudentOnboardingComplete, studentPersonalProfileComplete,
  PRIVACY_VERSION, STUDENT_PROFILE_VERSION,
};

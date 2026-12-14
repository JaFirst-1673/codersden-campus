const { marker, purgeProfile } = require('./profileCleanup');
const { getAuth } = require('firebase-admin/auth');
const { HttpsError, onCall } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');

exports.deleteManagedAccount = onCall({ enforceAppCheck: true }, async (request) => {
  const { db, uid: actorId, user } = await requireAccount(request, ['admin']);
  const { uid } = request.data || {};
  if (typeof uid !== 'string' || !uid || uid.length > 128 || /[/\s]/.test(uid) || uid === '.' || uid === '..') {
    throw new HttpsError('invalid-argument', 'Tài khoản cần xóa không hợp lệ.');
  }
  if (user.status === 'inactive' || uid === actorId) {
    throw new HttpsError('permission-denied', 'Bạn không thể thực hiện thao tác xóa tài khoản này.');
  }

  // Release the login before hiding the account. A repeat can finish profile cleanup by UID.
  try {
    await getAuth().deleteUser(uid);
  } catch (error) {
    if (error.code !== 'auth/user-not-found') {
      throw new HttpsError('unavailable', 'Chưa xóa được quyền đăng nhập. Vui lòng thử lại.');
    }
  }

  const batch = db.batch();
  batch.delete(db.doc(`users/${uid}`));
  batch.delete(db.doc(`studentPersonalProfiles/${uid}`));
  batch.delete(db.doc(`studentDevices/${uid}`));
  batch.delete(db.doc(`studentAvatarReviews/${uid}`));
  batch.set(marker(db, uid), { uid, pendingRemoval: true });
  try {
    await batch.commit();
    await purgeProfile(db, uid);
  } catch {
    throw new HttpsError('unavailable', 'Đã xóa quyền đăng nhập. Hãy thử xóa lại để hoàn tất việc dọn hồ sơ.');
  }
  return { success: true };
});

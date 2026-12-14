const { getAuth } = require('firebase-admin/auth');
const { HttpsError, onCall } = require('firebase-functions/v2/https');
const { authRequest, webKey } = require('./requiredPasswordChange');
const { change } = require('./passwordSync');

async function complete(request) {
  const { code, password } = request.data || {};
  if (typeof code !== 'string' || !code || code.length > 2048 ||
      typeof password !== 'string' || password.length < 10 || password.length > 4096) {
    throw new HttpsError('invalid-argument', 'Thông tin đặt mật khẩu chưa hợp lệ.');
  }
  const verified = await authRequest(webKey, 'resetPassword', { oobCode: code });
  if (verified.requestType !== 'PASSWORD_RESET' || !verified.email) {
    throw new HttpsError('failed-precondition', 'Liên kết không còn hiệu lực.');
  }
  const user = await getAuth().getUserByEmail(verified.email);
  if (user.disabled) throw new HttpsError('permission-denied', 'Tài khoản không khả dụng.');
  return change(user.uid, () => {}, () =>
    authRequest(webKey, 'resetPassword', { oobCode: code, newPassword: password }));
}
exports.complete = complete;
exports.completeCampusPassword = onCall({ enforceAppCheck: true, timeoutSeconds: 60 }, complete);

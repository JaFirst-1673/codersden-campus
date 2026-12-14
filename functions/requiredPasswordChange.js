const { accessUnavailable } = require('./passwordState');
const { change } = require('./passwordSync');
const { assertCurrentPasswordSession } = require('./access');
const { getAuth } = require('firebase-admin/auth');
const webKey = 'AIzaSyAtRMg7DhhmvMnOfNJIVI_cx8MpVWMNreg';
const { HttpsError, onCall } = require('firebase-functions/v2/https');

async function authRequest(apiKey, action, data) {
  const emulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const origin = emulator ? `http://${emulator}/identitytoolkit.googleapis.com` : 'https://identitytoolkit.googleapis.com';
  const url = new URL(`/v1/accounts:${action}`, origin);
  if (emulator) url.pathname = `/identitytoolkit.googleapis.com${url.pathname}`;
  url.searchParams.set('key', apiKey);

  let response, result;
  try {
    response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data), signal: AbortSignal.timeout(12000),
    });
    result = await response.json();
  } catch {
    throw new HttpsError('unavailable', 'Máy chủ xác thực chưa phản hồi. Hãy thử lại.');
  }
  if (response.ok) return result;
  const reason = result.error?.message || '';
  if (['INVALID_OOB_CODE', 'EXPIRED_OOB_CODE'].includes(reason)) {
    throw new HttpsError('failed-precondition', 'Liên kết không còn hiệu lực.', { expired: true });
  }
  if (['INVALID_PASSWORD', 'INVALID_LOGIN_CREDENTIALS', 'EMAIL_NOT_FOUND'].includes(reason)) {
    throw new HttpsError('failed-precondition', 'Mật khẩu hiện tại chưa đúng.', { field: 'currentPassword' });
  }
  if (/^(WEAK_PASSWORD|PASSWORD_DOES_NOT_MEET_REQUIREMENTS)/.test(reason)) {
    throw new HttpsError('invalid-argument', 'Mật khẩu mới chưa đáp ứng yêu cầu bảo mật.', { field: 'newPassword' });
  }
  if (reason === 'TOO_MANY_ATTEMPTS_TRY_LATER') {
    throw new HttpsError('resource-exhausted', 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.');
  }
  throw new HttpsError('failed-precondition', 'Không thể xác thực để đổi mật khẩu. Hãy đăng nhập lại rồi thử lại.');
}

function currentSession(profile, token) {
  return !accessUnavailable(profile) && Number.isSafeInteger(token.auth_time) &&
    token.auth_time >= Math.max(profile.accessChangedAtSeconds || 0, profile.passwordChangedAtSeconds || 0);
}

async function changeWithPassword(request, required) {
  const uid = request.auth?.uid;
  const email = request.auth?.token?.email;
  if (!uid || !email) throw new HttpsError('unauthenticated', 'Vui lòng đăng nhập lại.');
  const { currentPassword, newPassword } = request.data || {};
  if (typeof currentPassword !== 'string' || !currentPassword || currentPassword.length > 4096 ||
      typeof newPassword !== 'string' || newPassword.length < 10 || newPassword.length > 4096) {
    throw new HttpsError('invalid-argument', 'Thông tin đổi mật khẩu chưa hợp lệ.');
  }
  if (currentPassword === newPassword) {
    throw new HttpsError('invalid-argument', 'Hãy chọn mật khẩu mới khác mật khẩu hiện tại.', { field: 'newPassword' });
  }

  const session = await authRequest(webKey, 'signInWithPassword', { email, password: currentPassword, returnSecureToken: true });
  const verified = await getAuth().verifyIdToken(session.idToken, true).catch(() => null);
  if (verified?.uid !== uid) throw new HttpsError('unauthenticated', 'Phiên xác thực không hợp lệ.');
  return change(uid, profile => {
    if (!currentSession(profile, request.auth.token)) {
      throw new HttpsError('permission-denied', 'Phiên đã hết hạn hoặc tài khoản bị khóa. Hãy đăng nhập lại.');
    }
    if (required && profile.forcePasswordChange !== true) {
      throw new HttpsError('failed-precondition', 'Tài khoản không còn yêu cầu đổi mật khẩu. Hãy đăng nhập lại.');
    }
    if (!required) assertCurrentPasswordSession(profile, request.auth.token);
  }, () => authRequest(webKey, 'update', { idToken: session.idToken, password: newPassword, returnSecureToken: false }));
}

const handleRequiredPasswordChange = request => changeWithPassword(request, true);
exports.webKey = webKey;
exports.changeProfilePassword = onCall({ enforceAppCheck: true, timeoutSeconds: 60 }, request => changeWithPassword(request, false));
exports.authRequest = authRequest;
exports.handleRequiredPasswordChange = handleRequiredPasswordChange;
exports.changeRequiredPassword = onCall({ enforceAppCheck: true, timeoutSeconds: 45 }, handleRequiredPasswordChange);

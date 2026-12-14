const { createDecipheriv } = require('node:crypto');
const { getFirestore } = require('firebase-admin/firestore');
const { onRequest } = require('firebase-functions/v2/https');
const { sendEmail } = require('./emailHelpers');
const { welcomeCredentialsKey } = require('./secrets');

const { campusLogin, renderAccountMail } = require('./accountMail');
const tokenKey = () => Buffer.from(welcomeCredentialsKey.value().trim(), 'hex');

function openCredentials(token) {
  if (typeof token !== 'string' || !/^[\w-]{40,1800}$/.test(token)) return null;
  try {
    const payload = Buffer.from(token, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', tokenKey(), payload.subarray(0, 12));
    decipher.setAuthTag(payload.subarray(12, 28));
    const data = JSON.parse(Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]));
    return data.expires > Date.now() ? data : null;
  } catch {
    return null;
  }
}

function onboardingSteps(student, profile) {
  if (!student) return [
    'Xác nhận chính sách quyền riêng tư.',
    'Nếu chưa thấy hồ sơ của con, liên hệ Coder’s Den để được liên kết tài khoản phụ huynh.',
  ];
  const missing = [
    ['birthDate', 'Ngày sinh'], ['phoneNumber', 'Số điện thoại học sinh'], ['schoolName', 'Tên trường đang học'],
  ].filter(([field]) => !profile[field]).map(([, label]) => label);
  return [
    'Xác nhận chính sách quyền riêng tư và kiểm tra thông tin cá nhân đã điền sẵn.',
    ...(missing.length ? [`Bổ sung thông tin còn thiếu: ${missing.join(', ')}.`] : []),
    'Tải ảnh chân dung rõ mặt làm ảnh đại diện.',
  ];
}

function buildWelcomeMessage({ email, resetLink, displayName, student, profile, studentClassName }) {
  return renderAccountMail({
    subject: 'Chào mừng bạn đến với Campus',
    title: 'Chào mừng bạn đến với Coder’s Den!',
    name: displayName,
    intro: 'Hãy đặt mật khẩu cho tài khoản mới, sau đó đăng nhập bằng email bên dưới.',
    classroom: studentClassName ? `Lớp tại Campus: ${studentClassName}` : '',
    credentials: [['Email đăng nhập', email]],
    actions: [{ label: 'Đặt mật khẩu đầu tiên', href: resetLink }, { label: 'Đăng nhập Campus', href: campusLogin }],
    steps: onboardingSteps(student, profile),
    footer: 'Liên kết đặt mật khẩu chỉ dùng một lần. Nếu hết hạn, chọn “Quên mật khẩu?” tại trang đăng nhập.',
  });
}

async function sendAccountWelcome(details) {
  const result = await sendEmail({ to: details.email, ...buildWelcomeMessage(details),
    senderName: 'Coder’s Den Campus', privateLog: true, timeoutMs: 10000 });
  return result.success;
}

const readWelcomeCredentials = onRequest({ secrets: [welcomeCredentialsKey] }, async (request, response) => {
  response.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  if (request.method !== 'POST') return response.set('Allow', 'POST').sendStatus(405);
  if (!request.is('application/json')) return response.sendStatus(415);
  const credentials = openCredentials(request.body?.token);
  if (!credentials) return response.sendStatus(404);
  const { uid, email, password } = credentials;
  const account = (await getFirestore().doc(`users/${uid}`).get()).data();
  if (!account || account.email !== email || account.status !== 'active' || account.forcePasswordChange !== true) {
    return response.sendStatus(404);
  }
  return response.json({ email, password });
});

module.exports = { buildWelcomeMessage, sendAccountWelcome, readWelcomeCredentials };

const { createCipheriv } = require('node:crypto');
const mockSend = jest.fn();
const mockGetAccount = jest.fn();
jest.mock('./emailHelpers', () => ({ sendEmail: (...args) => mockSend(...args) }));
jest.mock('./secrets', () => ({ welcomeCredentialsKey: { value: () => 'ab'.repeat(32) } }));
jest.mock('firebase-admin/firestore', () => ({
  getFirestore: () => ({ doc: path => ({ get: async () => ({ data: () => mockGetAccount(path) }) }) }),
}), { virtual: true });
jest.mock('firebase-functions/v2/https', () => ({ onRequest: (_, handler) => handler }));

const { buildWelcomeMessage, sendAccountWelcome, readWelcomeCredentials } = require('./accountWelcome');
const account = { resetLink: 'https://example.invalid/setup', uid: 'student', email: 'student@example.test', password: '<temp&123456>', displayName: '<An>',
  student: true, profile: { birthDate: '2010-12-01', schoolName: 'Trường Mẫu' }, studentClassName: 'Lớp <1>' };

function legacyToken(expires) {
  const { uid, email, password } = account;
  const nonce = Buffer.alloc(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from('ab'.repeat(32), 'hex'), nonce);
  const payload = Buffer.concat([cipher.update(JSON.stringify({ uid, email, password, expires })), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), payload]).toString('base64url');
}

async function redeem(token, method = 'POST') {
  const response = { set: jest.fn().mockReturnThis(), sendStatus: jest.fn(), json: jest.fn() };
  await readWelcomeCredentials({ method, is: () => true, body: { token } }, response);
  return response;
}

beforeEach(() => {
  jest.resetAllMocks();
  mockSend.mockResolvedValue({ success: true });
  mockGetAccount.mockReturnValue({ email: account.email, status: 'active', forcePasswordChange: true });
});

test('emails the personal login and missing fields with a setup link', async () => {
  expect(await sendAccountWelcome(account)).toBe(true);
  const mail = mockSend.mock.calls[0][0];
  expect(mail).toMatchObject({ to: account.email, senderName: 'Coder’s Den Campus', privateLog: true });
  expect(mail.text).not.toContain(account.password);
  expect(mail.text).toContain('Bổ sung thông tin còn thiếu: Số điện thoại học sinh.');
  expect(mail.text).toContain('Tải ảnh chân dung');
  expect(mail.html).not.toContain('&lt;temp&amp;123456&gt;');
  expect(mail.html).toContain('Lớp &lt;1&gt;');
  expect(mail.html).toContain('https://codersden.tech/brand/logo-horizontal.png');
  for (const content of [mail.html, mail.text]) {
    expect(content).toContain('https://codersden.tech/login');
    expect(content).toContain(account.resetLink);
    expect(content).not.toMatch(/sao chép|thong-tin-dang-nhap/i);
  }
});

test('still accepts unexpired tokens from welcome emails sent before the button was removed', async () => {
  const token = legacyToken(Date.now() + 60_000);
  const redeemed = await redeem(token);
  expect(redeemed.set).toHaveBeenCalledWith(expect.objectContaining({ 'Cache-Control': 'no-store' }));
  expect(redeemed.json).toHaveBeenCalledWith({ email: account.email, password: account.password });
  expect(mockGetAccount).toHaveBeenCalledWith('users/student');

  expect((await redeem(token, 'GET')).sendStatus).toHaveBeenCalledWith(405);
  expect((await redeem('x' + token)).sendStatus).toHaveBeenCalledWith(404);
  mockGetAccount.mockReturnValue({ email: account.email, status: 'active', forcePasswordChange: false });
  expect((await redeem(token)).sendStatus).toHaveBeenCalledWith(404);
});

test('rejects an expired legacy link and reports SMTP failure separately', async () => {
  mockSend.mockResolvedValue({ success: false });
  expect(await sendAccountWelcome(account)).toBe(false);
  expect((await redeem(legacyToken(Date.now() - 1))).sendStatus).toHaveBeenCalledWith(404);
  expect(mockGetAccount).not.toHaveBeenCalled();
});

test('gives parents the parent onboarding instructions', () => {
  const mail = buildWelcomeMessage({ ...account, student: false, studentClassName: '' });
  expect(mail.text).toContain('liên kết tài khoản phụ huynh');
  expect(mail.text).not.toContain('Tải ảnh chân dung');
});

jest.mock('./passwordSync', () => ({
  passwordTime: async () => 1,
  waitForLogin: async () => {},
  settle: (db, ref) => db.runTransaction(tx => {
    tx.update(ref, { passwordResetLock: require('firebase-admin/firestore').FieldValue.delete() });
    return true;
  }),
}));
jest.mock('firebase-admin/firestore', () => ({
  FieldValue: { delete: () => new (class DeleteTransform {})() },
}), { virtual: true });
const mockLink = jest.fn();
const mockGetUser = jest.fn();
const mockUpdateUser = jest.fn();
const mockRevoke = jest.fn();
const mockVerify = jest.fn();
const mockSend = jest.fn();
jest.mock('firebase-admin/auth', () => ({
  getAuth: () => ({ generatePasswordResetLink: mockLink, getUser: mockGetUser, updateUser: mockUpdateUser, revokeRefreshTokens: mockRevoke }),
}));
jest.mock('nodemailer', () => ({ createTransport: () => ({ verify: mockVerify, sendMail: mockSend }) }));
jest.mock('./secrets', () => ({
  gmailUser: { value: () => 'sender@example.test' },
  gmailAppPassword: { value: () => 'test' },
}));
jest.mock('firebase-functions/v2/https', () => ({
  HttpsError: class extends Error {
    constructor(code, message) { super(message); this.code = code; }
  },
}));

const { resetManagedPassword } = require('./managedPasswordReset');

function fixture(personalEmail = 'personal@example.test') {
  const account = { displayName: 'Học viên Mẫu', personalEmail };
  const update = fields => {
    for (const [key, value] of Object.entries(fields)) {
      if (value?.constructor.name === 'DeleteTransform') delete account[key];
      else account[key] = value;
    }
  };
  const ref = { id: 'student', update: async fields => update(fields) };
  const db = { runTransaction: handler => handler({
    get: async () => ({ data: () => ({ ...account }) }), update: (_, fields) => update(fields),
  }) };
  return { account, input: { db, ref, authorize: () => {} } };
}

beforeEach(() => {
  jest.resetAllMocks();
  mockGetUser.mockResolvedValue({ email: 'login@example.test' });
  mockLink.mockResolvedValue('https://example.invalid/reset?mode=resetPassword&oobCode=mock');
  mockRevoke.mockResolvedValue();
  mockSend.mockResolvedValue({ accepted: ['personal@example.test'] });
});

test('sends a reset link without changing the password', async () => {
  const { account, input } = fixture();
  await expect(resetManagedPassword({ ...input, emailRequired: true })).resolves.toEqual({ success: true, emailSent: true });
  expect(mockLink).toHaveBeenCalledWith('login@example.test');
  const sent = mockSend.mock.calls[0][0];
  expect(sent.to).toBe('personal@example.test');
  for (const body of [sent.html, sent.text]) {
    expect(body).toContain('https://codersden.tech/dat-mat-khau#oobCode=mock');
    expect(body).not.toContain('Mật khẩu tạm');
  }
  expect(mockUpdateUser).not.toHaveBeenCalled();
  expect(mockRevoke).not.toHaveBeenCalled();
  expect(account.passwordResetLock).toBeUndefined();
  await expect(resetManagedPassword({ ...input, emailRequired: true })).rejects.toHaveProperty('code', 'resource-exhausted');
});

test('leaves the password alone when the recipient is missing or the mail server is unavailable', async () => {
  const { input } = fixture('');
  await expect(resetManagedPassword({ ...input, emailRequired: true })).rejects.toHaveProperty('code', 'failed-precondition');
  const available = fixture();
  mockVerify.mockRejectedValueOnce(new Error('offline'));
  await expect(resetManagedPassword({ ...available.input, emailRequired: true })).rejects.toHaveProperty('code', 'unavailable');
  expect(available.account.passwordResetLock).toBeUndefined();
  expect(mockUpdateUser).not.toHaveBeenCalled();
});

test('allows a retry when delivery was rejected and provides admin fallback', async () => {
  const { input, account } = fixture();
  mockSend.mockResolvedValue({ accepted: [] });
  await expect(resetManagedPassword({ ...input, emailRequired: true })).rejects.toHaveProperty('code', 'unavailable');
  expect(account.passwordResetRequestedAt).toBeUndefined();
  await expect(resetManagedPassword(input)).rejects.toHaveProperty('code', 'unavailable');
  expect(mockUpdateUser).not.toHaveBeenCalled();
  const result = await resetManagedPassword(fixture('').input);
  expect(result).toEqual({
    success: true, emailSent: false, temporaryPassword: mockUpdateUser.mock.lastCall[1].password,
  });
  expect(mockUpdateUser).toHaveBeenCalledTimes(1);
});

test('stops a pending reset when the saved recipient changes before issuance', async () => {
  const { input, account } = fixture();
  mockVerify.mockImplementationOnce(async () => { account.personalEmail = 'new@example.test'; });
  await expect(resetManagedPassword({ ...input, emailRequired: true })).rejects.toHaveProperty('code', 'aborted');
  expect(mockUpdateUser).not.toHaveBeenCalled();
  expect(mockSend).not.toHaveBeenCalled();
  expect(account.passwordResetLock).toBeUndefined();
});

test('rechecks access before sending and keeps the change requirement after issuance', async () => {
  const { input, account } = fixture();
  account.personalEmail = '';
  mockRevoke.mockImplementationOnce(async () => { account.accessSuspended = true; });
  await expect(resetManagedPassword(input)).rejects.toHaveProperty('code', 'aborted');
  expect(mockSend).not.toHaveBeenCalled();
  expect(account.forcePasswordChange).toBe(true);
  expect(account.passwordResetLock).toBeUndefined();
});

test('revalidates delegated permissions before issuing a temporary password', async () => {
  const { input } = fixture();
  const authorize = jest.fn().mockResolvedValueOnce().mockRejectedValueOnce(new Error('permission changed'));
  await expect(resetManagedPassword({ ...input, authorize })).rejects.toThrow('permission changed');
  expect(mockUpdateUser).not.toHaveBeenCalled();
  expect(mockSend).not.toHaveBeenCalled();
});

const { recoveryAddress } = require('./passwordState');
const login = { email: 'login@example.test' };
test.each([
  [{ accessSuspended: true }, login],
  [{ accessChangeLease: { until: Date.now() + 120000 } }, login],
  [{ passwordResetLock: { until: Date.now() + 120000 } }, login],
  [{ personalEmail: 'a@example.test,b@example.test' }, login],
  [{}, { ...login, disabled: true }],
  [{}, { email: 'changed@example.test' }],
])('skips recovery delivery for unavailable accounts or invalid recipients %#', (profile, user) => {
  expect(recoveryAddress({ personalEmail: 'a@example.test', ...profile }, user, login.email)).toBe('');
});

test('recovery accepts one saved address after an expired lock', () => {
  expect(recoveryAddress({ personalEmail: ' a@example.test ', passwordResetLock: { until: 1 } }, login, login.email)).toBe('a@example.test');
});

test('withholds credentials if Firebase Auth disables the account during reset', async () => {
  const { input, account } = fixture();
  mockGetUser.mockResolvedValueOnce(login).mockResolvedValueOnce({ ...login, disabled: true });
  await expect(resetManagedPassword(input)).rejects.toHaveProperty('code', 'aborted');
  expect(mockSend).not.toHaveBeenCalled();
  expect(account.forcePasswordChange).toBeUndefined();
});

test('manual reset retains a recovery marker if the Auth response is lost', async () => {
  const { input, account } = fixture('');
  mockUpdateUser.mockRejectedValueOnce(new Error('lost response'));
  await expect(resetManagedPassword(input)).rejects.toThrow('lost response');
  expect(account.forcePasswordChange).toBe(true);
  expect(account.passwordResetLock).toMatchObject({ temporary: true, previousForce: false, recoverAt: expect.any(Number) });
});

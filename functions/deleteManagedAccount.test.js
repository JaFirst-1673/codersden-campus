const mockRequireAccount = jest.fn();
const mockDeleteUser = jest.fn();
jest.mock('./access', () => ({ requireAccount: (...args) => mockRequireAccount(...args) }));
jest.mock('firebase-admin/auth', () => ({ getAuth: () => ({ deleteUser: mockDeleteUser }) }));
const deleteManagedAccount = require('./deleteManagedAccount').deleteManagedAccount.run;
const request = { data: { uid: 'target' } };
const removeDocument = jest.fn();
const commit = jest.fn();

beforeEach(() => {
  jest.resetAllMocks();
  mockRequireAccount.mockResolvedValue({
    uid: 'operator',
    user: { status: 'active' },
    db: {
      doc: (path) => (path.startsWith('profileControl/') ? { delete: jest.fn() } : path),
      collection: () => ({
        where: () => ({ select: () => ({ limit: () => ({ get: async () => ({ size: 0 }) }) }) }),
      }),
      batch: () => ({ delete: removeDocument, set: jest.fn(), commit }),
    },
  });
});

test('deletes the login before clearing the account and review documents', async () => {
  mockDeleteUser.mockImplementation(async () => expect(removeDocument).not.toHaveBeenCalled());
  await expect(deleteManagedAccount(request)).resolves.toEqual({ success: true });
  expect(mockRequireAccount).toHaveBeenCalledWith(request, ['admin']);
  expect(mockDeleteUser).toHaveBeenCalledWith('target');
  expect(removeDocument.mock.calls).toEqual([
    ['users/target'],
    ['studentPersonalProfiles/target'],
    ['studentDevices/target'],
    ['studentAvatarReviews/target'],
  ]);
  expect(commit).toHaveBeenCalledTimes(1);
});

test('retains the profile when authentication deletion fails and can retry cleanup after a partial failure', async () => {
  mockDeleteUser.mockRejectedValueOnce(new Error('temporary failure'));
  await expect(deleteManagedAccount(request)).rejects.toMatchObject({ code: 'unavailable' });
  expect(commit).not.toHaveBeenCalled();
  commit.mockRejectedValueOnce(new Error('temporary failure'));
  await expect(deleteManagedAccount(request)).rejects.toMatchObject({ code: 'unavailable' });
  mockDeleteUser.mockRejectedValueOnce({ code: 'auth/user-not-found' });
  await expect(deleteManagedAccount(request)).resolves.toEqual({ success: true });
});

test('rejects self-deletion and invalid identifiers before touching Firebase Auth', async () => {
  await expect(deleteManagedAccount({ data: { uid: 'operator' } })).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(deleteManagedAccount({ data: { uid: 'a/b' } })).rejects.toMatchObject({ code: 'invalid-argument' });
  expect(mockDeleteUser).not.toHaveBeenCalled();
});

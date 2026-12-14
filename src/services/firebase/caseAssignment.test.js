import { runTransaction } from 'firebase/firestore';
import { assignSupportCase } from './caseAssignment';

jest.mock('../../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
    arrayUnion: log => [log],
    collection: (_db, name) => name,
    doc: (_db, name, id) => id ? `${name}/${id}` : `${_db}/new`,
    runTransaction: jest.fn(),
    serverTimestamp: () => 'server time',
}));

const request = {
    caseId: 'case1', recipientId: 'teacher2', actorId: 'teacher1', actorName: 'Lan',
    expectedOwner: 'teacher1',
};

function mockCase(caseData, recipient = { displayName: 'An', role: 'teacher' }) {
    const update = jest.fn();
    const set = jest.fn();
    const get = jest.fn()
        .mockResolvedValueOnce({ exists: () => true, data: () => caseData })
        .mockResolvedValueOnce({ data: () => recipient });
    runTransaction.mockImplementation((_db, perform) => perform({ get, update, set }));
    return { update, set };
}

test('transfers ownership, appends an audit entry and writes the notification together', async () => {
    const { update, set } = mockCase({ responsibleId: 'teacher1', responsibleName: 'Lan', status: 'in_progress' });
    await expect(assignSupportCase(request)).resolves.toBe('An');
    expect(update).toHaveBeenCalledWith('risk_cases/case1', expect.objectContaining({
        responsibleId: 'teacher2', responsibleName: 'An',
        progressLogs: [expect.objectContaining({ kind: 'transferred', note: expect.stringContaining('sang <b>An</b>') })],
    }));
    expect(update.mock.calls[0][1]).not.toHaveProperty('status');
    expect(set).toHaveBeenCalledWith('notifications/new', expect.objectContaining({
        receiverId: 'teacher2', caseDocId: 'case1', type: 'support_assignment',
    }));
});

test('rejects stale ownership or an ineligible recipient before any writes', async () => {
    let changes = mockCase({ responsibleId: 'someoneElse' });
    await expect(assignSupportCase(request)).rejects.toThrow('Người phụ trách vừa thay đổi');
    expect(changes.update).not.toHaveBeenCalled();
    expect(changes.set).not.toHaveBeenCalled();

    changes = mockCase({ responsibleId: 'teacher1' }, { roles: ['student'] });
    await expect(assignSupportCase(request)).rejects.toThrow('không còn quyền');
    expect(changes.update).not.toHaveBeenCalled();
    expect(changes.set).not.toHaveBeenCalled();
});

test('claiming a new request starts work without notifying the person who claimed it', async () => {
    const { update, set } = mockCase({ status: 'open' });
    await assignSupportCase({ ...request, expectedOwner: null, actorId: 'teacher2' });
    expect(update).toHaveBeenCalledWith('risk_cases/case1', expect.objectContaining({ status: 'in_progress' }));
    expect(set).not.toHaveBeenCalled();
});

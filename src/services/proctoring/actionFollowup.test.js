import { pendingReadActions } from './actionFollowup';
test('read alone remains pending; completion, obsolete, revoked and non-action messages are excluded', () => {
    const base = { studentId: 's', kind: 'reshare', readAt: 2, sentAt: 1 };
    expect(pendingReadActions([{ ...base, id: 'pending' }])).toHaveLength(1);
    for (const patch of [{ completedAt: 3 }, { obsoleteAt: 3 }, { revokedAt: 3 }, { readAt: null }, { kind: 'announce' }]) expect(pendingReadActions([{ ...base, ...patch }])).toHaveLength(0);
});
test('newer same-kind request supersedes old pending receipt, while different actions stay independent', () => {
    const older = { id: 'old', studentId: 's', kind: 'reshare', readAt: 2, sentAt: 1 };
    const newer = { ...older, id: 'new', sentAt: 3, readAt: null };
    expect(pendingReadActions([older, newer])).toEqual([]);
    const submit = { ...older, id: 'submit', kind: 'submit' };
    expect(pendingReadActions([older, newer, submit])).toEqual([submit]);
});

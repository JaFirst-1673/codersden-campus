import { actionableAssignment, assignmentStatus, examStatus, examWindowStatus } from './learnerWorkStatus';

const opensAt = '2026-11-24T10:00:00.000Z';
const opens = Date.parse(opensAt);
const work = { dueDate: opensAt };

test('keeps an assignment draft resumable after its deadline', () => {
    expect(assignmentStatus(work, { status: 'draft' }, opens + 1)).toBe('draft');
    expect(assignmentStatus(work, null, opens + 1)).toBe('overdue');
    expect(assignmentStatus(work, { status: 'submitted' }, opens + 1)).toBe('submitted');
});

test('offers the exam when it opens, including for Firestore timestamps', () => {
    expect(examStatus(work, null, false, opens - 1)).toBe('upcoming');
    expect(examStatus(work, null, false, opens)).toBe('ready');
    expect(examStatus({ dueDate: { toMillis: () => opens } }, null, false, opens)).toBe('ready');
    expect(examStatus({}, null, false, opens)).toBe('unscheduled');
});

test('changes both views at the exact opening and closing boundaries', () => {
    const closes = opens + 3600000;
    const scheduled = { ...work, opensAt: opens, closesAt: { toMillis: () => closes } };
    expect(examWindowStatus(scheduled, opens - 1)).toBe('upcoming');
    expect(examWindowStatus(scheduled, opens)).toBe('open');
    expect(examWindowStatus(scheduled, closes - 1)).toBe('open');
    expect(examWindowStatus(scheduled, closes)).toBe('closed');
    expect(examStatus(scheduled, null, false, closes)).toBe('closed');
    expect(examStatus(scheduled, { status: 'in_progress' }, false, closes)).toBe('inProgress');
    expect(examStatus(scheduled, { status: 'in_progress', submissionState: 'pending' }, false, closes)).toBe('pending');
    expect(examStatus(work, null, false, closes)).toBe('ready');
});

test('keeps approval ahead of resume and shows parents only published outcomes', () => {
    expect(examStatus(work, { status: 'in_progress' }, false, opens - 1)).toBe('inProgress');
    expect(examStatus(work, { status: 'in_progress', submissionState: 'pending' }, false, opens)).toBe('pending');
    expect(examStatus(work, { status: 'in_progress' }, true, opens)).toBe('unpublished');
    expect(examStatus(work, { status: 'graded', score: 0 }, true, opens)).toBe('awaitingPublication');
    expect(examStatus(work, { status: 'graded', isPublished: true, score: 0 }, true, opens)).toBe('graded');
    expect(examStatus(work, { status: 'graded', gradedAt: '2026-01-01T00:00:00Z' }, false, opens)).toBe('graded');
    expect(examStatus(work, { status: 'graded', isPublished: false, gradedAt: '2026-01-01T00:00:00Z' }, false, opens)).toBe('awaitingPublication');
});

test('closed assignments do not count as pending unless an individual extension is open', () => {
    const item = { opensAt: 1000, dueDate: 2000, closesAt: 3000 };
    expect(actionableAssignment(item, null, 2500)).toBe(true);
    expect(actionableAssignment(item, null, 3000)).toBe(false);
    expect(actionableAssignment(item, { status: 'draft' }, 3100)).toBe(false);
    const returned = { status: 'returned', resubmitBy: 4000 };
    expect(actionableAssignment(item, returned, 4000)).toBe(true);
    expect(actionableAssignment(item, returned, 4001)).toBe(false);
});

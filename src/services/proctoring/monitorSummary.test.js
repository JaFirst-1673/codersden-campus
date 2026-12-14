import { isSubmitted, monitorSummary } from './monitorSummary';
test('summary excludes completed/graded screens and old failed saves superseded by success', () => {
    const result = monitorSummary({ students: [{ studentId: 'a', status: 'in_progress' }, { studentId: 'b', status: 'graded' }], streams: { a: {} }, health: { a: { state: 'stalled' } }, desk: {
        saveChecks: [{ studentId: 'a', status: 'failed', requestedAt: 1 }, { studentId: 'a', status: 'saved', requestedAt: 2 }],
        requests: [{ status: 'resolved' }, { status: 'working' }], pins: [{ done: true }, { done: false }],
        presence: [{ confirmedAt: 12 }, { confirmedAt: null }],
    }, events: [{ saveStatus: 'saved' }, { saveStatus: 'saving' }, { saveStatus: 'failed' }] });
    expect(result.unfinished.map(s => s.studentId)).toEqual(['a']);
    expect(result.missingScreen.map(s => s.studentId)).toEqual(['a']);
    expect(result.saveIssues).toEqual([]);
    expect(result.requests).toHaveLength(1); expect(result.pins).toHaveLength(1);
    expect(result.evidence).toHaveLength(2); expect(result.presence).toHaveLength(1);
    expect(isSubmitted({ status: 'completed' })).toBe(true);
});

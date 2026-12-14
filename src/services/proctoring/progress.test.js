import { examProgress } from './progress';
test('counts only defined exam questions and preserves numeric zero answers', () => {
    expect(examProgress({ mcQuestions: [{}, {}], essayQuestions: [{}], durationMinutes: 10 }, {
        status: 'in_progress', startedAt: '2026-01-01T00:00:00Z', answers: { mcAnswers: [0, null, 'extra'], essayAnswers: ['   '] },
    }, Date.parse('2026-01-01T00:02:00Z'))).toEqual({ total: 3, answered: 1, remaining: 480 });
});
test('preflight has no running clock, completed has no time remaining', () => {
    expect(examProgress({ durationMinutes: 10 }, { status: 'preflight' }).remaining).toBeNull();
    expect(examProgress({ durationMinutes: 10 }, { status: 'completed', startedAt: '2026-01-01' }).remaining).toBeNull();
});
test('file exam counts one submission', () => {
    expect(examProgress({ examFormat: 'file_upload' }, { answers: { fileLinkAnswer: 'https://file' } }).answered).toBe(1);
});

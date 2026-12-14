import { scoreMC, adjustedGrades, remainingExamSeconds, allowedDeparture } from './examControls';
test('a 65-minute attempt started at 19:40 runs until 20:45', () => {
    const starts = Date.parse('2026-11-25T19:40:00+07:00');
    const admissionEnds = Date.parse('2026-11-25T20:00:00+07:00');
    expect(remainingExamSeconds(starts, 65, 0, admissionEnds)).toBe(45 * 60);
    expect(remainingExamSeconds(starts, 65, 0, starts + 65 * 60000)).toBe(0);
});
test('extension changes original deadline and survives reload calculations', () => {
    expect(remainingExamSeconds(1000, 1, 120, 91000)).toBe(90);
    expect(remainingExamSeconds(1000, 1, 0, 91000)).toBe(0);
});
test('permission is valid only within its exact time window', () => {
    const permission = { from: 100, until: 200 };
    expect(allowedDeparture(permission, 99)).toBe(false);
    expect(allowedDeparture(permission, 100)).toBe(true);
    expect(allowedDeparture(permission, 200)).toBe(false);
});
test('excluded MC questions preserve answer indices and redistribute pool among active questions', () => {
    const exam = { examFormat: 'mc', totalPoints: 10, mcQuestions: [{ correctAnswer: 'A' }, { correctAnswer: 'B' }], questionNotices: { MC_0: { excluded: true } } };
    expect(scoreMC(exam, ['wrong', 'B'])).toBe(10);
    expect(scoreMC({ ...exam, questionNotices: { MC_0: { excluded: true }, MC_1: { excluded: true } } }, ['A', 'B'])).toBe(0);
});
test('HKICO excluded questions neither reward nor penalize and wrong-point zero is respected', () => {
    const exam = { examFormat: 'hkico', hkico_correctPoint: 5, hkico_wrongPoint: 0, hkico_basePoint: 2, mcQuestions: [{ correctAnswer: 'A' }, { correctAnswer: 'B' }], questionNotices: { MC_0: { excluded: true } } };
    expect(scoreMC(exam, ['A', 'wrong'])).toBe(2);
});
test('excluded manual grades become zero while keeping feedback and the original input intact', () => {
    const grades = [{ score: 4, feedback: 'Ghi chú' }, { score: 3 }];
    expect(adjustedGrades({ questionNotices: { Essay_0: { excluded: true } } }, 'Essay', grades)).toEqual([{ score: 0, feedback: 'Ghi chú', excluded: true }, { score: 3, excluded: false }]);
    expect(grades[0].score).toBe(4);
});

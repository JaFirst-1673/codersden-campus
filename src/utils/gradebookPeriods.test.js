import { gradebookPeriods, lessonDay } from './gradebookPeriods';
const cls = { key: 'a', startHocPhan: 6, studentIds: ['s', 'zero', 'draft', 'other', 'missing'] };
const subject = { hocPhan: Array.from({ length: 7 }, (_, i) => ({ tenHocPhan: 'HP ' + (i + 1) })) };
const lesson = { classId: 'a', hocPhan: 6, buoi: 1, status: 'completed', date: '2026-05-02' };
const pub = (gpa10) => ({ isPublished: true, finalSummary: { gpa10 } });
test('module directory averages published grades only including zero', () => {
  const rows = gradebookPeriods(cls, subject, [
    lesson,
    {
      ...lesson,
      buoi: 12,
      date: '2026-09-01',
      periodicStudentReports: {
        s: pub('8.70'),
        zero: pub(0),
        draft: { ...pub(10), isPublished: false },
        other: { isPublished: true },
        outsider: pub(9),
      },
    },
    { ...lesson, classId: 'b', buoi: 2 },
    { ...lesson, buoi: 3, status: 'canceled' },
  ]);
  expect(rows.map((r) => r.n)).toEqual([6, 7]);
  expect(rows[0]).toMatchObject({ done: 2, average: '4.35', size: 5, count: 2 });
  expect(lessonDay(rows[0].last)).toBe('01/09/2026');
  expect(rows[1]).toMatchObject({ average: null, status: 'Chưa có lịch' });
});
test('retains recorded history and marks planned dates without guessing the end', () => {
  const rows = gradebookPeriods(cls, null, [
    { ...lesson, hocPhan: 5 },
    lesson,
    { ...lesson, hocPhan: 7, status: 'scheduled', date: null, scheduledDate: '2026-08-31T18:30:00Z' },
  ]);
  expect(rows.map((r) => r.n)).toEqual([5, 6, 7]);
  expect(lessonDay(rows[1].last)).toBe('—');
  expect(lessonDay(rows[2].first)).toBe('01/09/2026');
  expect(rows[2].status).toBe('Đã lên lịch');
});

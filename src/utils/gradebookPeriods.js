import { workModule } from './gradebookScores';
import { savedGrade } from './reportGrades';
import { isStudentExempt, studentPauseDate } from './studentPause';
import { isStudentActiveInClass } from './studentStatus';

export function gradebookPeriods(cls, subject, lessons) {
  const periods = new Map();
  const start = Number(cls.startHocPhan) || 1;
  const syllabus = subject?.hocPhan || [];
  syllabus.forEach((hp, i) => {
    if (i + 1 >= start) periods.set(i + 1, []);
  });
  for (const lesson of lessons) {
    if (lesson.classId !== cls.key || ['canceled', 'cancelled'].includes(lesson.status)) continue;
    const n = workModule(lesson, cls);
    if (!Number.isInteger(n) || n < 1) continue;
    if (!periods.has(n)) periods.set(n, []);
    periods.get(n).push(lesson);
  }
  return [...periods]
    .sort(([a], [b]) => a - b)
    .map(([n, items]) => {
      const hp = syllabus[n - 1];
      const total = hp?.buoiHoc?.length || 12;
      const completed = items.filter((l) => l.status === 'completed');
      const done = new Set(completed.map((l) => Number(l.buoi)).filter((x) => x > 0 && x <= total)).size;
      const first = completed.find((l) => Number(l.buoi) === 1) || items.find((l) => Number(l.buoi) === 1);
      const last = completed.find((l) => Number(l.buoi) === total) || items.find((l) => Number(l.buoi) === total);
      const final = completed.find((l) => Number(l.buoi) === 12);
      const roster = (cls.studentIds || []).filter(
        (id) =>
          (cls.studentStatuses?.[id]?.leave || isStudentActiveInClass(cls, id)) &&
          (!final || !isStudentExempt(cls, id, final)),
      );
      const scores = roster
        .map((id) => savedGrade(final?.periodicStudentReports?.[id]))
        .filter(Boolean)
        .map((r) => Number(r.gpa10));
      return {
        n,
        name: hp?.tenHocPhan || '',
        first,
        last,
        done,
        total,
        count: scores.length,
        size: roster.length,
        average: scores.length ? (scores.reduce((sum, s) => sum + s, 0) / scores.length).toFixed(2) : null,
        status: done === total ? 'Hoàn thành' : done ? 'Đang học' : items.length ? 'Đã lên lịch' : 'Chưa có lịch',
      };
    });
}

export function lessonDay(lesson) {
  const date = studentPauseDate(lesson?.date || lesson?.scheduledDate);
  return date ? date.split('-').reverse().join('/') : '—';
}

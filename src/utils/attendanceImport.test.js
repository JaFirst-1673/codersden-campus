import { applyAttendanceChanges, attendanceCoverage, attendanceStatus, needsAttendanceReminder, previewAttendanceImport } from './attendanceImport';

const students = [{ key: 'a', email: 'a@example.test', displayName: 'An' }, { key: 'b', email: 'b@example.test', displayName: 'Bình' }];
const lesson = { date: '2026-11-30', studentAttendance: { a: 'with_permission' }, studentScores: { a: 9 } };

test('keeps an unrecorded learner unmarked and round-trips authorized absence', () => {
    expect(attendanceStatus(lesson.studentAttendance.b)).toBe('unmarked');
    expect(attendanceCoverage({ studentIds: ['a', 'b'] }, lesson)).toMatchObject({ with_permission: 1, unmarked: 1 });
    expect(previewAttendanceImport([{ Email: 'A@example.test', 'Điểm danh': 'Nghỉ có phép', 'Điểm số': 9 },
        { Email: 'b@example.test', 'Điểm danh': 'Chưa điểm danh' }], students, lesson)).toEqual({ changes: [], errors: [] });
});

test('stops dashboard reminders after four marks or a complete small roster', () => {
    const classroom = { studentIds: ['a', 'b', 'c', 'd', 'e'] };
    const threeMarks = { a: 'present', b: 'absent', c: 'late', otherClass: 'present' };
    expect(needsAttendanceReminder(classroom, { ...lesson, studentAttendance: threeMarks })).toBe(true);
    expect(needsAttendanceReminder(classroom, { ...lesson, studentAttendance: { ...threeMarks, d: 'with_permission' } })).toBe(false);
    expect(needsAttendanceReminder({ studentIds: ['a', 'b'] }, { ...lesson, studentAttendance: threeMarks })).toBe(false);
});

test('excludes practice-only classes from attendance coverage and reminders', () => {
    const classroom = { studentIds: ['a', 'b'], attendanceRequired: false };
    expect(attendanceCoverage(classroom, lesson)).toMatchObject({ total: 0, with_permission: 0, unmarked: 0 });
    expect(needsAttendanceReminder(classroom, lesson)).toBe(false);
});

test('previews changes and rejects a conflicting write without touching other learners', () => {
    const preview = previewAttendanceImport([{ Email: 'a@example.test', 'Điểm danh': 'Chưa điểm danh' },
        { Email: 'b@example.test', 'Điểm danh': 'Có mặt', 'Điểm số': '8,5' }], students, lesson);
    expect(applyAttendanceChanges({ ...lesson, studentScores: { a: 9, c: 6 } }, preview.changes)).toEqual({
        studentAttendance: { b: 'present' }, studentScores: { a: 9, b: 8.5, c: 6 },
    });
    expect(() => applyAttendanceChanges({ ...lesson, studentAttendance: { a: 'late' } }, preview.changes)).toThrow('đã thay đổi');
});

test('does not apply duplicates, invalid grades or out-of-class emails', () => {
    const preview = previewAttendanceImport([{ Email: 'a@example.test', 'Điểm danh': 'Vắng' },
        { Email: 'a@example.test', 'Điểm danh': 'Có mặt' }, { Email: 'b@example.test', 'Điểm số': '10.1' },
        { Email: 'x@example.test', 'Điểm danh': 'Có mặt' }], students, lesson);
    expect(preview.changes).toEqual([]);
    expect(preview.errors.map(error => error.row)).toEqual([2, 3, 4, 5]);
});

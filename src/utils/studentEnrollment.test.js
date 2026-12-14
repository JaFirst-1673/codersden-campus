import { attendanceCoverage } from './attendanceImport';
import { isStudentEligible } from './studentPause';
import { filterActiveStudentIds } from './studentStatus';

const classroom = {
    studentIds: ['existing', 'new'],
    studentEnrollmentDates: { new: '2026-12-10' },
};

test('counts attendance from the locally inclusive enrollment date', () => {
    expect(attendanceCoverage(classroom, { date: '2026-12-09' })).toMatchObject({ total: 1, unmarked: 1 });
    expect(attendanceCoverage(classroom, { date: '2026-12-10' })).toMatchObject({ total: 2, unmarked: 2 });
    expect(isStudentEligible(classroom, 'new', { scheduledDate: '2026-12-09T17:00:00Z' })).toBe(true);
});

test.each(['assignment', 'exam'])('excludes older class %s work but allows direct recipients', type => {
    const work = { opensAt: '2026-12-09T16:59:00Z', dueDate: '2026-12-15' };
    expect(filterActiveStudentIds(classroom, classroom.studentIds, true, work, type)).toEqual(['existing']);
    expect(isStudentEligible(classroom, 'new', { ...work, recipientId: 'new' }, type)).toBe(true);
    expect(isStudentEligible(classroom, 'new', { ...work, recipientIds: ['new', 'other'] }, type)).toBe(true);
    expect(isStudentEligible(classroom, 'new', { ...work, opensAt: '2026-12-10' }, type)).toBe(true);
});

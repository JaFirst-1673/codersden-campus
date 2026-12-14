import { attendanceSummary, orderedExams, scoreOnTen, workModule } from './gradebookScores';

test('normalizes mixed maximum points, keeps zero and handles older work without a maximum', () => {
    expect([scoreOnTen(8, 10), scoreOnTen(80, 100), scoreOnTen(8), scoreOnTen(0, 100)]).toEqual([8, 8, 8, 0]);
    expect([scoreOnTen(undefined, 10), scoreOnTen(4, 0), scoreOnTen(NaN, 10)]).toEqual([null, null, null]);
    expect(workModule({}, { startHocPhan: 10 })).toBe(10);
    expect(workModule({ hocPhan: '11' }, { startHocPhan: 10 })).toBe(11);
});

test('attendance averages only numeric marks, including zero, without a second absence penalty', () => {
    expect(attendanceSummary([{score: 0}, {score: 9}, {score: null, attendance: 'absent'}]).score).toBe(4.5);
    expect(attendanceSummary([{score: 11}]).score).toBe(10);
    expect(attendanceSummary([]).score).toBeNull();
});

test('ungraded attendance uses absences and stays within 0 to 10', () => {
    const check = (...marks) => attendanceSummary(marks.map(attendance => ({ attendance }))).score;
    expect(check('present', 'late')).toBe(10);
    expect(check('absent', 'with_permission', 'present', 'late')).toBe(8.5);
    expect(check('excused')).toBe(9.5);
    expect(check(...Array(12).fill('absent'))).toBe(0);
});

test('mixed old and new exam schedules use opening time, independent of query order', () => {
    const exams = [{opensAt: {toMillis: () => 20}}, {dueDate: 10}, {createdAt: 30}];
    expect(orderedExams(exams)).toEqual([exams[1], exams[0], exams[2]]);
});

test('missing work is zero only after closing, never when pending grading or publication', () => {
    const {workScore} = require('./gradebookScores');
    const work = {dueDate:10, closesAt:15};
    expect(workScore(work, null, 'assignment', 12)).toBeNull();
    expect(workScore(work, null, 'assignment', 16)).toBe(0);
    expect(workScore(work, {status:'submitted'}, 'assignment', 16)).toBeNull();
    expect(workScore(work, null, 'exam', 16)).toBe(0);
    expect(workScore(work, {status:'graded',isPublished:false,score:8}, 'exam', 16)).toBeNull();
});

test('summary charts preserve real zero, omit missing categories and round like the gradebook', () => {
    const {gradeAverage, gradeRadar} = require('./gradebookScores');
    expect(gradeAverage([null, undefined])).toBeNull();
    expect(gradeAverage([0, null, 7.95, 7])).toBe(4.98);
    expect(gradeAverage([7,7.95])).toBe(7.48);
    expect(gradeRadar(8,null,0,7.4)).toEqual([
        {subject:'Chuyên cần',score:8}, {subject:'Bài thi',score:0}, {subject:'Đồ án',score:7.4},
    ]);
});

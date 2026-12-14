import { calculateSummary, gradeSnapshot, savedGrade, moduleGrade } from './reportGrades';

const grades = [
  { type: 'BTVN', score: 8 },
  { type: 'Bài thi', score: 6 },
  { type: 'Bài thi', score: 10 },
];
test('final uses 5/15/40/40 with all exams and no excess weight', () => {
  const result = calculateSummary(12, [8, 10], grades, 9);
  expect(result.gpa10).toBe(8.45);
  expect(result.weights).toEqual({ daily: 5, asm: 15, examTotal: 40, cap: 40 });
  expect(
    calculateSummary(
      12,
      [10],
      grades.map((g) => ({ ...g, score: 10 })),
      10,
    ).gpa10,
  ).toBe(10);
  expect(calculateSummary(12, [10], grades.slice(1), 10).gpa10).toBe(9.2);
  expect(calculateSummary(12, [10], [...grades, { type: 'Bài thi', score: 2 }], 10).avgExam).toBe(6);
});
test.each([4, 9, 12])('stage %i totals 100%', (buoi) => {
  for (const list of [[], grades])
    expect(Object.values(calculateSummary(buoi, [10], list, 10).weights).reduce((a, b) => a + b, 0)).toBe(100);
});
test('published snapshot freezes zero, filters unpublished results, scales scores and excludes teammates', () => {
  const lesson = { status: 'completed', buoi: 12, hocPhan: 7, studentScores: { me: 8, other: 10 } };
  const work = { hocPhan: 7, id: '1', totalPoints: 20 };
  const sources = {
    assignments: [work],
    exams: [work],
    submissions: [{ assignmentId: '1', status: 'graded', studentId: 'me', grade: 16 }],
    results: [{ examId: '1', studentId: 'me', score: 18, status: 'graded', isPublished: false }],
    capstone: {
      project: {},
      submissions: [
        {
          memberIds: ['me', 'other'],
          isPublished: true,
          teacherScoreTotal: 10,
          memberAllocations: [
            { studentId: 'me', score: 0 },
            { studentId: 'other', score: 9 },
          ],
        },
      ],
    },
  };
  const snapshot = gradeSnapshot(lesson, 'me', [lesson], sources);
  lesson.studentScores.me = 10;
  expect(snapshot.finalSummary).toMatchObject({ gpa10: null, gpa4: null, capstone: 0, daily: 8, avgExam: null, avgAsm: 8 });
  expect(JSON.stringify(snapshot)).not.toContain('other');
  expect(savedGrade({ ...snapshot, isPublished: false })).toBeNull();
  expect(savedGrade({ ...snapshot, isPublished: true })).toBeNull();
  expect(savedGrade({ isPublished: true, finalSummary: { gpa10: 0 } }).gpa10).toBe(0);
});

test('milestones keep missed test 1 in place and deduct absences only in this module through the milestone', () => {
  const lesson = { status: 'completed', buoi: 9, hocPhan: 8, studentAttendance: { me: 'absent' } };
  const history = [lesson, {...lesson, buoi: 10}, {...lesson, hocPhan: 7},
    {...lesson, buoi: 3, studentAttendance: { me: 'with_permission' }}];
  const sources = {
    assignments: [], submissions: [],
    exams: [{id:'b', hocPhan:8, opensAt:20}, {id:'a', hocPhan:8, dueDate:10}, {id:'c', hocPhan:7, dueDate:1}],
    results: [{examId:'b', studentId:'me', score:8, isPublished:true, status:'graded'}],
  };
  const snapshot = gradeSnapshot(lesson, 'me', history, sources);
  expect(snapshot.gradeList.map(g => g.score)).toEqual([0, 8]);
  expect(snapshot.finalSummary).toMatchObject({ daily: 8.5, exam1: 0, exam2: 8 });
});

test('auto grade uses final report weights with unrounded means and respects a frozen zero', () => {
  expect(moduleGrade(null, 8.1, [8.67], [8.25,7.56], 10)).toBe(8.87);
  expect(moduleGrade(null, 0, [0], [0,0], 0)).toBe(0);
  expect(moduleGrade({gpa10:0}, 10, [10], [10,10], 10)).toBe(0);
  expect(moduleGrade(null, 10, [10], [null,10], 10)).toBeNull();
  expect(moduleGrade(null, 10, [10], [], 10)).toBe(10);
  expect(moduleGrade(null, 10, [], [10,10], 10)).toBe(10);
  expect(moduleGrade(null, 10, [10], [10,10], null, true)).toBeNull();
});

test('moves unassigned work to projects first, retaining zeros for assigned work', () => {
  expect(moduleGrade(null,10,[],[8,8],6)).toBe(7);
  expect(moduleGrade(null,10,[0],[8,8],6)).toBe(6.1);
  expect(moduleGrade(null,10,[],[8],null)).toBe(8.1);
  expect(moduleGrade(null,10,[],[],6)).toBe(6.2);
  expect(moduleGrade(null,10,[null],[8],6)).toBeNull();
  expect(moduleGrade(null,10,[],[],null)).toBeNull();
});

test('reports skip before-enrollment sessions and work, and count missed due work as zero', () => {
  const lesson = {status:'completed', hocPhan:8, buoi:12, date:'2026-12-06', studentAttendance:{s:'present'}};
  const history = [lesson,{...lesson, buoi:1, date:'2026-09-20',studentAttendance:{s:'absent'}}];
  const sources = {
    classroom:{studentEnrollmentDates:{s:'2026-10-04'}},
    assignments:[{id:'a',hocPhan:8,dueDate:'2026-09-27'}],submissions:[],
    exams:[{id:'b',hocPhan:8,dueDate:'2026-10-11'}],results:[],
    capstone:{project:{},submissions:[{memberIds:['s'],teacherScoreTotal:8,isPublished:true}]},
  };
  const snap=gradeSnapshot(lesson,'s',history,sources);
  expect(snap.dailyRecords).toHaveLength(1);
  expect(snap.gradeList.map(g=>g.score)).toEqual([0]);
  expect(snap.finalSummary).toMatchObject({daily:10,weights:{asm:0,examTotal:40,cap:55},gpa10:4.9});
});

test('profile, AI and report use the same rounded personal mark as gradebook, including zero', () => {
  const lesson = {status:'completed',hocPhan:8,buoi:12,studentAttendance:{s:'present'}};
  const sub = {projectId:'p',memberIds:['s'],isPublished:true,teacherScoreTotal:9,
    memberAllocations:[{studentId:'s',score:4.999999999999999}]};
  const sources = {assignments:[],submissions:[],exams:[],results:[],
    capstone:{project:{key:'p',hocPhan:8,status:'completed',publishedAt:1},submissions:[sub]}};
  const read = () => gradeSnapshot(lesson,'s',[lesson],sources);
  expect(read().finalSummary).toMatchObject({capstone:5,gpa10:5.25});
  expect(read().capstoneData.submission.teacherScoreTotal).toBe(5);
  sub.memberAllocations[0].score=0;
  expect(read().finalSummary).toMatchObject({capstone:0,gpa10:0.5});
  sub.isPublished=false;
  expect(read().finalSummary).toMatchObject({capstone:null,gpa10:null,gpa4:null});
  sources.capstone.submissions=[];
  expect(read().finalSummary).toMatchObject({capstone:0,gpa10:0.5});
});

test('pending marks never create a final grade in a preview', () => {
  const result = calculateSummary(12,[10],[{type:'BTVN',score:null},{type:'Bài thi',score:0}],10);
  expect(result).toMatchObject({avgAsm:null,avgExam:0,gpa10:null,letter:null,gpa4:null});
  expect(calculateSummary(12,[10],[],null).gpa10).toBeNull();
  expect(calculateSummary(12,[],grades,10).gpa10).toBeNull();
});

test('missing attendance cannot grant ten points or lower an interim grade', () => {
  const lessons = Array.from({ length: 12 }, (_, i) => ({ buoi: i + 1, status: 'completed', hocPhan: 2 }));
  const sources = { assignments: [], exams: [{ id: 'exam', hocPhan: 2 }],
    results: [{ examId: 'exam', studentId: 's', isPublished: true, score: 8, status: 'graded' }] };
  const grade = i => gradeSnapshot(lessons[i], 's', lessons, sources).finalSummary;
  expect(grade(11)).toMatchObject({ daily: null, gpa10: null, gpa4: null });
  expect(grade(3).gpa10).toBeNull();
  lessons[0].studentAttendance = { s: 'present' };
  expect(grade(11).daily).toBeNull();
  lessons.forEach(l => { l.studentAttendance = { s: 'late' }; });
  expect(grade(11)).toMatchObject({ daily: 10, gpa10: 8.1 });
});

test('keeps a real zero distinct from a nonexistent second exam', () => {
    expect(calculateSummary(12, [10], [{ type:'Bài thi', score:0 }], null))
        .toMatchObject({ exam1: 0, exam2: null, gpa10: 0.5 });
});

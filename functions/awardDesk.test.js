const test = require('node:test');
const assert = require('node:assert/strict');
const { reasons } = require('./awardDesk');
const cls = { studentIds: ['s'] };
const report = { isPublished: true, finalSummary: { gpa10: 8 } };
const lessons = Array.from({ length: 12 }, (_, i) => ({
  buoi: i + 1,
  status: 'completed',
  studentAttendance: { s: i < 10 ? 'present' : 'absent' },
  periodicStudentReports: { s: report },
}));
const work = Array.from({ length: 5 }, (_, i) => ({ key: 'a' + i, opensAt: 1, closesAt: 2 }));
const subs = work.slice(0, 4).map((w) => ({ assignmentId: w.key, studentId: 's', status: 'submitted' }));
const exams = work.slice(0, 2);
const results = exams.map((e) => ({ examId: e.key, studentId: 's', status: 'graded' }));
const project = { projectId: 'p', isPublished: true, memberIds: ['s'], teacherScoreTotal: 8 };
const check = (kind = 'completion', entries = [project], tests = results) =>
  reasons('s', cls, 1, kind, { work: 80, attendance: 10, grade: 7 }, [
    lessons,
    [...work, { key: 'hidden' }, { key: 'other', recipientIds: ['other'], opensAt: 1, closesAt: 2 }],
    exams,
    subs,
    tests,
    [{ key: 'p' }],
    entries,
  ]);
test('exact thresholds and no penalty for unscheduled or individually assigned work', () => {
  assert.deepEqual(check(), []);
  assert.equal(check('excellent').length, 1);
  assert.equal(check('completion', []).length, 1);
  assert.equal(check('completion', [project], results.slice(1)).length, 1);
});
test('celebration uses the published summary and the same attendance and work as eligibility', () => {
  const stats = {};
  const why = reasons('s', cls, 1, 'completion', { work: 80, attendance: 10, grade: 7 },
    [lessons, work, exams, subs, results, [{ key: 'p' }], [project]], stats);
  assert.deepEqual(why, []);
  assert.deepEqual(stats, { score: 8, attendance: 10, work: 80 });
});
test('roster includes actual values, including zeros and missing publication',()=>{
 const details=[];
 const why=reasons('s', cls,1,'excellent',{work:80,attendance:10,grade:7},[lessons,work,exams,subs,results.slice(1),[{key:'p'}],[{...project,teacherScoreTotal:0}]],{},details);
 assert.deepEqual(details.map(c=>c.value),['8/10','10/12 buổi','4/5 · 80%','1/2','0']);
 assert.equal(why.length,2);
 assert.deepEqual(details.map(c=>c.ok),[false,true,true,false,true]);
});

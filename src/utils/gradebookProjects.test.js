import { projectGrades } from './gradebookProjects';

const project = { key: 'p', hocPhan: '7', status: 'completed', type: 'GROUP' };
const row = { projectId: 'p', isPublished: true, memberIds: ['a','b'], teacherScoreTotal: 8.2,
    memberAllocations: [{studentId:'b',score:7.4}, {studentId:'a',score:9}] };

test('matches allocations by member, not array position, within the selected projects only', () => {
    const marks = projectGrades([project], [row, {...row, projectId:'other', memberIds:['c']}]).get(7);
    expect(marks.size).toBe(2);
    expect(marks.get('a').score).toBe(9);
    expect(marks.get('b').score).toBe(7.4);
});

test('preserves explicit zero, uses teacher score when not allocated, never invents missing scores', () => {
    const sub = {...row, memberAllocations:[{studentId:'a', score:0}]};
    const marks = projectGrades([project], [sub]).get(7);
    expect(marks.get('a').score).toBe(0);
    expect(marks.get('b').score).toBe(8.2);
    expect(projectGrades([project], [{...sub, teacherScoreTotal:null}]).get(7).has('b')).toBe(false);
});

test('completed work uses official publication flags', () => {
    const hp6 = {...project, type:'INDIVIDUAL', hocPhan:6};
    const legacy = {...row, memberIds:['a'], teacherScoreTotal:8.75, memberAllocations:[], isPublished:undefined};
    expect(projectGrades([hp6], [legacy]).size).toBe(0);
    expect(projectGrades([hp6], [{...legacy,isPublished:true}]).get(6).get('a').score).toBe(8.75);
    expect(projectGrades([hp6], [{...legacy,isPublished:false}]).size).toBe(0);
    expect(projectGrades([{...hp6,status:'active'}], [legacy]).size).toBe(0);
});

test('publishing other teams early cannot turn a pending project into zero', () => {
    const {missingProjectScore} = require('./gradebookProjects');
    const p = {...project,publishedAt:1,groups:[{memberIds:['a']}]};
    expect(missingProjectScore({...p, deadline:new Date(Date.now()+60000).toISOString()}, [], 'a')).toBeNull();
    expect(missingProjectScore({...p,deadline:1}, [], 'a')).toBe(0);
    expect(missingProjectScore({...p,deadline:1}, [], 'b')).toBeNull();
    expect(missingProjectScore(p, [{...row,isPublished:false}], 'a')).toBeNull();
});

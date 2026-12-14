import { rubricGroups, rubricTotal, mark, reportProgress, attachBreakdown, partMark } from './reportPresentation';

test('zero is graded and comments stay attached to their category and criterion', () => {
    const project = {teacherRubric: Array.from({length:5},(_,i) => ({
        category: String(i), items:Array.from({length:i<2?7:6},()=>({maxPoints:1,criteria:'Item'}))
    }))};
    const scores = Object.fromEntries(project.teacherRubric.flatMap((g,i)=>g.items.map((_,j)=>[i+'_'+j,1])));
    const groups = rubricGroups(project, {rubricScores:{...scores,'1_0':0},rubricFeedback:{'1_0':'Bổ sung','0_1':'   '}});
    expect(rubricTotal(groups)).toEqual({score:31,max:32});
    expect(groups[1].items[0].feedback).toBe('Bổ sung');
    expect(groups[0].items[0].feedback).toBe('');
    expect(groups[0].items[1].feedback).toBe('');
    expect(partMark(groups[1].items[0])).toBe('0,0 / 1,0');
    expect(mark(null)).toBe('—');
    expect(rubricTotal([{score:0},{score:null}]).score).toBeNull();
});
test('no feedback from unrelated or changed marks is attached to published grades', () => {
    const row = {title:'A',type:'BTVN',score:8};
    const full = {...row,feedback:'OK',parts:[{score:8}]};
    for (const entries of [[{...full,score:9}],[{...full,type:'Bài thi'}],[full,full],[]]) {
        expect(attachBreakdown([row],entries)).toEqual([row]);
    }
    expect(attachBreakdown([row],[full])[0]).toMatchObject(full);
});
test('keeps absence types and avoids claiming zero-score work was submitted', () => {
    const { rows } = reportProgress([{attendance:'excused'},{attendance:'absent'}],[{type:'BTVN',score:0}]);
    expect(rows).toContainEqual(['Vắng','1 không phép · 1 có phép']);
    expect(rows).toContainEqual(['Bài tập có điểm','1/1 bài']);
});

test('report scores hide floating point tails and preserve zero', () => {
    expect(mark(6.550000000000001)).toBe('6,55');
    expect(mark(8.200000000000001)).toBe('8,2');
    expect(mark(0)).toBe('0,0');
});

test('counts only recorded attendance, distinguishes missed roll calls and hides waived classes', () => {
    const records = [{ attendance:'present' }, { attendance:null }, { attendance:'excused' }];
    expect(reportProgress(records, []).rows).toEqual([
        ['Tham gia', '1/2 buổi'], ['Chưa điểm danh', '1 buổi'], ['Vắng', '0 không phép · 1 có phép'],
    ]);
    expect(reportProgress([{}], []).rows).toEqual([['Chưa điểm danh', '1 buổi']]);
    expect(reportProgress(records, [], null, false).rows).toEqual([]);
});

test('a placeholder for an unassigned exam is never reported as a zero result', () => {
    const first = { type: 'Bài thi', score: 8 };
    const legacy = { exam1: 8, exam2: 0 };
    expect(reportProgress([], [first], legacy).comparison).toBe('');
    const second = { type: 'Bài thi', score: 0 };
    expect(reportProgress([], [first, second], legacy).comparison).toContain('lần 2 đạt 0,0 điểm');
});

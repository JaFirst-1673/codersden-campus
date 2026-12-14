import { gradeSnapshot } from './reportGrades';
import { reviewEvidence, evidenceText } from './reviewEvidence';

const period = {hocPhan:8, buoi:12, date:'2026-11-01', status:'completed',studentAttendance:{me:'late'},
    studentEvaluations:{me:'<b>Biết sửa lỗi</b>',other:'private'}};
const sources = {
    assignments:[{id:'a',hocPhan:8,dueDate:1,title:'Bỏ nộp'},{id:'b',hocPhan:8,dueDate:2,title:'Đã nộp'}],
    submissions:[{assignmentId:'b',studentId:'me',status:'graded',grade:0,generalFeedback:'Thiếu test'}],
    exams:[{id:'e',hocPhan:8,title:'Thi'}],
    results:[{examId:'e',studentId:'me',status:'graded',score:8,isPublished:false,generalFeedback:'private'}],
    capstone:{project:{type:'GROUP',teacherRubric:[{category:'Giao diện',items:[{criteria:'Menu',maxPoints:2}]}]},
        submissions:[{memberIds:['me','other'],isPublished:true,teacherScoreTotal:8,memberAllocations:[{studentId:'me',score:7}],
            rubricScores:{'0_0':0},rubricFeedback:{'0_0':'Cần sửa'}}]},
};
test('teacher and AI see the same marked work, attendance and group criteria, with no unpublished scores',()=>{
    const snap = gradeSnapshot(period,'me',[period],{...sources,forReview:true});
    const data = reviewEvidence(snap,false);
    expect(data.status).toBe('Chưa đủ điểm');
    expect(data.sections[1].rows[0].state).toContain('Không nộp');
    expect(data.sections[1].rows[1].state).toContain('Đã chấm');
    expect(data.sections[2].rows[0].score).toBe('—');
    expect(data.sections[3].rows[0].score).toBe('7');
    const text = evidenceText(data);
    for(const v of ['Biết sửa lỗi','Đi trễ','Thiếu test','Điểm nhóm 8','Giao diện','Menu','0/2','Cần sửa']) expect(text).toContain(v);
    expect(text).not.toContain('private');
    expect(text).not.toContain('<b>');
    expect(text).not.toContain('other');
});
test('extra teacher fields never enter a published snapshot and frozen zero is retained',()=>{
    const snap=gradeSnapshot(period,'me',[period],sources);
    expect(snap.gradeList[1]).not.toHaveProperty('feedback');
    expect(snap.capstoneData.submission).not.toHaveProperty('groupScore');
    const data=reviewEvidence({finalSummary:{gpa10:0,weights:{}}},true);
    expect(data.status).toBe('Đã chốt');
    expect(data.metrics.at(-1).value).toBe('0');
});

import { attendanceSummary } from './gradebookScores';
import { getGradeLabel } from './reportGrades';
import { workTime } from './learnerWorkStatus';

const attendance = {present:'Có mặt', late:'Đi trễ', absent:'Vắng không phép',
    excused:'Vắng có phép', with_permission:'Vắng có phép'};
const clean = text => typeof text === 'string' ? text.replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim() : '';
const date = value => Number.isFinite(workTime(value))
    ? new Date(workTime(value)).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}) : '';
const mark = value => Number.isFinite(value) ? String(Math.round((value+1e-10)*100)/100) : '—';
const join = (...parts) => parts.filter(Boolean).join(' · ');

export function reviewEvidence({dailyRecords = [], gradeList = [], capstoneData, finalSummary: s}, frozen) {
    const weights = s.weights || {};
    const metrics = [
        ['Chuyên cần',s.daily,weights.daily],
        ['Bài tập',s.hasAsm === false ? null : s.avgAsm,weights.asm],
        ['TB bài thi',weights.examTotal === 0 ? null : s.avgExam,weights.examTotal],
        ['Đồ án',s.capstone,weights.cap],
        ['Cuối học phần',s.gpa10,null],
    ].map(([name,value,weight]) => ({name, value:mark(value), note:weight == null
        ? join(getGradeLabel(value),s.letter,s.gpa4 != null && mark(s.gpa4)+'/4') || 'Chưa đủ điểm'
        : weight ? weight+'%' : 'Không tính'}));
    const count = (...keys) => dailyRecords.filter(r => keys.includes(r.attendance)).length;
    const sessions = dailyRecords.map(r => ({
        title:join('Buổi '+r.buoi,date(r.date)), state:attendance[r.attendance] || 'Chưa điểm danh',
        score:mark(r.score), note:clean(r.evaluation),
    }));
    const work = type => gradeList.filter(g => g.type === type).map((g,i) => ({
        title:join(type === 'Bài thi' && 'Lần '+(i+1), clean(g.title)),
        state:join(date(g.dueDate),g.missed ? (type === 'Bài thi' ? 'Không dự thi' : 'Không nộp')
            : g.score == null ? (g.submitted ? 'Chờ điểm' : 'Chưa có điểm') : 'Đã chấm',g.late && 'Nộp trễ'),
        score:mark(g.score), note:clean(g.feedback),
    }));
    const project = [];
    if (capstoneData?.submission) {
        const {project: def, submission: sub} = capstoneData;
        project.push({title:join(clean(def?.title),clean(sub.projectName)) || 'Đồ án',
            state:join('Điểm cá nhân',sub.groupScore != null && 'Điểm nhóm '+mark(sub.groupScore)),
            score:mark(s.capstone),note:clean(sub.teacherFeedback)});
        for (const [ci,group] of (def?.teacherRubric || []).entries()) {
            for (const [ii,item] of (group.items || []).entries()) {
                const key = ci+'_'+ii;
                project.push({title:join(clean(group.category),clean(item.criteria)),state:'Tiêu chí đồ án',
                    score:mark(sub.rubricScores?.[key])+'/'+mark(item.maxPoints),note:clean(sub.rubricFeedback?.[key])});
            }
        }
    }
    const { present, recorded, missing } = attendanceSummary(dailyRecords);
    const sections = [
        {name:'Buổi học', rows:sessions, info:dailyRecords.length ? join(
            recorded && 'Tham gia '+present+'/'+recorded+' buổi',
            missing && missing+' buổi chưa điểm danh',
            count('late')+' trễ',count('with_permission','excused')+' vắng có phép',count('absent')+' vắng không phép') : ''},
        {name:'Bài tập',rows:work('BTVN')}, {name:'Bài thi',rows:work('Bài thi')},
        {name:'Đồ án',rows:project,info:!project.length && weights.cap > 0
            ? s.capstone === 0 && !frozen ? 'Không nộp đồ án' : 'Chưa có chi tiết đồ án đã công bố' : ''},
    ];
    return {status:frozen ? 'Đã chốt' : s.gpa10 == null ? 'Chưa đủ điểm' : 'Tạm tính',metrics,sections};
}

export function evidenceText(data) {
    const lines = [data.status+' · Thang điểm 10, trừ tiêu chí có thang riêng. Dấu — là thiếu dữ liệu.',
        ...data.metrics.map(m => join(m.name,m.value,m.note))];
    const rows = data.sections.flatMap(section => section.rows);
    const limit = Math.max(100,Math.floor(32000/Math.max(1, rows.length)));
    for (const section of data.sections) {
        lines.push(join(section.name,section.info));
        for (const row of section.rows) lines.push(join(row.title.slice(0,220),row.state,row.score,row.note.slice(0,limit)));
    }
    return lines.join('\n');
}

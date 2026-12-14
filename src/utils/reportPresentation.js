import { attendanceSummary } from './gradebookScores';

export function studentScoreComponents(summary) {
    const weights = summary?.weights || {};
    return [
        { name: 'Chuyên cần', weight: weights.daily, score: summary?.daily },
        { name: 'Bài tập', weight: weights.asm, score: summary?.avgAsm, group: 'practice' },
        { name: 'Bài thi', weight: weights.examTotal, score: summary?.avgExam, group: 'theory' },
        { name: weights.exam2 > 0 ? 'Thi lần 1' : 'Bài thi', weight: weights.exam1, score: summary?.exam1, group: 'theory' },
        { name: 'Thi lần 2', weight: weights.exam2, score: summary?.exam2, group: 'theory' },
        { name: 'Đồ án', weight: weights.cap, score: summary?.capstone, group: 'practice' },
    ].filter(({ weight }) => Number(weight) > 0 && Number(weight) <= 100);
}

const format = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
export const hasMark = value => value != null && String(value).trim() !== '' && Number.isFinite(Number(value));
export const mark = value => hasMark(value) ? format.format(Number(value)) : '—';
export const meterColor = name => ({ 'Chuyên cần': '#179d8a', 'Bài tập': '#2867e3', 'Đồ án': '#0088b8' }[name] || '#775bd1');

export function reportProgress(records, grades, summary, attendance = true) {
    const rows = [];
    if (attendance && records.length) {
        const { present, recorded, missing, absent: absences, excused } = attendanceSummary(records);
        if (recorded) rows.push(['Tham gia', `${present}/${recorded} buổi`]);
        if (missing) rows.push(['Chưa điểm danh', `${missing} buổi`]);
        if (absences || excused) rows.push(['Vắng', `${absences} không phép · ${excused} có phép`]);
    }
    for (const [type, label] of [['BTVN', 'Bài tập'], ['Bài thi', 'Bài thi']]) {
        const items = grades.filter(g => g.type === type);
        if (!items.length) continue;
        const submitted = items.every(g => typeof g.submitted === 'boolean');
        const count = items.filter(g => submitted ? g.submitted : hasMark(g.score)).length;
        rows.push([label + (submitted ? ' đã nộp' : ' có điểm'), `${count}/${items.length} bài`]);
    }
    const exams = grades.filter(g => g.type === 'Bài thi');
    const first = summary?.exam1 ?? exams[0]?.score;
    const second = summary?.exam2 ?? exams[1]?.score;
    // Older summaries can contain a zero placeholder for an exam that never took place.
    const comparison = exams.length >= 2 && hasMark(first) && hasMark(second)
        ? `Kiểm tra lần 1 đạt ${mark(first)} điểm, lần 2 đạt ${mark(second)} điểm.` : '';
    return { rows, comparison };
}

export function attachBreakdown(grades, entries) {
    return grades.map(grade => {
        if (!hasMark(grade.score)) return grade;
        const matches = entries.filter(entry => entry.type === grade.type && entry.title === grade.title &&
            hasMark(entry.score) && Math.abs(Number(entry.score) - Number(grade.score)) < 0.005);
        if (matches.length !== 1) return grade;
        const [match] = matches;
        return { ...grade, parts: match.parts, feedback: match.feedback || grade.feedback, total: match.total };
    });
}

export function rubricGroups(project, submission) {
    const scores = submission?.rubricScores || submission?.teacherRubricDetails || {};
    return (project?.teacherRubric || []).map((cat, i) => {
        const items = (cat.items || []).map((item,j) => {
            const key = i + '_' + j;
            return { label: item.criteria, max: item.maxPoints, score: scores[key], feedback: submission?.rubricFeedback?.[key]?.trim?.() || '' };
        });
        return { label: cat.category, items, ...rubricTotal(items) };
    });
}
export function rubricTotal(items) {
    const sum = field => items.length && items.every(it => hasMark(it[field]))
        ? Math.round(items.reduce((s,it) => s + Number(it[field]),0) * 10000) / 10000 : null;
    return {score: sum('score'), max: sum('max')};
}
export function partMark(item) {
    if (item.excluded) return 'Đã loại';
    return mark(item.score) + (hasMark(item.max) ? ' / ' + mark(item.max) : '');
}

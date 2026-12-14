import { examClosesAt, examOpensAt, isPublishedExamResult, workTime } from './learnerWorkStatus';

export function maxWorkScore(value) {
    const total = Number(value ?? 10);
    return Number.isFinite(total) && total > 0 ? total : null;
}

export function scoreOnTen(score, totalPoints) {
    const total = maxWorkScore(totalPoints);
    return Number.isFinite(score) && total ? score / total * 10 : null;
}

export function workModule(work, classroom) {
    return Number(work.hocPhan) || Number(classroom?.startHocPhan) || 1;
}

// Order the module's definitions before matching results so a missed test keeps its slot.
export function orderedExams(exams) {
    const time = exam => [examOpensAt(exam), workTime(exam.dueDate), workTime(exam.createdAt)]
        .find(Number.isFinite) ?? Infinity;
    return [...exams].sort((a, b) => time(a) - time(b)
        || String(a.key ?? a.id ?? '').localeCompare(String(b.key ?? b.id ?? '')));
}

export function attendanceSummary(records, required = true) {
    const scores = records.map(r => r.score).filter(Number.isFinite);
    const absent = records.filter(r => r.attendance === 'absent').length;
    const excused = records.filter(r => ['with_permission', 'excused'].includes(r.attendance)).length;
    const present = records.filter(r => ['present', 'late'].includes(r.attendance)).length;
    const recorded = present + absent + excused;
    const missing = records.length - recorded;
    const raw = scores.length
        ? scores.reduce((sum, score) => sum + score, 0) / scores.length
        : 10 - absent - excused * 0.5;
    return {
        // Numeric daily marks are authoritative. Only infer a score from a complete register.
        score: records.length && (scores.length || !required || !missing)
            ? Math.max(0, Math.min(10, raw)) : null,
        graded: scores.length, absent, excused, present, recorded, missing,
    };
}

export function assignedTo(work, sid) {
    return !work.isHidden && !['hidden','draft','cancelled','canceled'].includes(work.status)
        && (work.recipientIds?.length ? work.recipientIds.includes(sid) : !work.recipientId || work.recipientId === sid);
}

export function workScore(work, result, kind, now = Date.now(), allowMissing = true) {
    const exam = kind === 'exam';
    if (exam && isPublishedExamResult(result)) return result.score ?? result.totalScore ?? null;
    if (!exam && result?.status === 'graded') return result.grade ?? null;
    if (!allowMissing || work.scheduleDisabled || (result && result.status !== 'draft')) return null;
    const close = exam ? examClosesAt(work) : workTime(work.closesAt ?? work.dueDate);
    return (Number.isFinite(close) ? close : workTime(work.dueDate)) < now ? 0 : null;
}

export function gradeAverage(scores) {
    const values = scores.filter(Number.isFinite);
    if (!values.length) return null;
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    return Math.round((mean + 1e-10) * 100) / 100;
}

export function gradeRadar(attendance, homework, exams, project) {
    return [
        { subject: 'Chuyên cần', score: attendance },
        { subject: 'Bài tập', score: homework },
        { subject: 'Bài thi', score: exams },
        { subject: 'Đồ án', score: project },
    ].filter(item => Number.isFinite(item.score));
}

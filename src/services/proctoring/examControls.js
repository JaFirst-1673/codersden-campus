export const questionExcluded = (exam, type, index) => exam?.questionNotices?.[`${type}_${index}`]?.excluded === true;
export function scoreMC(exam, answers = []) {
    const questions = exam?.mcQuestions || [];
    const active = questions.map((q, i) => ({ q, i })).filter(({ i }) => !questionExcluded(exam, 'MC', i));
    if (exam?.examFormat === 'hkico') {
        const points = active.reduce((sum, { q, i }) => sum + (!answers[i] ? 0 : answers[i] === q.correctAnswer ? Number(exam.hkico_correctPoint || 0) : Number(exam.hkico_wrongPoint ?? -1)), Number(exam.hkico_basePoint || 0));
        return Math.max(0, points);
    }
    const combined = exam?.examFormat?.includes('_') && !['file_link','file_upload'].includes(exam.examFormat);
    const pool = Number(combined ? exam.points_mc || 0 : exam.totalPoints || 0);
    if (!active.length) return 0;
    return Number((active.filter(({ q, i }) => q.correctAnswer === answers[i]).length * pool / active.length).toFixed(2));
}
export function adjustedGrades(exam, type, grades = []) {
    return grades.map((grade, i) => questionExcluded(exam, type, i) ? { ...grade, score: 0, excluded: true } : { ...grade, excluded: false });
}
export function remainingExamSeconds(startedAt, durationMinutes, extraTimeSeconds = 0, now = Date.now()) {
    const deadline = Number(startedAt) + Number(durationMinutes) * 60000 + Number(extraTimeSeconds || 0) * 1000;
    return Math.max(0, Math.ceil((deadline - now) / 1000));
}
export function allowedDeparture(permission, now = Date.now()) {
    return !!permission && permission.from <= now && permission.until > now;
}

export function examProgress(exam, result, now = Date.now()) {
    const answers = result.answers || {};
    const hasValue = value => value !== null && value !== undefined && String(value).trim() !== '';
    let total = 0, answered = 0;
    if (['file_link', 'file_upload'].includes(exam.examFormat)) {
        total = 1; answered = hasValue(answers.fileLinkAnswer) ? 1 : 0;
    } else {
        for (const [questions, responses] of [['mcQuestions', 'mcAnswers'], ['essayQuestions', 'essayAnswers'], ['codeProblems', 'codeAnswers']]) {
            const list = exam[questions] || [];
            total += list.length;
            answered += list.filter((_, i) => hasValue(answers[responses]?.[i])).length;
        }
    }
    const start = Date.parse(result.startedAt);
    const duration = Number(exam.durationMinutes) * 60 + (Number(result.extraTimeSeconds) || 0);
    const remaining = result.status === 'completed' || !Number.isFinite(start) || !Number.isFinite(duration) ? null : Math.max(0, Math.ceil(duration - (now - start) / 1000));
    return { total, answered, remaining };
}
export function durationLabel(seconds) {
    if (seconds === null || seconds === undefined) return 'Chưa bắt đầu';
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

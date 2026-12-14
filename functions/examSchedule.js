function timeMillis(value) {
    if (typeof value?.toMillis === 'function') return value.toMillis();
    if (value instanceof Date) return value.getTime();
    return typeof value === 'number' ? value : Date.parse(value);
}

function hasWorkSchedule(work) {
    const opens = timeMillis(work?.opensAt);
    const closes = timeMillis(work?.closesAt);
    return work?.scheduleDisabled !== true && Number.isFinite(opens) && Number.isFinite(closes) && opens < closes;
}

const examOpensAt = exam => timeMillis(exam.opensAt ?? exam.dueDate);
const examClosesAt = exam => {
    if (exam.closesAt != null) return timeMillis(exam.closesAt);
    const duration = Number(exam.durationMinutes);
    return duration > 0 ? examOpensAt(exam) + duration * 60000 : NaN;
};
const submissionGrace = 15000;
function attemptDeadline(exam, result, control) {
    const seconds = Number(control?.extraTimeSeconds || 0);
    const duration = Number(exam.durationMinutes);
    const startedAt = timeMillis(result.startedAtMs ?? result.startedAt);
    return duration > 0 && Number.isFinite(seconds) ? startedAt + duration * 60000 + seconds * 1000 : NaN;
}

module.exports = { hasWorkSchedule, examOpensAt, examClosesAt, timeMillis, attemptDeadline, submissionGrace };

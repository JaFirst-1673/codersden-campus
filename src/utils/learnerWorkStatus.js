export function workTime(value) {
    if (value?.toMillis) return value.toMillis();
    if (value instanceof Date) return value.getTime();
    if (typeof value === 'number') return value;
    return typeof value === 'string' ? Date.parse(value) : NaN;
}

export function assignmentStatus(assignment, submission, now = Date.now()) {
    if (submission?.status === 'returned') return workTime(submission.resubmitBy) < now ? 'returnExpired' : 'returned';
    if (submission?.status === 'graded') return 'graded';
    if (['submitted', 'completed'].includes(submission?.status)) return 'submitted';
    if (submission?.status === 'draft') return 'draft';
    return workTime(assignment.dueDate) < now ? 'overdue' : 'ready';
}

export const examOpensAt = exam => workTime(exam.opensAt ?? exam.dueDate);
export const examClosesAt = exam => {
    if (exam.closesAt != null) return workTime(exam.closesAt);
    const duration = Number(exam.durationMinutes);
    return duration > 0 ? examOpensAt(exam) + duration * 60000 : NaN;
};

export function examWindowStatus(exam, now = Date.now()) {
    if (examClosesAt(exam) <= now) return 'closed';
    const opens = examOpensAt(exam);
    if (!Number.isFinite(opens)) return 'unscheduled';
    return opens > now ? 'upcoming' : 'open';
}

export function isPublishedExamResult(result) {
    return result?.status === 'graded' && (result.isPublished ?? Boolean(result.gradedAt)) === true;
}

export function examStatus(exam, result, parentView, now = Date.now()) {
    if (result?.status === 'graded') return isPublishedExamResult(result) ? 'graded' : 'awaitingPublication';
    const windowStatus = examWindowStatus(exam, now);
    if (parentView) return windowStatus === 'open' ? 'unpublished' : windowStatus;
    if (result?.status === 'completed') return 'submitted';
    if (result?.submissionState === 'pending') return 'pending';
    if (result?.status === 'in_progress') return 'inProgress';
    return windowStatus === 'open' ? 'ready' : windowStatus;
}

export function hasWorkSchedule(work) {
    const opens = workTime(work?.opensAt);
    const closes = workTime(work?.closesAt);
    return work?.scheduleDisabled !== true && Number.isFinite(opens) && Number.isFinite(closes) && opens < closes;
}

export function workScheduleStatus(work, now = Date.now()) {
    if (!hasWorkSchedule(work)) return 'unscheduled';
    if (now < workTime(work.opensAt)) return 'upcoming';
    return now < workTime(work.closesAt) ? 'open' : 'closed';
}

export function canListLearnerWork(work, result, now = Date.now(), showUpcoming = false) {
    return ['submitted', 'completed', 'graded', 'in_progress'].includes(result?.status)
        || (hasWorkSchedule(work) && (showUpcoming || workTime(work.opensAt) <= now));
}

export function canDoAssignment(work, result, now = Date.now()) {
    if (!hasWorkSchedule(work) || now < workTime(work.opensAt)) return false;
    return result?.status === 'returned' ? now <= workTime(result.resubmitBy) : now < workTime(work.closesAt);
}

export function actionableAssignment(work, result, now) {
    return ['ready', 'draft', 'returned', 'overdue'].includes(assignmentStatus(work, result, now))
        && canDoAssignment(work, result, now);
}

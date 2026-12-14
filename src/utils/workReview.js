import { isPublishedExamResult } from './learnerWorkStatus';

export function needsAssignmentGrading(submission) {
    return submission?.status === 'submitted';
}

export function examReviewStage(result) {
    if (result?.status === 'graded') return isPublishedExamResult(result) ? null : 'publish';
    if (['submitted', 'completed'].includes(result?.status)) return 'grade';
    if (result?.status === 'in_progress' && result.submissionState === 'pending') return 'approve';
    return null;
}

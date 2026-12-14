import { examReviewStage, needsAssignmentGrading } from './workReview';

test('places only actionable submissions into their exact review stage', () => {
    expect(needsAssignmentGrading({ status: 'draft' })).toBe(false);
    expect(needsAssignmentGrading({ status: 'submitted' })).toBe(true);
    expect(examReviewStage({ status: 'preflight' })).toBeNull();
    expect(examReviewStage({ status: 'in_progress' })).toBeNull();
    expect(examReviewStage({ status: 'in_progress', submissionState: 'pending' })).toBe('approve');
    expect(examReviewStage({ status: 'completed', score: 0 })).toBe('grade');
    expect(examReviewStage({ status: 'graded', isPublished: false })).toBe('publish');
    expect(examReviewStage({ status: 'graded', gradedAt: '2026-12-02' })).toBeNull();
});

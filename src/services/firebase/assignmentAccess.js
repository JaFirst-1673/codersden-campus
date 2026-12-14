import { getFunctions, httpsCallable } from 'firebase/functions';

export const LEARNER_ASSIGNMENTS = 'learnerAssignments';

export async function readAssignmentPaper(assignmentId, review) {
    const result = await httpsCallable(getFunctions(), 'readAssignmentPaper')({ assignmentId, review });
    return result.data;
}

export async function readAssignmentPracticeTests(assignmentId, practiceProblemIndex, review) {
    const result = await httpsCallable(getFunctions(), 'readAssignmentPaper')({ assignmentId, practiceProblemIndex, review });
    return result.data;
}

export async function returnAssignmentSubmission(data) {
    await httpsCallable(getFunctions(), 'returnAssignmentSubmission')(data);
}

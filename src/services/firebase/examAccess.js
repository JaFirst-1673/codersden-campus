import { getFunctions, httpsCallable } from 'firebase/functions';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../firebaseConfig';

export const LEARNER_EXAMS = 'learnerExams';

export async function listLearnerExamResults(parentView, gradebook = false) {
    const result = await httpsCallable(getFunctions(), parentView ? 'listParentExamResults' : 'listStudentExamResults')(parentView && gradebook ? {gradebook:true} : undefined);
    if (parentView && gradebook) {
        const {published, pending} = result.data;
        if (!Array.isArray(published) || !Array.isArray(pending)) throw new Error('Chưa tải đủ trạng thái bài thi');
        return [...published, ...pending.map(examId => ({examId, status:'pending'}))];
    }
    return result.data;
}

export function subscribeLearnerExamResults(studentId, parentView, onResults, onError, gradebook = false) {
    let active = true;
    let pending = false;
    let queued = false;
    async function refresh() {
        if (!active) return;
        if (pending) { queued = true; return; }
        pending = true;
        try {
            const results = await listLearnerExamResults(parentView, gradebook);
            if (active && !queued) onResults(results);
        } catch (error) {
            if (active && !queued) onError(error);
        } finally {
            pending = false;
            if (queued) {
                queued = false;
                refresh();
            }
        }
    }
    const stop = onSnapshot(doc(db, 'parentExamRevisions', studentId), refresh, refresh);
    window.addEventListener('focus', refresh);
    return () => {
        active = false;
        stop();
        window.removeEventListener('focus', refresh);
    };
}

export async function readExamPaper(examId, mode) {
    const result = await httpsCallable(getFunctions(), 'readExamPaper')({ examId, mode });
    return { ...result.data, key: examId };
}

export async function startExamAttempt(examId) {
    const result = await httpsCallable(getFunctions(), 'readExamPaper')({ examId, mode: 'start' });
    return result.data;
}

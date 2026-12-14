import { doc, runTransaction } from 'firebase/firestore';
export async function saveExamProgress(db, examId, studentId, answers, checkId) {
    const ref = doc(db, 'examResults', `${examId}_${studentId}`);
    await runTransaction(db, async tx => {
        const snapshot = await tx.get(ref);
        if (snapshot.data()?.status !== 'in_progress' || snapshot.data()?.submissionState === 'pending') throw new Error('Bài không còn đang làm. Không ghi đè bài đã nộp.');
        tx.set(ref, { answers, answersSavedAt: Date.now(), lastActiveAt: new Date().toISOString(), ...(checkId ? { saveCheckReceipts: { [checkId]: true } } : {}) }, { merge: true });
    });
}

export function examAnswerSnapshot(exam, raw) {
    return {
        mcAnswers: (exam.mcQuestions || []).map((_, i) => raw.mcAnswers?.[i] ?? null),
        essayAnswers: (exam.essayQuestions || []).map((_, i) => raw.essayAnswers?.[i] ?? null),
        codeAnswers: (exam.codeProblems || []).map((_, i) => raw.codeAnswers?.[i] ?? null),
        fileLinkAnswer: typeof raw.fileLinkAnswer === 'string' ? raw.fileLinkAnswer.trim() || null : null,
    };
}

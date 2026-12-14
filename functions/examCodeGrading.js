const { getFirestore } = require('firebase-admin/firestore');
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { createJudge, gradeCode, sameSubmission } = require('./codeAutoGrading');
const { resolveExamVariant } = require('./examVariants');

exports.autoGradeExamCode = onDocumentWritten({ document: 'examResults/{resultId}', timeoutSeconds: 540 }, async event => {
  const submitted = event.data?.after.data();
  if (!submitted?.examId || submitted.status !== 'completed' || event.data.before?.data()?.status === 'completed') return;
  const db = getFirestore();
  const ref = event.data.after.ref;
  const examRef = db.doc(`exams/${submitted.examId}`);
  const initialExam = await examRef.get();
  const root = initialExam.data();
  if (!root || root.classId !== submitted.classId) return;
  const exam = { ...resolveExamVariant(root, submitted), questionNotices: submitted.questionNoticesAtSubmission || {} };
  const code = await gradeCode(exam, submitted.answers, createJudge());
  if (!code) return;
  const gradeRef = db.doc(`examMonitoring/${submitted.examId}/automaticCodeGrades/${submitted.studentId}`);
  await db.runTransaction(async tx => {
    const [currentSnap, examSnap, existing] = await Promise.all([tx.get(ref), tx.get(examRef), tx.get(gradeRef)]);
    const current = currentSnap.data();
    const previous = existing.data();
    if (!sameSubmission(current, submitted) || (previous?.state === 'graded' && previous.completedAt === submitted.completedAt) ||
        !examSnap.updateTime?.isEqual(initialExam.updateTime)) return;
    tx.set(gradeRef, {
      state: code.state, completedAt: submitted.completedAt ?? null,
      ...(code.state === 'graded' ? { grades: code.grades, total: code.total } : {}),
    });
  });
});

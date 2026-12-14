const { getFirestore } = require('firebase-admin/firestore');
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { createJudge, gradeCode, sameSubmission } = require('./codeAutoGrading');
const { sandboxJudge } = require('./codeSandbox');

function autoGrade(assignment, answers) {
  const questions = assignment.mcQuestions || [];
  const format = assignment.assignmentFormat || '';
  if (!questions.length || (!format.includes('mc') && format !== 'hkico')) return null;
  const selected = answers?.mcAnswers || [];
  if (assignment.assignmentFormat === 'hkico') {
    return Math.max(0, questions.reduce((total, question, i) =>
      total + (selected[i] === question.correctAnswer ? (assignment.hkico_correctPoint || 0)
        : selected[i] ? (assignment.hkico_wrongPoint || 0) : 0), assignment.hkico_basePoint || 0));
  }
  const correct = questions.filter((question, i) => selected[i] && selected[i] === question.correctAnswer).length;
  const points = format === 'mc' ? assignment.totalPoints ?? 10 : assignment.points_mc ?? 0;
  return Number((correct * points / questions.length).toFixed(2));
}

exports.autoGradeAssignment = onDocumentWritten({
  document: 'submissions/{submissionId}', timeoutSeconds: 540, memory: '1GiB', cpu: 1, concurrency: 1,
}, async event => {
  const submitted = event.data?.after.data();
  if (!submitted?.assignmentId || submitted.status !== 'submitted' || event.data.before?.data()?.status === 'submitted') return;
  const db = getFirestore();
  const ref = event.data.after.ref;
  const workRef = db.doc(`assignments/${submitted.assignmentId}`);
  const initialWork = await workRef.get();
  const assignment = initialWork.data();
  if (!assignment || assignment.classId !== submitted.classId) return;
  const largeSuite = assignment.codeProblems?.some(problem => problem.testCases?.some(test => test.inputGzip));
  const code = await gradeCode(assignment, submitted.answers, (largeSuite ? null : createJudge()) || sandboxJudge);
  if (code) {
    await db.runTransaction(async tx => {
      const [currentSnap, workSnap] = await Promise.all([tx.get(ref), tx.get(workRef)]);
      const current = currentSnap.data();
      if (!sameSubmission(current, submitted) || current.codeAutoGrade?.state === 'graded' ||
          !workSnap.updateTime?.isEqual(initialWork.updateTime)) return;
      const update = { codeAutoGrade: { state: code.state } };
      if (code.state === 'graded') {
        update.itemizedGrades = { ...current.itemizedGrades, codeGrades: code.grades };
        const formats = (assignment.assignmentFormat || '').split('_');
        const mc = autoGrade(assignment, current.answers);
        if (mc !== null) update.itemizedGrades.mcScore = mc;
        if (formats.includes('code') && formats.every(value => value === 'code' || value === 'mc') && code.allCodeGraded) {
          const gradedAt = new Date().toISOString();
          update.codeAutoGrade.publishedAt = gradedAt;
          Object.assign(update, { status: 'graded', grade: Number((code.total + (mc ?? 0)).toFixed(2)), gradedAt });
        }
      }
      tx.update(ref, update);
    });
    return;
  }
  await db.runTransaction(async transaction => {
    const submission = (await transaction.get(ref)).data();
    if (!sameSubmission(submission, submitted)) return;
    const assignment = (await transaction.get(db.collection('assignments').doc(submission.assignmentId))).data();
    if (!['mc', 'hkico'].includes(assignment?.assignmentFormat)) return;
    const grade = autoGrade(assignment, submission.answers);
    if (grade === null) return;
    transaction.update(ref, { status: 'graded', grade, itemizedGrades: { mcScore: grade } });
  });
});

const { audienceOf, directStudentIds } = require('./workAudience');
const { getFirestore } = require('firebase-admin/firestore');
const { workNotificationContext } = require('./notificationContext');
const { isStudentEligible } = require('./studentPause');
const { onDocumentCreated, onDocumentUpdated, onDocumentWritten } = require('firebase-functions/v2/firestore');
const { isPublished } = require('./examPaper');

async function notifyLearner(event, receiverId, notification) {
  if (!receiverId) return;
  const ref = getFirestore().collection('notifications').doc(`learner_${event.id}_${receiverId}`);
  try {
    await ref.create({
      ...notification, receiverId, isRead: false, createdAt: new Date(event.time || Date.now()),
    });
  } catch (error) {
    // Firestore may deliver an event more than once. Preserve the student's read state.
    if (error.code !== 6) throw error;
  }
}

exports.notifyLearnerAssignmentCreated = onDocumentCreated('assignments/{assignmentId}', async event => {
  const assignment = event.data?.data();
  if (!assignment?.classId && !directStudentIds(assignment).length) return;
  const classroom = audienceOf(assignment, assignment.classId ? (await getFirestore().doc(`classes/${assignment.classId}`).get()).data() : null);
  if (!classroom) return;
  const studentIds = [...new Set(classroom.studentIds || [])]
    .filter(id => isStudentEligible(classroom, id, assignment, 'assignment'));
  const context = await workNotificationContext(getFirestore(), {
    kind: 'assignment', work: assignment, classroom,
  });
  await Promise.all(studentIds.map(studentId => notifyLearner(event, studentId, {
    title: 'Có bài tập mới', type: 'assignment', assignmentId: event.params.assignmentId, context,
  })));
});

exports.notifyLearnerAssignmentGraded = onDocumentUpdated('submissions/{submissionId}', async event => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (before?.status === 'graded' || after?.status !== 'graded' || !after.assignmentId) return;
  const context = await workNotificationContext(getFirestore(), {
    studentId: after.studentId, kind: 'assignment', workId: after.assignmentId, classId: after.classId,
  });
  await notifyLearner(event, after.studentId, {
    title: 'Bài tập đã có điểm', type: 'grade', assignmentId: after.assignmentId, context,
  });
});

exports.notifyLearnerAssignmentReturned = onDocumentWritten({ document: 'submissions/{submissionId}', retry: true }, async event => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (before?.status === 'returned' || after?.status !== 'returned' || !after.assignmentId) return;
  const context = await workNotificationContext(getFirestore(), {
    studentId: after.studentId, kind: 'assignment', workId: after.assignmentId, classId: after.classId,
  });
  await notifyLearner(event, after.studentId, {
    title: 'Bài tập cần nộp lại', type: 'assignment', assignmentId: after.assignmentId, context,
  });
});

exports.notifyLearnerExamCreated = onDocumentCreated({ document: 'exams/{examId}', retry: true }, async event => {
  const exam = event.data?.data();
  if (!exam?.classId && !directStudentIds(exam).length) return;
  const db = getFirestore();
  const classroom = audienceOf(exam, exam.classId ? (await db.doc(`classes/${exam.classId}`).get()).data() : null);
  if (!classroom) return;
  const members = [...new Set(classroom.studentIds || [])].filter(id => isStudentEligible(classroom, id, exam, 'exam'));
  const context = await workNotificationContext(db, { kind: 'exam', work: exam, classroom });
  await Promise.all(members.map(studentId => notifyLearner(event, studentId, {
    title: 'Có bài thi mới', type: 'exam', examId: event.params.examId, context,
  })));
});

exports.notifyLearnerExamPublished = onDocumentUpdated('examResults/{resultId}', async event => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  const changed = before?.status !== after?.status || before?.submissionState !== after?.submissionState;
  const studentIds = new Set([
    (changed || isPublished(before)) && before?.studentId, (changed || isPublished(after)) && after?.studentId,
  ].filter(Boolean));
  const db = getFirestore();
  await Promise.all([...studentIds].map(studentId => db.doc(`parentExamRevisions/${studentId}`).set({
    revision: event.id,
  })));
  if (isPublished(before) || !isPublished(after) || !after.examId) return;
  const context = await workNotificationContext(db, {
    studentId: after.studentId, studentName: after.displayName, kind: 'exam', workId: after.examId, classId: after.classId,
  });
  await notifyLearner(event, after.studentId, {
    title: 'Đã công bố điểm bài thi', type: 'grade', examId: after.examId, context,
  });
});

const { getFirestore } = require('firebase-admin/firestore');
const { isStudentExempt } = require('./studentPause');
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { clearLowScoreResponse, meetsWarningThreshold, publishedExamScore, recordAcademicWarning } = require('./academicSupportCases');

async function syncExamSupportWarning(db, event) {
  const after = event.data?.after.data();
  const before = event.data?.before.data();
  const source = after || before;
  const score = publishedExamScore(after);
  if (!source?.studentId || !source.examId || score === publishedExamScore(before)) return;

  await db.runTransaction(async transaction => {
    const result = (await transaction.get(event.data.after.ref)).data();
    if (publishedExamScore(result) !== score || (result && (result.examId !== source.examId || result.studentId !== source.studentId))) return;
    if (score === null) return clearLowScoreResponse(transaction, db, source.examId, source.studentId);

    const exam = (await transaction.get(db.collection('exams').doc(result.examId))).data();
    const maximum = Number(exam?.totalPoints ?? 10);
    if (!exam?.classId || !Number.isFinite(maximum) || maximum <= 0) return;
    if (!meetsWarningThreshold(score, maximum)) return clearLowScoreResponse(transaction, db, result.examId, result.studentId);

    const [classSnapshot, studentSnapshot] = await Promise.all([
      transaction.get(db.collection('classes').doc(exam.classId)),
      transaction.get(db.collection('users').doc(result.studentId)),
    ]);
    const classroom = classSnapshot.data();
    const profile = studentSnapshot.data();
    if (!classroom || !profile || !classroom.studentIds?.includes(result.studentId)) return;
    if (isStudentExempt(classroom, result.studentId, exam, 'exam')) return;

    const teacherId = exam.teacherId || classroom.teacherId || classroom.teacherIds?.[0];
    const teacher = teacherId ? (await transaction.get(db.collection('users').doc(teacherId))).data() : null;
    const teacherName = teacher?.displayName || teacher?.name;
    await recordAcademicWarning(transaction, db, {
      kind: 'lowExamScore', resourceId: result.examId, resource: exam, classroom,
      student: { id: result.studentId, name: profile.displayName || profile.name || 'Học viên' },
      score, maximum, actorId: teacher ? teacherId : null, actorName: teacherName || (teacher ? 'Giáo viên' : 'Hệ thống'),
      at: new Date(event.time || Date.now()),
    });
  });
}

exports.recordLowExamScoreWarning = onDocumentWritten(
  { document: 'examResults/{resultId}', retry: true },
  event => syncExamSupportWarning(getFirestore(), event),
);
exports.syncExamSupportWarning = syncExamSupportWarning;

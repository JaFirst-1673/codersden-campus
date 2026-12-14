const { directStudentIds, isWorkLearner, syncWorkAudience } = require('./workAudience');
const { getFirestore } = require('firebase-admin/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { assertSupportResponsesComplete } = require('./supportResponse');
const { requireAccount } = require('./access');
const { id, canAttend, roles } = require('./proctoring/policy');
const { resolveExamVariant, reserveVariant } = require('./examVariants');
const { hasWorkSchedule, examOpensAt, examClosesAt, attemptDeadline } = require('./examSchedule');
const { answerReleaseAt } = require('./examAnswerRelease');
const { mediaOptions, protectPaperMedia } = require('./paperMedia');

const { learnerMetadata, examPaper, isPublished, pick } = require('./examPaper');

const reviewFields = ['examId', 'status', 'score', 'totalScore', 'answers', 'itemizedGrades',
  'questionNoticesAtGrading', 'generalFeedback', 'penalty'];
const attemptFields = ['status', 'startedAt', 'submissionState', 'answers', 'tabViolations', 'violations'];

// List views need the publication decision and totals, never full attempts.
const summaryFields = ['examId', 'status', 'submissionState', 'isPublished', 'gradedAt', 'score', 'totalScore', 'penalty'];
function resultSummary(data) {
  const summary = pick(data, ['examId', 'status', 'submissionState']);
  return isPublished(data) ? { ...summary, ...pick(data, ['score', 'totalScore', 'penalty']), isPublished: true } : summary;
}

exports.learnerMetadata = learnerMetadata;
exports.examPaper = examPaper;

exports.listParentExamResults = onCall(async request => {
  const { db, user } = await requireAccount(request, ['parent']);
  if (!user.studentId) return [];
  const studentId = id(user.studentId, 'Học viên');
  const forGrades = request.data?.gradebook === true;
  const attempts = db.collection('examResults').where('studentId', '==', studentId);
  const results = await (forGrades ? attempts : attempts.where('status', '==', 'graded'))
    .select(...summaryFields).get();
  const published = [], pending = [];
  for (const snapshot of results.docs) {
    const data = snapshot.data();
    if (isPublished(data)) published.push({ ...resultSummary(data), key: snapshot.id });
    else if (forGrades && data.examId && data.status !== 'draft') pending.push(data.examId);
  }
  // Only signal which attempts must not be marked absent. Never share draft marks or answers.
  return forGrades ? { published, pending } : published;
});

exports.listStudentExamResults = onCall(async request => {
  const { db, uid } = await requireAccount(request, ['student']);
  const results = await db.collection('examResults').where('studentId', '==', uid).select(...summaryFields).get();
  return results.docs.map(snapshot => ({ ...resultSummary(snapshot.data()), key: snapshot.id }));
});

exports.syncLearnerExam = onDocumentWritten('exams/{examId}', async event => {
  await syncWorkAudience(getFirestore(), event, 'exams', 'learnerExams', event.params.examId, learnerMetadata);
});

exports.readExamPaper = onCall({ ...mediaOptions, enforceAppCheck: true }, async request => {
  const { db, uid, user } = await requireAccount(request);
  const examId = id(request.data?.examId, 'Bài thi');
  const mode = request.data?.mode;
  if (!['take', 'review', 'start'].includes(mode)) throw new HttpsError('invalid-argument', 'Thao tác không hợp lệ.');
  const examRef = db.doc(`exams/${examId}`);
  const exam = (await examRef.get()).data();
  if (!exam?.classId && !directStudentIds(exam).length) throw new HttpsError('not-found', 'Không tìm thấy bài thi.');
  const classroomRef = exam.classId ? db.doc(`classes/${id(exam.classId)}`) : null;
  const classroom = classroomRef ? (await classroomRef.get()).data() || {} : {};
  const sameAudience = live => live && live.classId === exam.classId && JSON.stringify(directStudentIds(live)) === JSON.stringify(directStudentIds(exam));
  const studentId = mode === 'review' && roles(user).includes('parent') && !roles(user).includes('student')
    ? user.studentId : uid;
  if (!studentId || (mode !== 'review' ? !canAttend(uid, user, exam, classroom) : !isWorkLearner(exam, classroom, studentId))) {
    throw new HttpsError('permission-denied', 'Bạn không có quyền xem bài thi này.');
  }
  const resultRef = db.doc(`examResults/${examId}_${id(studentId)}`);
  const paperView = (exam, result, includeAnswers = false, expiresAt) =>
    protectPaperMedia(examPaper(resolveExamVariant(exam, result), includeAnswers), uid, expiresAt, ['exams', examId]);
  const resumePaper = async (tx, exam, result, now) => {
    const control = (await tx.get(db.doc(`examMonitoring/${examId}/controls/${studentId}`))).data();
    const deadline = attemptDeadline(exam, result, control);
    const startedAt = Date.parse(result.startedAt);
    if (!Number.isFinite(startedAt) || startedAt > now || startedAt < examOpensAt(exam) || startedAt >= examClosesAt(exam)) {
      throw new HttpsError('failed-precondition', 'Không xác nhận được giờ bắt đầu bài thi. Vui lòng liên hệ giám thị.');
    }
    if (!result.startedAtMs && Number.isFinite(startedAt)) tx.update(resultRef, { startedAtMs: startedAt });
    if (Number.isFinite(deadline) && deadline <= now) return { ...learnerMetadata(exam), expiredAttempt: true };
    return paperView(exam, result);
  };
  const checkSupportResponses = !roles(user).some(role => ['admin', 'coordinator', 'teacher'].includes(role));
  if (mode === 'start') {
    return db.runTransaction(async tx => {
      const [liveExamSnap, classroomSnap, resultSnap] = await Promise.all([
        tx.get(examRef), classroomRef ? tx.get(classroomRef) : null, tx.get(resultRef),
      ]);
      const liveExam = liveExamSnap.data();
      if (!sameAudience(liveExam)) throw new HttpsError('failed-precondition', 'Thông tin lớp đã thay đổi. Hãy tải lại trang.');
      if (!canAttend(uid, user, liveExam, classroomSnap?.data() || {})) {
        throw new HttpsError('permission-denied', 'Bạn không có quyền vào bài thi này.');
      }
      const result = resultSnap.data();
      const now = Date.now();
      if (['completed', 'graded'].includes(result?.status) || result?.submissionState === 'pending') {
        throw new HttpsError('failed-precondition', 'Bài thi đã được gửi.');
      }
      if (liveExam.requireCamera === true && !result?.cameraConsentAt) {
        throw new HttpsError('failed-precondition', 'Vui lòng bật camera và xác nhận trước khi vào thi.');
      }
      if (result?.status === 'in_progress' && result.startedAt) {
        return { startedAt: result.startedAt, serverNow: now, paper: await resumePaper(tx, liveExam, result, now) };
      }
      if (!hasWorkSchedule(liveExam)) throw new HttpsError('failed-precondition', 'Bài thi chưa có lịch hoặc đã tắt.');
      if (checkSupportResponses) await assertSupportResponsesComplete(db, studentId, tx);
      const closes = examClosesAt(liveExam);
      if (!Number.isFinite(closes) || closes <= now) throw new HttpsError('failed-precondition', 'Bài thi hiện không nhận lượt bắt đầu.');
      const opens = examOpensAt(liveExam);
      if (!Number.isFinite(opens) || opens > now) throw new HttpsError('failed-precondition', 'Bài thi chưa đến giờ mở.');
      const allocatedExam = await reserveVariant(tx, examRef, liveExam, studentId);
      const { paperCode } = resolveExamVariant(allocatedExam, result, studentId);
      const startedAt = new Date(now).toISOString();
      tx.set(resultRef, {
        examId, studentId, teacherId: liveExam.teacherId || '', classId: exam.classId,
        displayName: user.displayName || user.name || 'Thí sinh', status: 'in_progress',
        ...(paperCode ? { paperCode } : {}),
        startedAt, startedAtMs: now, lastActiveAt: startedAt, tabViolations: 0, visibilityViolations: 0,
      }, { merge: true });
      return { startedAt, serverNow: now, paper: paperView(allocatedExam, { paperCode }) };
    });
  }
  return db.runTransaction(async tx => {
    const [examSnap, classroomSnap, resultSnap] = await Promise.all([
      tx.get(examRef), classroomRef ? tx.get(classroomRef) : null, tx.get(resultRef),
    ]);
    const liveExam = examSnap.data();
    const liveClass = classroomSnap?.data() || {};
    if (!sameAudience(liveExam) || (mode === 'take'
      ? !canAttend(uid, user, liveExam, liveClass)
      : !isWorkLearner(liveExam, liveClass, studentId))) {
      throw new HttpsError('permission-denied', 'Bạn không có quyền xem bài thi này.');
    }
    const result = resultSnap.data();
    const now = Date.now();
    if (mode === 'review') {
      if (!isPublished(result)) {
        throw new HttpsError('failed-precondition', 'Kết quả chưa được công bố.');
      }
      const opensKeyAt = await answerReleaseAt(db, tx, examId, liveExam, now);
      const answerKeyAvailable = opensKeyAt !== null && opensKeyAt <= now;
      const paper = answerKeyAvailable ? paperView(liveExam, result, true)
        : { ...learnerMetadata(liveExam), paperCode: result.paperCode || null };
      const reviewResult = answerKeyAvailable ? { ...pick(result, reviewFields), isPublished: true } : resultSummary(result);
      return { ...paper, answerKeyAvailable, answerKeyAt: opensKeyAt, reviewResult, serverNow: now };
    }
    if (['completed', 'graded'].includes(result?.status)) return { finished: true, serverNow: now };
    if (result?.status === 'in_progress') {
      return { ...await resumePaper(tx, liveExam, result, now), attempt: pick(result, attemptFields), serverNow: now };
    }
    if (!hasWorkSchedule(liveExam)) throw new HttpsError('failed-precondition', 'Bài thi chưa có lịch hoặc đã tắt.');
    if (checkSupportResponses) await assertSupportResponsesComplete(db, studentId, tx);
    const opens = examOpensAt(liveExam);
    if (!Number.isFinite(opens) || opens > now) throw new HttpsError('failed-precondition', 'Bài thi chưa đến giờ mở.');
    if (!Number.isFinite(examClosesAt(liveExam)) || examClosesAt(liveExam) <= now) {
      throw new HttpsError('failed-precondition', 'Bài thi hiện không nhận lượt bắt đầu.');
    }
    const papers = liveExam.paperMode === 'multiple' ? liveExam.paperVariants || [] : [liveExam];
    const counts = new Set(papers.map(paper => ['mcQuestions', 'essayQuestions', 'codeProblems']
      .reduce((sum, field) => sum + (paper[field]?.length || 0), /file_(link|upload)/.test(liveExam.examFormat || '') ? 1 : 0)));
    const closesAt = examClosesAt(liveExam);
    return { ...learnerMetadata(liveExam), opensAt: opens, closesAt: Number.isFinite(closesAt) ? closesAt : null,
      ...(counts.size === 1 ? { questionCount: [...counts][0] } : {}), preflight: true, serverNow: now };
  });
});

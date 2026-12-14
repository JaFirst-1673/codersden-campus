const { directStudentIds, isWorkLearner, syncWorkAudience } = require('./workAudience');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { id, roles, canMonitor } = require('./proctoring/policy');
const { pick } = require('./examPaper');
const { mediaOptions, protectPaperMedia } = require('./paperMedia');
const { withPublicCodeClass } = require('./codeClassPaper');
const { problemTests } = require('./codeAutoGrading');
const { hasWorkSchedule } = require('./examSchedule');

const metadataFields = ['classId','recipientId','subjectId','teacherId','hocPhan','lessonId','title','type','dueDate','opensAt','closesAt','scheduleDisabled','createdAt','assignmentFormat','totalPoints','answerRelease'];
const questionFields = {
  mcQuestions: ['questionText','optionA','optionB','optionC','optionD','optionE','questionImages','optionImages','points'],
  essayQuestions: ['prompt','questionText','questionImages','points'],
  codeProblems: ['title','description','prompt','questionImages','points','starterCode'],
};
const isSubmitted = submission => ['submitted','completed','graded'].includes(submission?.status);
const time = value => value?.toMillis?.() ?? (typeof value === 'number' || value instanceof Date ? Number(value) : Date.parse(value));

function assignmentMetadata(work) { return pick(work, metadataFields); }

exports.assignmentMetadata = assignmentMetadata;
exports.syncLearnerAssignment = onDocumentWritten({ document: 'assignments/{assignmentId}', retry: true }, async event => {
  await syncWorkAudience(getFirestore(), event, 'assignments', 'learnerAssignments', event.params.assignmentId, assignmentMetadata);
});

exports.readAssignmentPaper = onCall(mediaOptions, async request => {
  const { db, uid, user } = await requireAccount(request, ['student', 'parent']);
  const assignmentId = id(request.data?.assignmentId, 'Bài tập');
  const practiceProblemIndex = request.data?.practiceProblemIndex;
  const studentRole = roles(user).includes('student');
  const studentId = studentRole ? uid : user.studentId;
  if (!studentId) throw new HttpsError('permission-denied', 'Tài khoản chưa liên kết học viên.');
  return db.runTransaction(async tx => {
    const work = (await tx.get(db.doc(`assignments/${assignmentId}`))).data();
    if (!work?.classId && !directStudentIds(work).length) throw new HttpsError('not-found', 'Không tìm thấy bài tập.');
    const classroom = work.classId ? (await tx.get(db.doc(`classes/${work.classId}`))).data() : null;
    if (!isWorkLearner(work, classroom, studentId)) throw new HttpsError('permission-denied', 'Bạn không thuộc lớp được giao bài.');
    const records = await tx.get(db.collection('submissions').where('assignmentId','==',assignmentId).where('studentId','==',studentId));
    const submission = records.docs.find(row => row.id === `${assignmentId}_${studentId}`)?.data() || records.docs[0]?.data();
    const review = request.data?.review === true;
    if ((!studentRole || review) && (!review || !isSubmitted(submission) && submission?.status !== 'returned')) {
      throw new HttpsError('permission-denied', 'Bạn chưa có bài nộp để xem lại.');
    }
    const now = Date.now();
    if (!review && (!hasWorkSchedule(work) || now < time(work.opensAt) ||
      (submission?.status === 'returned' ? now > time(submission.resubmitBy) : now >= time(work.closesAt)))) {
      throw new HttpsError('failed-precondition', 'Bài tập hiện không nhận bài nộp.');
    }
    if (practiceProblemIndex !== undefined) {
      const problem = Number.isInteger(practiceProblemIndex) && practiceProblemIndex >= 0
        ? work.codeProblems?.[practiceProblemIndex] : null;
      if (!studentRole || work.allowFullPracticeTests !== true || !problem?.testCases?.length) {
        throw new HttpsError('permission-denied', 'Bài này chưa công bố bộ testcase đầy đủ.');
      }
      const tests = problemTests(problem);
      if (!tests.length) throw new HttpsError('failed-precondition', 'Bộ testcase chưa sẵn sàng.');
      return { time: problem.codeClass?.time ?? 2, tests: tests.map(({ input, inputGzip, output }) => (
        typeof inputGzip === 'string' ? { inputGzip, output } : { input, output }
      )) };
    }
    const release = work.answerRelease || 'after_grading';
    let answerReleaseAt = Math.max(...[time(work.closesAt), time(work.dueDate), time(submission?.resubmitBy)].filter(Number.isFinite));
    if (review && release === 'after_due' && isSubmitted(submission) &&
        Number.isFinite(answerReleaseAt) && now >= answerReleaseAt) {
      const submissions = await tx.get(db.collection('submissions').where('assignmentId', '==', assignmentId)
        .select('status', 'resubmitBy'));
      for (const record of submissions.docs) {
        const { status, resubmitBy } = record.data();
        const deadline = time(resubmitBy);
        if (status === 'returned' && Number.isFinite(deadline)) answerReleaseAt = Math.max(answerReleaseAt, deadline);
      }
    }
    const showKey = review && isSubmitted(submission) && (release === 'immediate' ||
      (release === 'after_due' && Number.isFinite(answerReleaseAt) && now >= answerReleaseAt) ||
      (release === 'after_grading' && submission.status === 'graded' && Boolean(submission.gradedAt)));
    return protectPaperMedia({ ...assignmentMetadata(work), ...pick(work, ['content','promptPdf','hkico_round','hkico_correctPoint','hkico_wrongPoint',
      'hkico_basePoint','hkico_emptyPoint','points_mc','points_essay','points_code','points_file']),
      ...Object.fromEntries(Object.entries(questionFields).map(([field, fields]) => [field, (work[field] || []).map(question => {
        const projection = pick(question || {}, showKey && field === 'mcQuestions' ? [...fields, 'correctAnswer','explanation']
          : showKey && field === 'codeProblems' ? [...fields, 'explanation'] : fields);
        return field === 'codeProblems'
          ? { ...withPublicCodeClass(question, projection), autoGradeEligible: problemTests(question).length > 0,
            ...(studentRole && work.allowFullPracticeTests === true && question?.testCases?.length &&
              { practiceTestCount: problemTests(question).length }) }
          : projection;
      })])), showKey,
      ...(review && release === 'after_due' && !showKey && Number.isFinite(answerReleaseAt) && { answerReleaseAt }),
    }, uid, undefined, ['assignments', assignmentId]);
  });
});

exports.returnAssignmentSubmission = onCall(async request => {
  const { db, uid, user } = await requireAccount(request, ['admin', 'teacher']);
  const submissionId = id(request.data?.submissionId, 'Bài nộp');
  const note = request.data?.note;
  const deadline = request.data?.deadline;
  const now = Date.now();
  if (typeof note !== 'string' || !note.trim() || note.trim().length > 2000 ||
    !Number.isSafeInteger(deadline) || deadline <= now || deadline >= 8640000000000000) {
    throw new HttpsError('invalid-argument', 'Nhập nhận xét và chọn hạn nộp lại trong tương lai.');
  }
  await db.runTransaction(async tx => {
    const ref = db.doc(`submissions/${submissionId}`);
    const current = (await tx.get(ref)).data();
    if (!isSubmitted(current) || !current?.assignmentId || !current?.studentId) throw new HttpsError('failed-precondition', 'Bài nộp đã thay đổi.');
    const work = (await tx.get(db.doc(`assignments/${current.assignmentId}`))).data();
    const classroom = work?.classId ? (await tx.get(db.doc(`classes/${work.classId}`))).data() : null;
    if (!work || !canMonitor(uid, user, work, classroom || {})) {
      throw new HttpsError('permission-denied', 'Bạn không phụ trách bài tập này.');
    }
    if (time(current.submittedAt) !== request.data.submittedAt && (Number.isFinite(time(current.submittedAt)) || request.data.submittedAt !== null)) {
      throw new HttpsError('aborted', 'Học viên đã gửi một lần nộp mới. Hãy tải lại.');
    }
    const target = db.doc(`submissions/${current.assignmentId}_${current.studentId}`);
    if (target.path !== ref.path && (await tx.get(target)).exists) throw new HttpsError('failed-precondition', 'Đã có bản nộp khác của học viên.');
    const resubmitBy = new Date(deadline);
    const attempt = (Number(current.attempt) || 1) + 1;
    const history = { ...current, returnedAt: new Date(now), returnedBy: uid, returnFeedback: note.trim(), resubmitBy };
    tx.create(target.collection('attempts').doc(String(attempt - 1)), history);
    const changes = { status: 'returned', attempt, returnedAt: new Date(now), resubmitBy, returnFeedback: note.trim(),
      ...Object.fromEntries(['grade','score','gradedAt','itemizedGrades','codeAutoGrade','generalFeedback','teacherFeedback','teacherComment','aiComment','lastSavedAt']
        .map(field => [field, FieldValue.delete()])) };
    if (ref.path === target.path) tx.update(ref, changes);
    else {
      tx.set(target, { ...current, ...changes, classId: work.classId }, { merge: true });
      tx.delete(ref);
    }
  });
  return { ok: true };
});

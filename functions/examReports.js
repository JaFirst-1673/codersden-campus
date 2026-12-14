const { directStudentIds } = require('./workAudience');
const { getFirestore } = require('firebase-admin/firestore');
const { createHash, randomBytes } = require('node:crypto');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { canMonitor, id, roles } = require('./proctoring/policy');

const { resolveExamVariant } = require('./examVariants');
const { examPaper, isPublished, pick } = require('./examPaper');
const { answerReleaseAt } = require('./examAnswerRelease');
const { mediaOptions, protectPaperMedia } = require('./paperMedia');

const DETAIL_LINK_DURATION = 30 * 24 * 60 * 60 * 1000;
const tokenKey = token => createHash('sha256').update(token).digest('hex');
const list = value => Array.isArray(value) ? value : [];
const number = value => Number.isFinite(value) ? value : null;
const reportPaperFields = ['title', 'paperCode', 'totalPoints', 'examFormat', 'points_mc', 'points_essay', 'points_code', 'points_file',
  'content', 'promptPdf', 'mcQuestions', 'essayQuestions', 'codeProblems', 'answerKeyAvailable', 'answerKeyAt'];


function buildReport(exam, result, student, options) {
  exam = resolveExamVariant(exam, result);
  const notices = result.questionNoticesAtGrading || {};
  const grades = result.itemizedGrades || {};
  const answers = result.answers?.mcAnswers || [];
  const format = exam.examFormat || '';
  const groups = [
    { type: 'MC', questions: exam.mcQuestions, points: grades.mcScore },
    { type: 'Essay', questions: exam.essayQuestions, items: grades.essayGrades },
    { type: 'Code', questions: exam.codeProblems, items: grades.codeGrades },
    { type: 'Link', questions: /(?:^|_)file_(?:link|upload)(?:_|$)/.test(format) ? [null] : [], items: [grades.linkGrade] },
  ];
  let questionNumber = 0;
  const sections = groups.filter(group => list(group.questions).length).map(group => {
    const questions = group.questions.map((question, index) => {
      const excluded = notices[group.type + '_' + index]?.excluded === true;
      const item = group.items?.[index];
      let status = excluded ? 'excluded' : 'ungraded';
      if (!excluded && group.type === 'MC') {
        status = !answers[index] ? 'blank' : !question?.correctAnswer ? 'ungraded'
          : answers[index] === question.correctAnswer ? 'correct' : 'wrong';
      } else if (!excluded && number(item?.score) !== null) {
        status = 'graded';
      }
      return {
        number: ++questionNumber,
        status,
        score: group.type === 'MC' || excluded ? null : number(item?.score),
      };
    });
    const scores = questions.filter(question => question.score !== null);
    return {
      type: group.type,
      score: group.type === 'MC' ? number(group.points)
        : scores.length ? scores.reduce((total, question) => total + question.score, 0) : null,
      questions,
    };
  });
  const feedback = typeof result.generalFeedback === 'string' ? result.generalFeedback
    .replace(/<\/(?:td|th)\s*>\s*(?=<(?:td|th)\b)/gi, ' | ')
    .replace(/<\/(?:p|div|li|h[1-6]|tr|pre|blockquote)\s*>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '').trim().slice(0, 12000) : '';
  return {
    title: String(exam.title || 'Bài thi').slice(0, 300),
    ...(exam.paperCode ? { paperCode: exam.paperCode } : {}),
    studentName: options.showName ? String(student?.displayName || student?.name || result.displayName || 'Học viên').slice(0, 200) : '',
    feedback: options.showFeedback ? feedback : '',
    score: number(result.score) ?? number(result.totalScore),
    total: number(exam.totalPoints) || 10,
    sections,
  };
}

exports.buildReport = buildReport;

exports.manageExamReport = onCall(async request => {
  const { db, uid, user } = await requireAccount(request, ['admin', 'teacher']);
  const { action, examId: examInput, resultId: resultInput, showName, showFeedback, audience = 'public' } = request.data || {};
  if (!['status', 'create', 'revoke'].includes(action) || !['public', 'parent'].includes(audience)) throw new HttpsError('invalid-argument', 'Thao tác không hợp lệ.');
  const examId = id(examInput, 'Bài thi');
  const resultId = id(resultInput, 'Bài làm');
  const examRef = db.doc(`exams/${examId}`);
  const resultRef = db.doc(`examResults/${resultId}`);
  const isParent = audience === 'parent';
  const links = isParent ? 'parentExamReportLinks' : 'examReportLinks';
  const reports = isParent ? 'sharedParentExamReports' : 'sharedExamReports';
  const controlRef = db.doc(`${links}/${resultId}`);

  return db.runTransaction(async tx => {
    const [examSnap, resultSnap, controlSnap] = await tx.getAll(examRef, resultRef, controlRef);
    const exam = examSnap.data();
    const result = resultSnap.data();
    const control = controlSnap.data();
    if ((!exam?.classId && !directStudentIds(exam).length) || (result?.examId || control?.examId) !== examId) {
      throw new HttpsError('not-found', 'Không tìm thấy bài làm.');
    }
    const classroom = exam.classId ? (await tx.get(db.doc(`classes/${id(exam.classId)}`))).data() || {} : {};
    if (!canMonitor(uid, user, exam, classroom)) throw new HttpsError('permission-denied', 'Bạn không có quyền chia sẻ bài này.');
    const now = Date.now();
    const existing = control?.token;
    const valid = existing && isPublished(result) && control.revision?.isEqual(resultSnap.updateTime) &&
      (!isParent || (Number.isFinite(control.expiresAt) && control.expiresAt > now));
    if (action === 'status' || (action === 'create' && valid)) {
      return valid ? { token: existing, ...(isParent ? { expiresAt: control.expiresAt } : {}) } : { token: null };
    }
    if (action === 'revoke') {
      if (existing) tx.delete(db.doc(`${reports}/${tokenKey(existing)}`));
      tx.delete(controlRef);
      return { token: null };
    }
    if (!isPublished(result) || !result.studentId) {
      throw new HttpsError('failed-precondition', 'Hãy công bố điểm trước khi tạo liên kết.');
    }
    const student = !isParent && showName === true
      ? (await tx.get(db.doc(`users/${id(result.studentId)}`))).data()
      : null;
    const lifetime = isParent ? { expiresAt: now + DETAIL_LINK_DURATION } : {};
    const reportData = isParent ? {} : {
      showFeedback: showFeedback === true,
      report: buildReport(exam, result, student, { showName: showName === true, showFeedback: showFeedback === true }),
    };
    const token = randomBytes(24).toString('base64url');
    if (existing) tx.delete(db.doc(`${reports}/${tokenKey(existing)}`));
    tx.create(db.doc(`${reports}/${tokenKey(token)}`), { examId, resultId, revision: resultSnap.updateTime, ...lifetime, ...reportData });
    tx.set(controlRef, { examId, token, revision: resultSnap.updateTime, ...lifetime });
    return { token, ...lifetime };
  });
});

exports.readExamReport = onCall(async request => {
  const token = request.data?.token;
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  const db = getFirestore();
  return db.runTransaction(async tx => {
    // Resolve revocation, publication and schedule in the same consistent snapshot.
    const shared = (await tx.get(db.doc(`sharedExamReports/${tokenKey(token)}`))).data();
    if (!shared?.report || !shared.examId || !shared.resultId) return null;
    const [result, exam] = await tx.getAll(db.doc(`examResults/${shared.resultId}`), db.doc(`exams/${shared.examId}`), {
      fieldMask: ['examId', 'status', 'isPublished', 'gradedAt', 'generalFeedback',
        'opensAt', 'dueDate', 'closesAt', 'durationMinutes'],
    });
    if (!exam.exists || result.data()?.examId !== shared.examId || !isPublished(result.data()) ||
        !shared.revision?.isEqual?.(result.updateTime)) return null;
    const now = Date.now();
    const releaseAt = await answerReleaseAt(db, tx, shared.examId, exam.data(), now);
    if (releaseAt === null || releaseAt > now) {
      return { ...shared.report, answerKeyAvailable: false, feedback: '',
        sections: list(shared.report?.sections).map(section => ({ ...section, questions: [] })) };
    }
    const showFeedback = shared.showFeedback ?? Boolean(shared.report?.feedback);
    const feedback = result.data().generalFeedback;
    return showFeedback && typeof feedback === 'string' && feedback.trim() ? { ...shared.report, feedbackHtml: feedback } : shared.report;
  });
});


function submittedLink(value) {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

exports.readParentExamReport = onCall(mediaOptions, async request => {
  const { db, uid, user } = await requireAccount(request, ['parent', 'admin', 'teacher']);
  const token = request.data?.token;
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  return db.runTransaction(async tx => {
    const share = (await tx.get(db.doc(`sharedParentExamReports/${tokenKey(token)}`))).data();
    if (!Number.isFinite(share?.expiresAt) || share.expiresAt <= Date.now()) return null;
    const [resultSnap, examSnap] = await tx.getAll(db.doc(`examResults/${share.resultId}`), db.doc(`exams/${share.examId}`));
    const exam = examSnap.data();
    const result = resultSnap.data();
    if ((!exam?.classId && !directStudentIds(exam).length) || result?.examId !== share.examId || !result.studentId ||
      !isPublished(result) || !share.revision?.isEqual?.(resultSnap.updateTime)) return null;

    const classroom = exam.classId ? (await tx.get(db.doc(`classes/${id(exam.classId)}`))).data() || {} : {};
    const linkedParent = roles(user).includes('parent') && user.studentId === result.studentId;
    if (!linkedParent && !canMonitor(uid, user, exam, classroom)) return null;
    const [studentSnap] = await tx.getAll(db.doc(`users/${id(result.studentId)}`), { fieldMask: ['displayName', 'name'] });
    const student = studentSnap.data();
    const now = Date.now();
    const answerKeyAt = await answerReleaseAt(db, tx, share.examId, exam, now);
    const answerKeyAvailable = answerKeyAt !== null && answerKeyAt <= now;
    const answers = answerKeyAvailable ? result.answers || {} : {};
    const grades = answerKeyAvailable ? result.itemizedGrades || {} : {};
    const reportGrade = grade => ({
      score: number(grade?.score), feedback: answerKeyAvailable && typeof grade?.feedback === 'string' ? grade.feedback : '',
    });
    const assignedPaper = resolveExamVariant(exam, result);
    const paper = answerKeyAvailable ? examPaper(assignedPaper, true) : pick(assignedPaper, [
      'title', 'paperCode', 'totalPoints', 'examFormat', 'points_mc', 'points_essay', 'points_code', 'points_file',
    ]);
    Object.assign(paper, { answerKeyAvailable, answerKeyAt });
    const notices = Object.fromEntries(Object.entries((answerKeyAvailable && result.questionNoticesAtGrading) || {})
      .filter(([key, notice]) => /^(MC|Essay|Code)_\d+$/.test(key) && notice)
      .map(([key, notice]) => [key, { text: typeof notice.text === 'string' ? notice.text : '', excluded: notice.excluded === true }]));
    const textAnswer = value => typeof value === 'string' ? value : '';
    const codeAnswer = value => typeof value === 'string' ? value : Object.fromEntries(
      ['python', 'cpp', 'html', 'css', 'js'].filter(language => typeof value?.[language] === 'string').map(language => [language, value[language]]));
    if (share.expiresAt <= Date.now()) return null;
    return {
      expiresAt: share.expiresAt,
      studentName: student?.displayName || student?.name || result.displayName || 'Học viên',
      exam: protectPaperMedia(Object.fromEntries(reportPaperFields.filter(field => paper[field] !== undefined)
        .map(field => [field, paper[field]])), uid, Math.min(share.expiresAt, now + 4 * 60 * 60 * 1000), ['exams', share.examId]),
      result: {
        status: 'graded',
        isPublished: true,
        score: number(result.score) ?? number(result.totalScore),
        generalFeedback: answerKeyAvailable && typeof result.generalFeedback === 'string' ? result.generalFeedback : '',
        questionNoticesAtGrading: notices,
        answers: {
          mcAnswers: list(paper.mcQuestions).map((_, index) => /^[A-E]$/.test(answers.mcAnswers?.[index]) ? answers.mcAnswers[index] : ''),
          essayAnswers: list(paper.essayQuestions).map((_, index) => textAnswer(answers.essayAnswers?.[index])),
          codeAnswers: list(paper.codeProblems).map((_, index) => codeAnswer(answers.codeAnswers?.[index])),
          fileLinkAnswer: answerKeyAvailable ? submittedLink(answers.fileLinkAnswer) : '',
        },
        itemizedGrades: {
          mcScore: number(grades.mcScore),
          essayGrades: list(grades.essayGrades).map(reportGrade),
          codeGrades: list(grades.codeGrades).map(reportGrade),
          linkGrade: reportGrade(grades.linkGrade),
        },
      },
    };
  });
});

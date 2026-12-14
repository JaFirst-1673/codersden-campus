const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { runMockAttempt } = require('./pcapMockAttempts');
const { isPcapModuleComplete, moduleNumbers } = require('./pcapProgressStatus');
const { mediaOptions, protectPaperMedia } = require('./paperMedia');
const { id, roles } = require('./proctoring/policy');
const { questionRow, isPracticeQuestion, runAssessment, resetMinitests } = require('./pcapAssessments');

const assessmentModes = ['practiceStart','practiceAnswer','practiceFlags','miniStart','miniSave','miniSubmit','miniReview'];

function rankProgress(progress) {
  let completedCount = 0;
  let minitestsPassed = 0;
  for (const module of Object.values(progress.verifiedModules || {})) {
    const passed = Object.values(module.minitests || {}).filter(test => test.status === 'passed').length;
    minitestsPassed += passed;
    const practice = module.practice;
    if (passed >= 5 && practice?.questionIds?.length && practice.questionIds.every(id => practice.answers?.[id] !== undefined)) completedCount++;
  }
  const bestMock = Math.max(0, ...(progress.mockExam?.attempts || []).map(attempt => Number(attempt.score) || 0));
  return { completedCount, minitestsPassed, bestMock, score: completedCount * 100 + minitestsPassed * 10 + bestMock };
}

exports.pcapLearnerView = onCall({ ...mediaOptions, enforceAppCheck: true }, async request => {
  if (['miniReconcile','miniRecognize'].includes(request.data?.mode)) {
    const { db, uid } = await requireAccount(request, ['admin']);
    return require('./pcapLegacy').reconcile(db, uid, id(request.data.studentId), request.data);
  }
  if (['miniReset','miniReviewStaff'].includes(request.data?.mode)) {
    const { db, uid, user } = await requireAccount(request, ['admin','teacher']);
    const studentId = id(request.data.studentId);
    if (!roles(user).includes('admin')) {
      const classes = db.collection('classes').where('studentIds','array-contains',studentId);
      const rooms = await classes.select('teacherId','teacherIds').get();
      if (!rooms.docs.some(room => room.data().teacherId === uid || room.data().teacherIds?.includes(uid))) {
        throw new HttpsError('permission-denied', 'Bạn không phụ trách học viên này.');
      }
    }
    if (request.data.mode === 'miniReset') {
      return resetMinitests({ db, studentId, module: request.data.module, slots: request.data.slots });
    }
    return protectPaperMedia(await runAssessment({ db, uid: studentId, mode: 'miniReview', data: request.data, staffReview: true }),
      uid, undefined, ['question_bank','*']);
  }
  const { db, uid } = await requireAccount(request, ['student']);
  const settings = (await db.collection('pcap_settings').doc('access').get()).data() || {};
  const allowed = Array.isArray(settings.allowedStudentIds) ? settings.allowedStudentIds : [];
  const eligible = allowed.includes(uid);
  if (request.data?.mode === 'eligibility') return { eligible };
  if (!eligible) throw new HttpsError('permission-denied', 'Bạn chưa được cấp quyền luyện tập.');
  const mode = request.data?.mode;
  if (mode === 'studyPulse') return require('./pcapStudy').recordStudy(db, uid, request.data);
  if (assessmentModes.includes(mode)) {
    return protectPaperMedia(await runAssessment({ db, uid, mode, data: request.data }),
      uid, undefined, ['question_bank','*']);
  }
  if (mode === 'questions') {
    const questions = await db.collection('question_bank').where('loCode','>=','PCAP-31-03-').where('loCode','<','PCAP-31-03.').get();
    const rows = questions.docs.map(questionRow).filter(row => row.type === 'mc' && row.pcapPool !== 'exam')
      .map(row => isPracticeQuestion(row) ? row : { key: row.key, loCode: row.loCode, type: row.type, pcapPool: row.pcapPool });
    return protectPaperMedia({ rows }, uid, undefined, ['question_bank','*']);
  }
  const mockModes = ['mockCatalog', 'mockPaper', 'mockStart', 'mockResume', 'mockSave', 'mockSubmit', 'mockReview'];
  if (mockModes.includes(mode)) {
    if (mode !== 'mockReview') {
      const snapshot = await db.collection('pcap_progress').doc(uid).get();
      const progress = snapshot.data()?.verifiedModules || {};
      if (!moduleNumbers.every(module => isPcapModuleComplete(progress[module]))) throw new HttpsError('failed-precondition', 'Hoàn thành 5 học phần để mở bộ đề thi thử.');
    }
    const catalog = db.collection('pcap_mock_exams');
    if (mode === 'mockCatalog') {
      const papers = await catalog.get();
      return { papers: papers.docs.map(doc => ({ key: doc.id, examNumber: doc.data().examNumber, questionCount: doc.data().questionIds?.length }))
        .filter(paper => Number.isInteger(paper.examNumber) && paper.questionCount === 40)
        .sort((a, b) => a.examNumber - b.examNumber) };
    }
    const loadPaper = async paperKey => {
      if (typeof paperKey !== 'string' || !/^paper_[1-9][0-9]*$/.test(paperKey)) throw new HttpsError('invalid-argument', 'Đề thi thử không hợp lệ.');
      const paper = (await catalog.doc(paperKey).get()).data();
      const ids = paper?.questionIds;
      if (!Array.isArray(ids) || ids.length !== 40 || new Set(ids).size !== 40 || !Number.isInteger(paper.examNumber)) {
        throw new HttpsError('failed-precondition', 'Đề thi thử chưa đủ câu hỏi.');
      }
      const questions = await db.getAll(...ids.map(id => db.collection('question_bank').doc(id)));
      if (!questions.every(doc => doc.exists && doc.data().type === 'mc' && doc.data().pcapPool === 'exam')) {
        throw new HttpsError('failed-precondition', 'Đề thi thử có câu hỏi không còn khả dụng.');
      }
      return { paperKey, examNumber: paper.examNumber, questions: questions.map(questionRow) };
    };
    if (mode === 'mockPaper') {
      const { examNumber, questions } = await loadPaper(request.data.paperKey);
      return { examNumber, questionCount: questions.length };
    }
    return protectPaperMedia(await runMockAttempt({ db, uid, mode, data: request.data, loadPaper }), uid, undefined, ['question_bank', '*']);
  }
  if (mode !== 'board') throw new HttpsError('invalid-argument', 'Yêu cầu không hợp lệ.');
  const progress = await db.getAll(...allowed.map(id => db.collection('pcap_progress').doc(id)));
  const ranked = progress.map(snapshot => ({ own: snapshot.id === uid, ...rankProgress(snapshot.data() || {}) }))
    .sort((a, b) => b.score - a.score);
  return { rows: ranked.map((row, index) => ({ ...row, key: row.own ? uid : `rank-${index + 1}`, name: row.own ? 'Bạn' : `Học viên #${index + 1}` })) };
});

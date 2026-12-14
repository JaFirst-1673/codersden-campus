const { createHash, randomInt } = require('node:crypto');
const { vnDay } = require('./pcapStudy');
const { FieldPath, FieldValue } = require('firebase-admin/firestore');
const { HttpsError } = require('firebase-functions/v2/https');
const { isPcapModuleComplete } = require('./pcapProgressStatus');

const fields = ['loCode','type','pcapPool','questionText','questionImages','optionImages','optionA','optionB','optionC','optionD','optionE',
  'correctAnswer','explanation','difficulty','category','hasCode','codeLanguage','codeSnippet'];
const choiceKeys = ['A','B','C','D','E'];
const testDuration = 33 * 60 * 1000;
const validModule = module => Number.isInteger(module) && module >= 1 && module <= 5;
const validSlot = slot => Number.isInteger(slot) && slot >= 1 && slot <= 10;
const keyed = (doc, keys) => ({ key: doc.id, ...Object.fromEntries(keys.filter(key => doc.data()[key] !== undefined).map(key => [key, doc.data()[key]])) });
const questionRow = doc => keyed(doc, fields);
const isPracticeQuestion = question => !['minitest', 'exam'].includes(question?.pcapPool);

function shuffled(rows) {
  const result = [...rows];
  for (let index = result.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function questionsOf(db, module) {
  return db.collection('question_bank').where('loCode','>=',`PCAP-31-03-${module}.`)
    .where('loCode','<',`PCAP-31-03-${module}/`);
}

function writeModulePart(tx, progress, module, part, value) {
  tx.set(progress, { verifiedModules: { [module]: { [part]: value } } },
    { mergeFields: [new FieldPath('verifiedModules', String(module), part)] });
}

function readChoices(value, question, allowEmpty = false) {
  const answers = Array.isArray(value) ? value : [value];
  const options = new Set(answers);
  if ((options.size === 0 && !allowEmpty) || options.size !== answers.length ||
      [...options].some(option => !choiceKeys.includes(option) || !question[`option${option}`])) {
    throw new HttpsError('invalid-argument', 'Đáp án không thuộc câu hỏi này.');
  }
  return options;
}

function answerKey(question) {
  return new Set(String(question.correctAnswer || '').split(',').map(value => value.trim()).filter(Boolean));
}

function correctAnswer(selected, question) {
  if (selected === undefined) return false;
  const actual = readChoices(selected, question, true);
  const expected = answerKey(question);
  return expected.size > 0 && actual.size === expected.size && [...expected].every(choice => actual.has(choice));
}

function releasedQuestions(questions, reveal) {
  return reveal ? questions : questions.map(({ correctAnswer, explanation, ...question }) => ({
    ...question, multipleAnswers: answerKey({ correctAnswer }).size > 1,
  }));
}

async function miniQuestionSet(db, tx, module, slot) {
  const [stored, snapshot] = await Promise.all([
    tx.get(db.doc(`pcap_minitest_sets/module_${module}`)), tx.get(questionsOf(db, module)),
  ]);
  const pool = snapshot.docs.map(questionRow).filter(q => q.type === 'mc' && q.pcapPool === 'minitest' && answerKey(q).size);
  if (pool.length < 20) throw new HttpsError('failed-precondition', 'Học phần chưa đủ câu hỏi kiểm tra ngắn.');
  const byId = new Map(pool.map(q => [q.key, q]));
  const order = pool.map(q => [q.key, createHash('sha256').update(`pcap-minitest-${module}/${q.key}`).digest('hex')])
    .sort((a,b) => a[1].localeCompare(b[1])).map(([key]) => key);
  const fixed = stored.data()?.slots || {};
  const used = new Set();
  for (let index = 1; index <= slot; index++) {
    const preferred = Array.isArray(fixed[index]) ? fixed[index] : [];
    const selected = new Set(preferred.filter(key => byId.has(key) && !used.has(key)).slice(0,20));
    for (const key of order.filter(item => !used.has(item))) {
      if (selected.size === 20) break;
      selected.add(key);
    }
    if (selected.size < 20) throw new HttpsError('failed-precondition', 'Chưa đủ câu hỏi riêng cho bài kiểm tra này.');
    if (index === slot) return shuffled([...selected].map(key => byId.get(key)));
    for (const key of selected) used.add(key);
  }
}

function attemptView(attempt, reveal = false) {
  return {
    id: attempt.id, module: attempt.module, slot: attempt.slot, status: attempt.status,
    deadlineAt: attempt.deadlineAt, serverNow: Date.now(), answers: attempt.answers,
    ...(attempt.status === 'submitted' && { score: attempt.score, passed: attempt.passed, attempts: attempt.count }),
    questions: releasedQuestions(attempt.questions, reveal), revealed: reveal,
  };
}

async function runAssessment({ db, uid, mode, data, staffReview = false }) {
  const { module, slot } = data;
  if (!validModule(module)) throw new HttpsError('invalid-argument', 'Học phần không hợp lệ.');
  const progress = db.doc(`pcap_progress/${uid}`);
  const attempts = db.collection(`pcapMiniSessions/${uid}/attempts`);
  return db.runTransaction(async tx => {
    const modules = (await tx.get(progress)).data()?.verifiedModules || {};
    const current = modules[module] || {};
    const practice = current.practice || { questionIds: [], answers: {}, flaggedQuestions: [] };
    if (mode !== 'miniReview' && Array.from({length: module-1}, (_,i)=>i+1).some(n=>!isPcapModuleComplete(modules[n]))) {
      throw new HttpsError('failed-precondition', 'Hãy hoàn thành học phần trước.');
    }
    if (mode === 'practiceStart') {
      if (practice.questionIds.length) {
        const bank = await tx.get(questionsOf(db, module));
        const valid = new Set(bank.docs.map(questionRow).filter(q => q.type === 'mc' && isPracticeQuestion(q)).map(q => q.key));
        if (practice.questionIds.every(key => valid.has(key))) return { practice };
        const next = { ...practice, questionIds: shuffled([...valid]).slice(0,150), answers: {}, flaggedQuestions: [] };
        for (const key of next.questionIds) if (practice.answers[key]) next.answers[key] = practice.answers[key];
        if (!next.questionIds.length) throw new HttpsError('failed-precondition', 'Học phần chưa có câu luyện tập.');
        writeModulePart(tx, progress, module, 'practice', next);
        return { practice: next };
      }
      const bank = await tx.get(questionsOf(db, module));
      const next = { ...practice, questionIds: shuffled(bank.docs.map(questionRow)
        .filter(q => q.type === 'mc' && isPracticeQuestion(q))).slice(0,150).map(q => q.key) };
      if (!next.questionIds.length) throw new HttpsError('failed-precondition', 'Học phần chưa có câu luyện tập.');
      writeModulePart(tx, progress, module, 'practice', next);
      return { practice: next };
    }
    if (mode === 'practiceAnswer' || mode === 'practiceFlags') {
      const next = { ...practice };
      if (mode === 'practiceFlags') {
        if (!Array.isArray(data.flagged) || data.flagged.length > practice.questionIds.length ||
            data.flagged.some(key => !practice.questionIds.includes(key))) {
          throw new HttpsError('invalid-argument', 'Danh sách đánh dấu không hợp lệ.');
        }
        next.flaggedQuestions = [...new Set(data.flagged)];
      } else {
        const responses = Array.isArray(data.responses) ? data.responses : [data];
        if (!responses.length || responses.length > practice.questionIds.length ||
            new Set(responses.map(row => row?.questionId)).size !== responses.length ||
            responses.some(row => !practice.questionIds.includes(row?.questionId))) {
          throw new HttpsError('permission-denied', 'Câu hỏi không thuộc lượt luyện tập.');
        }
        const questions = await tx.getAll(...responses.map(row => db.doc(`question_bank/${row.questionId}`)));
        const answeredAt = Date.now();
        tx.set(progress, { activity: { dates: FieldValue.arrayUnion(vnDay(answeredAt)) } }, { merge: true });
        next.answers = { ...practice.answers };
        for (const [index, response] of responses.entries()) {
          const { questionId, selected, timeSpentSec } = response;
          const question = questions[index].data();
          if (question?.type !== 'mc' || !isPracticeQuestion(question) ||
              !String(question.loCode || '').startsWith(`PCAP-31-03-${module}.`)) {
            throw new HttpsError('failed-precondition', 'Câu hỏi đã thay đổi. Hãy tải lại phiên luyện tập.');
          }
          readChoices(selected, question);
          const correct = correctAnswer(selected, question);
          const previous = practice.answers[questionId];
          next.answers[questionId] = {
            selected, correct, answeredAt, firstCorrect: previous?.firstCorrect ?? previous?.correct ?? correct,
            ...((Number.isInteger(timeSpentSec) || Number.isInteger(previous?.timeSpentSec)) && { timeSpentSec: Number.isInteger(timeSpentSec) ? Math.min(600, Math.max(0,timeSpentSec)) : previous.timeSpentSec }),
          };
        }
      }
      writeModulePart(tx, progress, module, 'practice', next);
      return { practice: next };
    }
    if (!validSlot(slot)) throw new HttpsError('invalid-argument', 'Bài kiểm tra không hợp lệ.');
    const minitests = current.minitests || {};
    const state = minitests[slot] || { status: 'not_started', attempts: [] };
    if (mode === 'miniReview') {
      if ((!staffReview && !['passed','failed_locked'].includes(state.status)) || !state.attempts.some(row => row.attemptId === data.attemptId)) {
        throw new HttpsError('permission-denied', 'Lượt thi chưa được mở đáp án.');
      }
      const attempt = (await tx.get(attempts.doc(data.attemptId))).data();
      if (!attempt || attempt.status !== 'submitted') throw new HttpsError('not-found', 'Không tìm thấy lượt thi.');
      return { attempt: attemptView(attempt, true) };
    }
    const now = Date.now();
    const ref = state.activeId ? attempts.doc(state.activeId) : attempts.doc();
    const active = state.activeId ? (await tx.get(ref)).data() : null;
    if (mode === 'miniStart' && data.attemptId && active?.id !== data.attemptId) {
      throw new HttpsError('not-found', 'Lượt kiểm tra này đã kết thúc.');
    }
    if (mode === 'miniStart' && !active) {
      const done = practice.questionIds.filter(key => practice.answers[key] !== undefined).length;
      if (!practice.questionIds.length || done < Math.ceil(practice.questionIds.length * .3) || ['passed','failed_locked'].includes(state.status)) {
        throw new HttpsError('failed-precondition', 'Bài kiểm tra chưa mở hoặc đã hết lượt.');
      }
      const questions = await miniQuestionSet(db, tx, module, slot);
      const attempt = { id: ref.id, module, slot, status: 'active', deadlineAt: now + testDuration, questions, answers: {} };
      tx.create(ref, attempt);
      writeModulePart(tx, progress, module, 'minitests', { ...minitests, [slot]: { ...state, activeId: ref.id } });
      return { attempt: attemptView(attempt) };
    }
    if (!active || (mode !== 'miniStart' && active.id !== data.attemptId)) {
      const already = state.attempts.find(item => item.attemptId === data.attemptId);
      if (mode === 'miniSubmit' && already) {
        const submitted = (await tx.get(attempts.doc(already.attemptId))).data();
        if (submitted?.status === 'submitted') return { attempt: attemptView(submitted, ['passed','failed_locked'].includes(state.status)), minitests };
      }
      throw new HttpsError('not-found', 'Không tìm thấy lượt kiểm tra đang làm.');
    }
    if (now < active.deadlineAt && mode === 'miniStart') return { attempt: attemptView(active) };
    if (now < active.deadlineAt) {
      const { answers } = data;
      if (!answers || typeof answers !== 'object' || Array.isArray(answers)) throw new HttpsError('invalid-argument', 'Đáp án không hợp lệ.');
      const keys = new Map(active.questions.map(q => [q.key,q]));
      if (Object.keys(answers).length > keys.size) throw new HttpsError('invalid-argument', 'Đáp án không hợp lệ.');
      for (const [key, selected] of Object.entries(answers)) {
        if (!keys.has(key)) throw new HttpsError('invalid-argument', 'Đáp án không thuộc bài này.');
        readChoices(selected, keys.get(key), true);
      }
      active.answers = answers;
      if (mode === 'miniSave') {
        tx.update(ref, { answers });
        return { attempt: attemptView(active) };
      }
    }
    const score = Math.round(active.questions.filter(q => correctAnswer(active.answers[q.key], q)).length * 100 / active.questions.length);
    const passed = score >= 70;
    const summary = { attemptId: active.id, score, passed, timestamp: Math.min(now, active.deadlineAt) };
    summary.elapsedSec = Math.max(0, Math.round((summary.timestamp - active.deadlineAt + testDuration) / 1000));
    tx.set(progress, { activity: { dates: FieldValue.arrayUnion(vnDay(summary.timestamp)) } }, { merge: true });
    const history = [...state.attempts, summary];
    const status = passed ? 'passed' : history.length >= 2 ? 'failed_locked' : 'in_progress';
    const next = { ...minitests, [slot]: { status, attempts: history } };
    const submitted = { ...active, status: 'submitted', submittedAt: summary.timestamp, score, passed, count: history.length };
    tx.set(ref, submitted);
    writeModulePart(tx, progress, module, 'minitests', next);
    return { attempt: attemptView(submitted, status !== 'in_progress'), minitests: next };
  });
}

async function resetMinitests({ db, studentId, module, slots }) {
  if (!validModule(module) || !Array.isArray(slots) || slots.length > 10 || slots.some(slot => !validSlot(slot))) {
    throw new HttpsError('invalid-argument', 'Bài kiểm tra không hợp lệ.');
  }
  const ref = db.doc(`pcap_progress/${studentId}`);
  return db.runTransaction(async tx => {
    const minitests = (await tx.get(ref)).data()?.verifiedModules?.[module]?.minitests || {};
    const locked = [...new Set(slots)].filter(slot => minitests[slot]?.status === 'failed_locked');
    if (!locked.length) return { count: 0 };
    for (const slot of locked) minitests[slot] = { status: 'not_started', attempts: [] };
    writeModulePart(tx, ref, module, 'minitests', minitests);
    return { count: locked.length };
  });
}

module.exports = { correctAnswer, questionRow, isPracticeQuestion, runAssessment, resetMinitests };

const { randomInt } = require('node:crypto');
const { HttpsError } = require('firebase-functions/v2/https');

const DURATION_MS = 65 * 60 * 1000;
const choices = ['A', 'B', 'C', 'D', 'E'];

function shuffled(questions) {
  const ordered = questions.slice();
  for (let index = ordered.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [ordered[index], ordered[other]] = [ordered[other], ordered[index]];
  }
  return ordered;
}

function attemptView(id, attempt) {
  const submitted = attempt.status === 'submitted';
  return {
    id, examNumber: attempt.examNumber, paperKey: attempt.paperKey,
    status: attempt.status, deadlineAt: attempt.deadlineAt, serverNow: Date.now(),
    revision: attempt.revision, answers: attempt.answers, flagged: attempt.flagged,
    questionIndex: attempt.questionIndex,
    questions: submitted ? attempt.questions : attempt.questions.map(({ correctAnswer, explanation, ...question }) => question),
    ...(submitted ? { score: attempt.score, passed: attempt.passed } : {}),
  };
}

function readDraft(data, questions) {
  const byKey = new Map(questions.map(question => [question.key, question]));
  const { answers, flagged, questionIndex } = data;
  if (!answers || typeof answers !== 'object' || Array.isArray(answers) || Object.keys(answers).length > questions.length
    || !Array.isArray(flagged) || flagged.length > questions.length || flagged.some(key => !byKey.has(key))
    || !Number.isInteger(questionIndex) || questionIndex < 0 || questionIndex >= questions.length) {
    throw new HttpsError('invalid-argument', 'Tiến độ bài thi không hợp lệ.');
  }
  for (const [key, answer] of Object.entries(answers)) {
    if (!choices.includes(answer) || !byKey.get(key)?.['option' + answer]) {
      throw new HttpsError('invalid-argument', 'Đáp án không hợp lệ.');
    }
  }
  return { answers, flagged: [...new Set(flagged)], questionIndex };
}

async function runMockAttempt({ db, uid, mode, data, loadPaper }) {
  const owner = db.collection('pcap_mock_attempts').doc(uid);
  const attempts = owner.collection('attempts');
  const progress = db.collection('pcap_progress').doc(uid);

  if (mode === 'mockReview') {
    if (typeof data.attemptId !== 'string' || !/^[a-zA-Z0-9]{20}$/.test(data.attemptId)) {
      throw new HttpsError('invalid-argument', 'Lượt thi không hợp lệ.');
    }
    const snapshot = await attempts.doc(data.attemptId).get();
    if (snapshot.data()?.status !== 'submitted') throw new HttpsError('not-found', 'Không tìm thấy kết quả.');
    return { attempt: attemptView(snapshot.id, snapshot.data()) };
  }

  // Avoid reloading question-bank rows when a start is just a retry or a resume.
  let paper = null;
  if (mode === 'mockStart') {
    const pointer = (await owner.get()).data()?.activeId;
    if (!pointer) paper = await loadPaper(data.paperKey);
  }
  const newAttempt = attempts.doc();
  const receivedAt = Date.now();
  const result = await db.runTransaction(async transaction => {
    const activeId = (await transaction.get(owner)).data()?.activeId;
    const requestedId = ['mockSave', 'mockSubmit', 'mockResume'].includes(mode) ? data.attemptId : null;
    if (requestedId != null && (typeof requestedId !== 'string' || !/^[a-zA-Z0-9]{20}$/.test(requestedId))) {
      throw new HttpsError('invalid-argument', 'Lượt thi không hợp lệ.');
    }
    const id = requestedId || activeId;
    const ref = id ? attempts.doc(id) : newAttempt;
    const attempt = id && (await transaction.get(ref)).data();
    if (!attempt) {
      if (requestedId != null) throw new HttpsError('not-found', 'Không tìm thấy lượt đang làm.');
      if (mode !== 'mockStart' || !paper) return null;
      const started = {
        ...paper, questions: shuffled(paper.questions), status: 'active',
        deadlineAt: Date.now() + DURATION_MS, revision: 0, answers: {}, flagged: [], questionIndex: 0,
      };
      transaction.set(ref, started);
      transaction.set(owner, { activeId: ref.id }, { merge: true });
      return { id: ref.id, attempt: started };
    }
    if (attempt.status === 'submitted') return { id, attempt };
    const expired = receivedAt >= attempt.deadlineAt;
    if (!expired && (mode === 'mockSave' || mode === 'mockSubmit')) {
      if (data.revision !== attempt.revision) return { id, attempt, conflict: true };
      const draft = { ...readDraft(data, attempt.questions), revision: attempt.revision + 1 };
      Object.assign(attempt, draft);
      if (mode === 'mockSave') {
        transaction.update(ref, draft);
        return { id, attempt };
      }
    }
    if (expired || mode === 'mockSubmit') {
      const timestamp = expired ? attempt.deadlineAt : Date.now();
      const correct = attempt.questions.filter(question => attempt.answers[question.key] === question.correctAnswer).length;
      const score = Math.round(correct * 100 / attempt.questions.length);
      const passed = score >= 70;
      const record = (await transaction.get(progress)).data() || {};
      const previous = record.mockExam?.attempts || [];
      const summary = { attemptId: id, examNumber: attempt.examNumber, score, passed, timestamp };
      summary.elapsedSec = Math.max(0, Math.round((timestamp - attempt.deadlineAt + DURATION_MS) / 1000));
      const date = require('./pcapStudy').vnDay(timestamp);
      const dates = [...new Set([...(record.activity?.dates || []), date])];
      const badges = [...(record.badges || [])];
      for (const badge of score >= 90 ? ['first_mock', 'mock_ace'] : ['first_mock']) {
        if (!badges.some(entry => entry.id === badge)) badges.push({ id: badge, earnedAt: timestamp });
      }
      transaction.set(progress, { mockExam: { attempts: [...previous, summary] }, activity: { dates }, badges }, { merge: true });
      Object.assign(attempt, { status: 'submitted', score, passed, timestamp });
      transaction.set(ref, attempt);
      if (activeId === id) transaction.set(owner, { activeId: null }, { merge: true });
    }
    return { id, attempt };
  });
  return result ? { attempt: attemptView(result.id, result.attempt), conflict: !!result.conflict } : { attempt: null };
}

module.exports = { runMockAttempt };

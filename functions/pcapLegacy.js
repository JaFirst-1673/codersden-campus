const { HttpsError } = require('firebase-functions/v2/https');
const { FieldPath } = require('firebase-admin/firestore');
const { correctAnswer } = require('./pcapAssessments');

function candidates(progress, module) {
  const tests = progress.verifiedModules?.[module]?.minitests || {};
  const best = new Map();
  for (const row of progress.legacyMinitests?.[module] || []) {
    const { slot, score, passed } = row;
    if (
      !Number.isInteger(slot) ||
      slot < 1 ||
      slot > 10 ||
      passed !== true ||
      !Number.isFinite(score) ||
      score < 70 ||
      score > 100 ||
      tests[slot]?.status === 'passed' ||
      tests[slot]?.activeId
    )
      continue;
    if (!best.has(slot) || best.get(slot).score < score) best.set(slot, row);
  }
  return best;
}

// The session collection is server-only. A summary score alone never proves a pass.
function matches(session, module, row) {
  if (
    !session ||
    session.status !== 'submitted' ||
    session.module !== module ||
    session.slot !== row.slot ||
    session.passed !== true ||
    session.score !== row.score
  )
    return false;
  if (row.attemptId ? session.id !== row.attemptId : !(row.timestamp > 0 && session.submittedAt === row.timestamp))
    return false;
  const questions = session.questions;
  if (
    !Array.isArray(questions) ||
    questions.length !== 20 ||
    new Set(questions.map((q) => q.key)).size !== 20 ||
    !session.answers
  )
    return false;
  try {
    return (
      questions.every((q) => q.key && q.correctAnswer) &&
      questions.filter((q) => correctAnswer(session.answers[q.key], q)).length * 5 === row.score
    );
  } catch {
    return false;
  }
}

async function reconcile(db, uid, studentId, data) {
  const { module, mode, slots } = data;
  const manual = mode === 'miniRecognize';
  if (
    !Number.isInteger(module) ||
    module < 1 ||
    module > 5 ||
    (manual &&
      (!Array.isArray(slots) ||
        !slots.length ||
        slots.length > 10 ||
        new Set(slots).size !== slots.length ||
        slots.some((n) => !Number.isInteger(n) || n < 1 || n > 10)))
  ) {
    throw new HttpsError('invalid-argument', 'Chọn học phần và các đề cần duyệt.');
  }
  const ref = db.doc('pcap_progress/' + studentId);
  return db.runTransaction(async (tx) => {
    const p = (await tx.get(ref)).data() || {};
    const pending = candidates(p, module);
    if (manual && slots.some((slot) => !pending.has(slot)))
      throw new HttpsError('failed-precondition', 'Danh sách đã thay đổi hoặc có bài đang làm. Hãy kiểm tra lại.');
    if (!pending.size) return { count: 0 };
    const tests = { ...p.verifiedModules?.[module]?.minitests };
    const sessions = manual
      ? []
      : (
          await tx.get(db.collection('pcapMiniSessions/' + studentId + '/attempts').where('module', '==', module))
        ).docs.map((d) => ({ ...d.data(), id: d.id }));
    const accepted = [];
    for (const [slot, best] of pending) {
      if (manual && !slots.includes(slot)) continue;
      let row = best;
      let session;
      if (!manual) {
        const rows = p.legacyMinitests[module].filter(a => a.slot === slot && a.passed === true &&
          Number.isFinite(a.score) && a.score >= 70 && a.score <= 100).sort((a,b)=>b.score-a.score);
        row = rows.find(a => {
          session = sessions.find(s => matches(s, module, a));
          return Boolean(session);
        });
        if (!row) continue;
      }
      const recognition = {
        source: manual ? 'admin' : 'session',
        score: row.score,
        timestamp: row.timestamp ?? null,
        attemptIdx: row.attemptIdx ?? null,
        recognizedAt: Date.now(),
        sessionId: session?.id || null,
      };
      tests[slot] = { attempts: [], ...tests[slot], status: 'passed', recognition };
      accepted.push({ slot, ...recognition });
    }
    if (accepted.length) {
      tx.update(ref, new FieldPath('verifiedModules', String(module), 'minitests'), tests);
      tx.create(ref.collection('recognitions').doc(), { module, actor: uid, accepted });
    }
    return { count: accepted.length };
  });
}
module.exports = { candidates, matches, reconcile };

const { examClosesAt, submissionGrace } = require('./examSchedule');

async function answerReleaseAt(db, tx, examId, exam, now) {
  const closesAt = examClosesAt(exam);
  const duration = Number(exam.durationMinutes) * 60000;
  // A missing admission cutoff does not establish a final exam deadline.
  if (!Number.isFinite(closesAt) || !Number.isFinite(duration) || duration <= 0) return null;
  const baseDeadline = closesAt + duration + submissionGrace;
  if (baseDeadline > now) return baseDeadline;
  const controls = await tx.get(db.collection(`examMonitoring/${examId}/controls`).select('extraTimeSeconds'));
  const maxExtension = controls.docs.reduce((max, control) => {
    const seconds = Number(control.data().extraTimeSeconds);
    return Number.isFinite(seconds) ? Math.max(max, seconds) : max;
  }, 0);
  return baseDeadline + maxExtension * 1000;
}

module.exports = { answerReleaseAt };

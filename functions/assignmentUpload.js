const { randomInt } = require('node:crypto');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { id } = require('./proctoring/policy');
const { isWorkLearner } = require('./workAudience');
const { hasWorkSchedule, timeMillis } = require('./examSchedule');

const maxBytes = 100 * 1024 * 1024;
const grantDuration = 15 * 60 * 1000;

exports.authorizeAssignmentUpload = onCall({ enforceAppCheck: true }, async request => {
  const { db, uid } = await requireAccount(request, ['student']);
  const assignmentId = id(request.data?.assignmentId);
  const { name, bytes } = request.data;
  if (typeof name !== 'string' || Buffer.byteLength(name) > 240 || /[\/\\\p{Cc}\p{Bidi_Control}]/u.test(name) ||
      !/\.(zip|rar|docx?|pptx?|pdf|xlsx?)$/i.test(name) ||
      !Number.isInteger(bytes) || bytes < 1 || bytes > maxBytes) {
    throw new HttpsError('invalid-argument', 'Tệp bài tập không hợp lệ hoặc vượt 100 MB.');
  }

  const fileName = `${Date.now()}${randomInt(1_000_000_000, 10_000_000_000)}_${name}`;
  const grant = db.doc(`assignmentUploadGrants/${uid}/assignments/${assignmentId}`);
  await db.runTransaction(async tx => {
    const [assignment, submission] = await tx.getAll(
      db.doc(`assignments/${assignmentId}`), db.doc(`submissions/${assignmentId}_${uid}`)
    );
    const work = assignment.data();
    const attempt = submission.data();
    const classroom = work?.classId ? (await tx.get(db.doc(`classes/${id(work.classId)}`))).data() : null;
    if (!work || !isWorkLearner(work, classroom, uid)) {
      throw new HttpsError('permission-denied', 'Bài tập không được giao cho bạn.');
    }
    const now = Date.now();
    const deadline = timeMillis(attempt?.status === 'returned' ? attempt.resubmitBy : work.closesAt);
    if (typeof work.assignmentFormat !== 'string' || !work.assignmentFormat.includes('file_upload') ||
        !hasWorkSchedule(work) ||
        !(timeMillis(work.opensAt) <= now && now < deadline) ||
        (attempt && !['draft', 'returned'].includes(attempt.status))) {
      throw new HttpsError('failed-precondition', 'Bài tập hiện không nhận tệp bài nộp.');
    }
    tx.set(grant, { fileName, bytes, expiresAt: new Date(Math.min(deadline, now + grantDuration)) });
  });
  return { path: `assignment_submissions/${assignmentId}/${uid}/${fileName}` };
});

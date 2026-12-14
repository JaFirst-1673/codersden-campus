const { randomInt } = require('node:crypto');
const { HttpsError, onCall } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { canAttend, canMonitor, roles, id } = require('./proctoring/policy');
const { resolveExamVariant } = require('./examVariants');
const { attemptDeadline, examOpensAt, hasWorkSchedule, submissionGrace } = require('./examSchedule');

const grantLifetime = 15 * 60 * 1000;
const maxExamBytes = 100 * 1024 * 1024;
const maxCapstoneBytes = 500 * 1024 * 1024;

exports.authorizeProtectedSubmissionUpload = onCall({ enforceAppCheck: true }, async request => {
  const { db, uid, user } = await requireAccount(request, ['student','teacher','admin']);
  const { kind, workId: inputId, targetStudentId, name, bytes } = request.data || {};
  if (!['exam','capstone'].includes(kind)) throw new HttpsError('invalid-argument', 'Loại bài nộp không hợp lệ.');
  const isExam = kind === 'exam';
  const workId = id(inputId);
  const ownerId = isExam || targetStudentId == null ? uid : id(targetStudentId);
  const accountRoles = roles(user);
  if ((isExam && !accountRoles.includes('student')) ||
      (ownerId !== uid && !accountRoles.some(role => role === 'teacher' || role === 'admin'))) {
    throw new HttpsError('permission-denied', 'Bạn không có quyền tải tệp cho học viên này.');
  }
  if (typeof name !== 'string' || Buffer.byteLength(name) > 240 || /[\/\\\p{Cc}\p{Bidi_Control}]/u.test(name) ||
      !/\.(zip|rar|7z|gz|tar)$/i.test(name) || !Number.isInteger(bytes) ||
      bytes < 1 || bytes > (isExam ? maxExamBytes : maxCapstoneBytes)) {
    throw new HttpsError('invalid-argument', 'Tệp nén không hợp lệ hoặc vượt quá dung lượng cho phép.');
  }
  const workCollection = isExam ? 'exams' : 'capstone_projects';
  const fileName = `${Date.now()}${randomInt(1_000_000_000, 10_000_000_000)}_${name}`;
  const now = Date.now();
  const grant = db.doc(`protectedUploadGrants/${ownerId}/${isExam ? 'exams' : 'capstones'}/${workId}`);
  await db.runTransaction(async tx => {
    const work = (await tx.get(db.doc(`${workCollection}/${workId}`))).data();
    if (!work) throw new HttpsError('permission-denied', 'Không có quyền nộp tệp cho mục này.');
    const classroom = work.classId ? (await tx.get(db.doc(`classes/${id(work.classId)}`))).data() : null;
    let expiresAt = now + grantLifetime;

    if (isExam) {
      if (!canAttend(uid, user, work, classroom)) throw new HttpsError('permission-denied', 'Bài thi không được giao cho bạn.');
      const [resultSnap, control] = await tx.getAll(
        db.doc(`examResults/${workId}_${uid}`),
        db.doc(`examMonitoring/${workId}/controls/${uid}`),
      );
      const result = resultSnap.data();
      const paper = resolveExamVariant(work, result || {});
      const format = paper.examFormat || '';
      const limit = attemptDeadline(paper, result || {}, control.data()) + submissionGrace;
      if (!hasWorkSchedule(work) || examOpensAt(work) > now || result?.status !== 'in_progress' ||
          result.submissionState === 'pending' || !(now < limit) ||
          (!format.includes('file_upload') && !format.includes('file_link'))) {
        throw new HttpsError('failed-precondition', 'Bài thi hiện không nhận tệp bài nộp.');
      }
      if (format.includes('file_upload') && !format.includes('file_link') && !/\.zip$/i.test(name)) {
        throw new HttpsError('invalid-argument', 'Bài thi chỉ nhận tệp ZIP.');
      }
      expiresAt = Math.min(expiresAt, limit);
    } else {
      const teacher = canMonitor(uid, user, work, classroom);
      if (!classroom?.studentIds?.includes(ownerId) ||
          (!teacher && (ownerId !== uid || !accountRoles.includes('student')))) {
        throw new HttpsError('permission-denied', 'Bạn không có quyền nộp tệp cho đồ án này.');
      }
      if (!teacher && work.type === 'GROUP') {
        const { assertGroupSubmit } = require('./capstonePermission');
        assertGroupSubmit(work, uid, false);
        const rows = await tx.get(db.collection('capstone_submissions').where('projectId', '==', workId).select('memberIds'));
        assertGroupSubmit(work, uid, rows.docs.some(row => row.data().memberIds?.includes(uid)));
      }
      if (!work.submissionTypes?.includes('zipFile') || (!teacher && work.status === 'completed')) {
        throw new HttpsError('failed-precondition', 'Đồ án hiện không nhận tệp nén.');
      }
    }
    tx.set(grant, { actorId: uid, fileName, bytes, expiresAt: new Date(expiresAt) });
  });

  return { path: `${kind}_submissions/${workId}/${ownerId}/${fileName}` };
});

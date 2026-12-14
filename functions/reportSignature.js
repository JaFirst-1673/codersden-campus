const { autoConfirmed } = require('./reportConfirmation');
const { FieldValue } = require('firebase-admin/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { id, roles } = require('./proctoring/policy');

const reportVersion = report => report?.publicationVersion
  || String(report?.lastUpdated?.toMillis?.() ?? 'legacy');

async function saveReportSignature(db, uid, lessonId, version) {
  const lessonRef = db.doc(`lessons/${lessonId}`);
  const receiptRef = db.doc(`learnerReportSignatures/${uid}/items/${lessonId}`);
  return db.runTransaction(async transaction => {
    const [lessonSnapshot, userSnapshot, receiptSnapshot] = await transaction.getAll(
      lessonRef, db.doc(`users/${uid}`), receiptRef,
    );
    const lesson = lessonSnapshot.data();
    const user = userSnapshot.data();
    const report = lesson?.periodicStudentReports?.[uid];
    if (!lesson?.classId || report?.isPublished !== true) {
      throw new HttpsError('failed-precondition', 'Báo cáo chưa được công bố hoặc đã được thu hồi.');
    }
    const classroom = (await transaction.get(db.doc(`classes/${lesson.classId}`))).data();
    const studentRoles = roles(user || {});
    if (!studentRoles.includes('student') || studentRoles.some(role => ['parent', 'admin', 'teacher', 'coordinator'].includes(role))
        || !classroom?.studentIds?.includes(uid)) {
      throw new HttpsError('permission-denied', 'Chỉ học sinh của báo cáo này mới có thể xác nhận.');
    }
    if (reportVersion(report) !== version) {
      throw new HttpsError('failed-precondition', 'Báo cáo vừa được cập nhật. Hãy mở lại để đọc và xác nhận phiên bản mới.');
    }
    if (autoConfirmed(report, lesson)) {
      throw new HttpsError('failed-precondition', 'Hệ thống đã tự xác nhận báo cáo này.');
    }
    const name = (user.displayName || user.name || '').trim();
    if (!name) throw new HttpsError('failed-precondition', 'Hãy cập nhật họ tên trong hồ sơ trước khi xác nhận.');
    const existing = receiptSnapshot.data();
    if (existing?.version === version) return;
    if (existing) {
      transaction.set(receiptRef.collection('previous').doc(), existing);
    }
    transaction.set(receiptRef, { version, name, signedAt: FieldValue.serverTimestamp() });
  });
}

exports.signLearnerReport = onCall(async request => {
  const { db, uid } = await requireAccount(request, ['student']);
  const lessonId = id(request.data?.lessonId, 'Kỳ báo cáo');
  const { version, confirmed } = request.data;
  if (confirmed !== true || typeof version !== 'string' || !/^[a-z0-9-]{1,64}$/i.test(version)) {
    throw new HttpsError('invalid-argument', 'Hãy đánh dấu vào ô xác nhận đã đọc báo cáo.');
  }
  await saveReportSignature(db, uid, lessonId, version);
  return { signed: true };
});
exports.saveReportSignature = saveReportSignature;
exports.reportVersion = reportVersion;

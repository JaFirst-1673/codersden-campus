const { getFirestore } = require('firebase-admin/firestore');
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { read, supportNotificationContext } = require('./notificationContext');

exports.notifySupportTeam = onDocumentWritten('risk_cases/{caseId}', async event => {
  const before = event.data?.before.data();
  const next = event.data?.after.data();
  if (!next) return;
  const sentRequest = !before && next.caseType === 'student_request';
  const newLog = before && next.progressLogs?.length > (before.progressLogs?.length || 0)
    ? next.progressLogs.at(-1) : null;
  if (!sentRequest && !newLog?.isStudentResponse) return;
  const db = getFirestore();
  const users = db.collection('users');
  const managerQueries = [
    users.where('roles', 'array-contains-any', ['admin']),
    users.where('role', 'array-contains-any', ['admin']),
    users.where('role', 'in', ['admin']),
  ];
  const recipients = next.responsibleId ? [next.responsibleId] :
    [...new Set((await Promise.all(managerQueries.map(query => query.get()))).flatMap(snapshot => snapshot.docs.map(doc => doc.id)))];
  if (!recipients.length) return;
  const student = next.studentName ? null : await read(db, 'users', next.studentId);
  const context = supportNotificationContext(next, student?.displayName || student?.name);
  if (!context.className) {
    const classroom = await read(db, 'classes', next.classId);
    context.className = String(classroom?.className || classroom?.name || '').slice(0, 240);
  }
  const title = sentRequest ? 'Yêu cầu hỗ trợ mới'
    : newLog.responderRole === 'parent' ? 'Phụ huynh đã phản hồi' : 'Học viên đã phản hồi';
  await Promise.all(recipients.map(async receiverId => {
    try {
      await db.collection('notifications').doc(`support_${event.id}_${receiverId}`).create({
        receiverId, title, type: 'student_request', context,
        relatedCaseId: next.caseId || event.params.caseId, caseDocId: event.params.caseId, isRead: false,
        createdAt: event.time ? new Date(event.time) : new Date(),
      });
    } catch (error) {
      if (error.code !== 6) throw error;
    }
  }));
});

const { HttpsError, onCall } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { id, roles } = require('./proctoring/policy');

exports.listStudentCertificates = onCall(async request => {
  const { db, user, uid } = await requireAccount(request);
  const studentId = id(request.data?.studentId, 'Học viên');
  const accountRoles = roles(user);
  const manager = accountRoles.includes('admin');
  const owner = uid === studentId || (accountRoles.includes('parent') && user.studentId === studentId);
  let classIds;
  if (!manager && !owner) {
    if (!accountRoles.includes('teacher')) throw denied();
    const classes = await db.collection('classes').where('studentIds', 'array-contains', studentId).get();
    classIds = new Set(classes.docs.filter(doc => {
      const room = doc.data();
      return room.teacherId === uid || room.teacherIds?.includes(uid);
    }).map(doc => doc.id));
    if (!classIds.size) throw denied();
  }
  const rows = await db.collection('certificates').where('studentId', '==', studentId).where('status', '==', 'active').get();
  const display = ['certCode', 'type', 'courseName', 'classId', 'moduleNumber', 'moduleName', 'hocPhan', 'completedAt', 'issuedAt', 'imageUrl', 'qrImageUrl', 'status'];
  return rows.docs.flatMap(doc => {
    const cert = doc.data();
    if (classIds && !classIds.has(cert.classId)) return [];
    return [{ id: doc.id, ...Object.fromEntries(display.filter(key => cert[key] !== undefined)
      .map(key => [key, cert[key]?.toDate?.().toISOString() ?? cert[key]])) }];
  });
});

function denied() {
  return new HttpsError('permission-denied', 'Bạn không có quyền xem chứng chỉ của học viên này.');
}

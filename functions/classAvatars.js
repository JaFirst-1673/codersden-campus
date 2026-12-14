const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { id, roles } = require('./proctoring/policy');

exports.readClassTeacherAvatars = onCall(async request => {
  const { db, uid, user } = await requireAccount(request);
  const classId = id(request.data?.classId, 'Lớp học');
  const classroom = (await db.doc(`classes/${classId}`).get()).data();
  const accountRoles = roles(user);
  const studentId = accountRoles.includes('student') ? uid
    : accountRoles.includes('parent') ? user.studentId : null;
  const staff = accountRoles.some(role => ['admin', 'teacher', 'coordinator'].includes(role));
  const enrolled = studentId && Array.isArray(classroom?.studentIds) && classroom.studentIds.includes(studentId);
  if (!classroom || (!staff && !enrolled)) {
    throw new HttpsError('permission-denied', 'Bạn không có quyền xem ảnh giáo viên của lớp này.');
  }
  const coTeachers = Array.isArray(classroom.teacherIds) ? classroom.teacherIds : [];
  const teacherIds = [...new Set([classroom.teacherId, ...coTeachers])]
    .filter(teacherId => typeof teacherId === 'string' && /^[\w-]{1,160}$/.test(teacherId)).slice(0, 30);
  if (!teacherIds.length) return {};
  const teachers = await db.getAll(...teacherIds.map(teacherId => db.doc(`users/${teacherId}`)), { fieldMask: ['photoURL', 'role', 'roles'] });
  return Object.fromEntries(teachers.flatMap(teacher => {
    const profile = teacher.data();
    if (!profile || !roles(profile).some(role => ['admin', 'teacher', 'coordinator'].includes(role))) return [];
    const { photoURL } = profile;
    return typeof photoURL === 'string' && photoURL ? [[teacher.id, photoURL]] : [];
  }));
});

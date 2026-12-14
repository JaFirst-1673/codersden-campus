const { getFirestore } = require('firebase-admin/firestore');
const { isStudentExempt, isClassClosed } = require('./studentPause');
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { recordAcademicWarning } = require('./academicSupportCases');

function scope(lesson) {
  return lesson?.status === 'completed' && lesson.classId && /^[1-9]\d*$/.test(String(lesson.hocPhan))
    ? [lesson.classId, String(lesson.hocPhan)] : null;
}

async function syncAttendanceWarnings(db, before, after, at) {
  const scopes = new Map();
  for (const [oldLesson, newLesson] of [[before, after], [after, before]]) {
    const target = scope(oldLesson);
    if (!target) continue;
    const key = JSON.stringify(target);
    const other = JSON.stringify(scope(newLesson)) === key ? newLesson.studentAttendance : null;
    const ids = scopes.get(key) || new Set();
    for (const [id, status] of Object.entries(oldLesson.studentAttendance || {})) {
      if (status === 'absent' && other?.[id] !== 'absent') ids.add(id);
    }
    if (ids.size) scopes.set(key, ids);
  }
  for (const [key, ids] of scopes) {
    const [classId, hocPhan] = JSON.parse(key);
    const lessons = db.collection('lessons').where('classId', '==', classId);
    const students = [...ids];
    for (let offset = 0; offset < students.length; offset += 8) {
      await Promise.all(students.slice(offset, offset + 8).map(id => db.runTransaction(async transaction => {
        const [snapshot, classSnapshot, profileSnapshot] = await Promise.all([
          transaction.get(lessons),
          transaction.get(db.collection('classes').doc(classId)),
          transaction.get(db.collection('users').doc(id)),
        ]);
        const classroom = classSnapshot.data();
        const profile = profileSnapshot.data();
        if (!classroom || !profile || classroom.attendanceRequired === false || isClassClosed(classroom)) return;
        const absenceCount = snapshot.docs.filter(doc => {
          const lesson = doc.data();
          return scope(lesson)?.[1] === hocPhan && lesson.studentAttendance?.[id] === 'absent'
            && !isStudentExempt(classroom, id, lesson);
        }).length;
        const actorId = classroom.teacherId || classroom.teacherIds?.[0] || null;
        const teacher = actorId ? (await transaction.get(db.collection('users').doc(actorId))).data() : null;
        await recordAcademicWarning(transaction, db, {
          kind: 'attendance', resourceId: key, resource: { classId, hocPhan }, classroom,
          student: { id, name: profile.displayName || profile.name || 'Học viên' },
          actorId: teacher ? actorId : null, actorName: teacher?.displayName || teacher?.name || 'Hệ thống',
          at, absenceCount,
        });
      })));
    }
  }
}

exports.recordAttendanceWarning = onDocumentWritten({ document: 'lessons/{lessonId}', retry: true }, event =>
  syncAttendanceWarnings(getFirestore(), event.data?.before.data(), event.data?.after.data(), new Date(event.time || Date.now())));
exports.syncAttendanceWarnings = syncAttendanceWarnings;

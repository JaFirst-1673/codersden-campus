const { id } = require('./proctoring/policy');

// Only load the publication metadata for the requested learner, never the whole class's reports.
async function reportLesson(db, lessonId, studentId) {
  const report = `periodicStudentReports.${id(studentId)}`;
  const [lesson] = await db.getAll(db.doc(`lessons/${id(lessonId)}`), {
    fieldMask: ['classId', 'hocPhan', `${report}.isPublished`, `${report}.publicationVersion`, `${report}.lastUpdated`],
  });
  return lesson.data();
}

async function reportClass(db, classId, includeStaff = false) {
  const [classroom] = await db.getAll(db.doc(`classes/${id(classId)}`), {
    fieldMask: includeStaff ? ['studentIds', 'teacherId', 'teacherIds'] : ['studentIds'],
  });
  return classroom.data();
}

function isMember(ids, uid) {
  return Array.isArray(ids) && ids.includes(uid);
}

module.exports = { reportLesson, reportClass, isMember };

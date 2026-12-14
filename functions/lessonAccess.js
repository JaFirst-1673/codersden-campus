const { getFirestore } = require('firebase-admin/firestore');
const { onDocumentWritten } = require('firebase-functions/v2/firestore');

const sharedFields = ['classId','subjectId','teacherId','hocPhan','buoi','date','startTime','endTime','scheduledDate','status','lessonTitle','title','lessonName','teacherName','meetingLink','meetingUrl','link','description'];
const privateFields = ['studentAttendance','studentScores','studentEvaluations','periodicStudentReports'];

function learnerLesson(lesson, uid) {
  const item = Object.fromEntries(sharedFields.filter(key => lesson[key] !== undefined).map(key => [key, lesson[key]]));
  if (Array.isArray(lesson.materialIds)) {
    item.materialIds = lesson.materialIds.filter(id => typeof id === 'string' && id && !id.includes('/'));
  }
  for (const field of privateFields) {
    if (!Object.hasOwn(lesson[field] || {}, uid)) continue;
    const value = lesson[field][uid];
    if (field === 'periodicStudentReports' && value?.isPublished !== true) continue;
    item[field] = { [uid]: value };
  }
  return item;
}

function lessonView(db, studentId, lessonId) {
  return db.collection('learnerLessons').doc(studentId).collection('items').doc(lessonId);
}

exports.learnerLesson = learnerLesson;
exports.lessonView = lessonView;

exports.syncLearnerLesson = onDocumentWritten('lessons/{lessonId}', async event => {
  const { lessonId } = event.params;
  const db = getFirestore();
  const previous = event.data?.before.data();
  const lessonRef = db.collection('lessons').doc(lessonId);
  await db.runTransaction(async tx => {
    const lesson = (await tx.get(lessonRef)).data();
    const oldClass = previous?.classId;
    const newClass = lesson?.classId;
    if (!oldClass && !newClass) return;
    const ids = [...new Set([oldClass, newClass].filter(Boolean))];
    const rosters = new Map(await Promise.all(ids.map(async id => [id,
      (await tx.get(db.collection('classes').doc(id))).data()?.studentIds || []])));
    const current = new Set(rosters.get(newClass) || []);
    for (const uid of rosters.get(oldClass) || []) if (!current.has(uid)) tx.delete(lessonView(db, uid, lessonId));
    for (const uid of current) tx.set(lessonView(db, uid, lessonId), learnerLesson(lesson, uid));
  });
});

exports.syncLearnerRoster = onDocumentWritten('classes/{classId}', async event => {
  const { classId } = event.params;
  const before = event.data?.before.data()?.studentIds || [];
  const after = event.data?.after.data()?.studentIds || [];
  const changed = [...new Set([...before.filter(id => !after.includes(id)), ...after.filter(id => !before.includes(id))])];
  if (!changed.length) return;
  const db = getFirestore();
  const lessons = await db.collection('lessons').where('classId', '==', classId).select('classId').get();
  await Promise.all(lessons.docs.map(lesson => db.runTransaction(async tx => {
    const classroom = (await tx.get(db.collection('classes').doc(classId))).data();
    const current = (await tx.get(lesson.ref)).data();
    if (current?.classId !== classId) return;
    for (const uid of changed) {
      const target = lessonView(db, uid, lesson.id);
      if (classroom?.studentIds?.includes(uid)) tx.set(target, learnerLesson(current, uid));
      else tx.delete(target);
    }
  })));
});

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');

const vietnamOffset = 7 * 60 * 60 * 1000;
const vietnamDay = date => new Date(date.getTime() + vietnamOffset).toISOString().slice(0, 10);

function timedRows(db, collection, field, since, until, fields) {
  const range = (start, end) => db.collection(collection).where(field, '>=', start)
    .where(field, '<', end).select(...fields).get();
  return Promise.all([range(since, until), range(since.toISOString(), until.toISOString())])
    .then(snapshots => snapshots.flatMap(snapshot => snapshot.docs.map(doc => doc.data())));
}

async function classIds(db, rows, collection, field) {
  const ids = [...new Set(rows.filter(row => !row.classId && typeof row[field] === 'string' && row[field] && !row[field].includes('/'))
    .map(row => row[field]))];
  const classes = new Map();
  for (let index = 0; index < ids.length; index += 200) {
    const refs = ids.slice(index, index + 200).map(key => db.collection(collection).doc(key));
    for (const record of await db.getAll(...refs, { fieldMask: ['classId'] })) classes.set(record.id, record.data()?.classId);
  }
  return classes;
}

exports.learningActivity = onCall(async request => {
  const { db } = await requireAccount(request, ['admin']);
  const { start, end } = request.data || {};
  const now = Date.now();
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= end || end > now + 60000 ||
    end - start > 366 * 24 * 60 * 60 * 1000) {
    throw new HttpsError('invalid-argument', 'Chọn khoảng thời gian tối đa 366 ngày.');
  }
  const since = new Date(start);
  const until = new Date(Math.min(end, now));
  const [lessons, assignments, exams] = await Promise.all([
    db.collection('lessons').where('date', '>=', vietnamDay(since)).where('date', '<=', vietnamDay(new Date(until.getTime() - 1)))
      .select('classId', 'studentAttendance', 'status').get(),
    timedRows(db, 'submissions', 'submittedAt', since, until, ['assignmentId', 'classId', 'status', 'studentId']),
    timedRows(db, 'examResults', 'startedAt', since, until, ['examId', 'classId', 'status', 'studentId']),
  ]);
  const submitted = assignments.filter(row => row.studentId && row.status !== 'draft');
  const attempted = exams.filter(row => row.studentId && ['in_progress', 'completed', 'graded'].includes(row.status));
  const [assignmentClass, examClass] = await Promise.all([
    classIds(db, submitted, 'assignments', 'assignmentId'), classIds(db, attempted, 'exams', 'examId'),
  ]);
  const buckets = new Map();
  const activeStudents = new Set();
  const bucket = classId => {
    const key = classId || '';
    if (!buckets.has(key)) buckets.set(key, { classId: key, attendance: 0, assignments: 0, examAttempts: 0, students: new Set() });
    return buckets.get(key);
  };
  const count = (classId, studentId, key) => {
    const row = bucket(classId);
    row[key] += 1;
    row.students.add(studentId);
    activeStudents.add(studentId);
  };
  for (const lesson of lessons.docs) {
    const row = lesson.data();
    if (row.status !== 'completed') continue;
    for (const [studentId, status] of Object.entries(row.studentAttendance || {})) {
      if (['present', 'late'].includes(status)) count(row.classId, studentId, 'attendance');
    }
  }
  for (const row of submitted) count(row.classId || assignmentClass.get(row.assignmentId), row.studentId, 'assignments');
  for (const row of attempted) count(row.classId || examClass.get(row.examId), row.studentId, 'examAttempts');
  return { activeStudents: activeStudents.size, classes: [...buckets.values()].map(row => ({ ...row, students: row.students.size })) };
});

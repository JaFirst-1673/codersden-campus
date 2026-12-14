const { scopedClass } = require('./assistantScope');
const { FieldValue } = require('firebase-admin/firestore');
const { HttpsError } = require('firebase-functions/v2/https');
const { id, roles } = require('./proctoring/policy');
const { coordinatorOnly } = require('./coordinatorAccess');
const { photoFields, visiblePhoto } = require('./profilePhoto');
const { isPathway, readClassInCredentials } = require('./classInAccount');
const { isClassClosed, isClassLessonPaused, isStudentEligible, studentPauseDate } = require('./studentPause');

const activeAssistant = account => coordinatorOnly(account) && account.status !== 'inactive';
const forbidden = () => new HttpsError('permission-denied', 'Bạn chưa được phân công điểm danh buổi này.');
const invalid = message => new HttpsError('invalid-argument', message);
const handoverText = (value, max) => {
  if (typeof value !== 'string' || value.trim().length > max) throw invalid('Nội dung bàn giao vượt độ dài cho phép.');
  return value.trim();
};
const statuses = new Set(['present', 'late', 'absent', 'with_permission']);
const statusOf = value => statuses.has(value) ? value : null;
const lessonDate = lesson => studentPauseDate(lesson.date ?? lesson.scheduledDate);
const canMark = (lesson, classroom) => Boolean(classroom) && classroom.attendanceRequired !== false && lessonDate(lesson) === studentPauseDate(new Date()) &&
  !['canceled', 'cancelled'].includes(lesson.status) && !isClassClosed(classroom) && !isClassLessonPaused(classroom, lesson);

function lessonView(row, classroom) {
  const lesson = row.data();
  return { id: row.id, className: classroom.className || classroom.name || lesson.classId,
    date: lessonDate(lesson), title: lesson.title || lesson.lessonTitle || 'Buổi học',
    module: Number(lesson.hocPhan) || null, session: Number(lesson.buoi) || null,
    startTime: lesson.startTime || '', endTime: lesson.endTime || '',
    open: canMark(lesson, classroom), canceled: ['canceled', 'cancelled'].includes(lesson.status),
    classIn: isPathway(classroom) };
}

async function assignAttendance(db, uid, data) {
  const plan = data.plan === undefined ? null : {
    content: handoverText(data.plan?.content, 3000),
    materials: handoverText(data.plan?.materials, 2000),
    reminders: handoverText(data.plan?.reminders, 2000),
  };
  const lessonRef = db.doc(`lessons/${id(data.lessonId, 'Buổi học')}`);
  const assistantId = data.assistantId === null ? null : id(data.assistantId, 'Teacher Assistant');
  const expected = data.expectedAssistantId == null ? data.expectedAssistantId : id(data.expectedAssistantId, 'Teacher Assistant hiện tại');
  return db.runTransaction(async tx => {
    const [actor, snapshot] = await tx.getAll(db.doc(`users/${uid}`), lessonRef);
    const lesson = snapshot.data();
    const accountRoles = roles(actor.data() || {});
    if (!lesson || !accountRoles.some(role => role === 'admin' || role === 'teacher')) throw forbidden();
    const classroom = (await tx.get(db.doc(`classes/${id(lesson.classId, 'Lớp học')}`))).data();
    if (!classroom || (!accountRoles.includes('admin') && classroom.teacherId !== uid && !classroom.teacherIds?.includes(uid))) {
      throw forbidden();
    }
    if (expected !== undefined && expected !== (lesson.attendanceDelegateId || null)) {
      throw new HttpsError('aborted', 'Phân công vừa thay đổi. Hãy mở lại buổi học.');
    }
    if (assistantId && classroom.attendanceRequired === false) {
      throw new HttpsError('failed-precondition', 'Lớp này không yêu cầu điểm danh.');
    }
    if (assistantId && assistantId !== lesson.attendanceDelegateId) {
      const assistant = (await tx.get(db.doc(`users/${assistantId}`))).data();
      if (!activeAssistant(assistant)) throw invalid('Chọn tài khoản Teacher Assistant đang hoạt động.');
      if (['canceled', 'cancelled'].includes(lesson.status) || lessonDate(lesson) < studentPauseDate(new Date())) {
        throw new HttpsError('failed-precondition', 'Chỉ phân công buổi chưa hủy từ hôm nay trở đi.');
      }
    }
    tx.update(lessonRef, { attendanceDelegateId: assistantId || FieldValue.delete(),
      attendanceAssignedBy: uid, attendanceAssignedAt: FieldValue.serverTimestamp(),
      ...(plan ? { attendanceHandoverPlan: plan } : {}) });
    return { ok: true };
  });
}

async function listAttendanceLessons(db, uid) {
  const rows = (await db.collection('lessons').where('attendanceDelegateId', '==', uid)
    .select('classId', 'date', 'scheduledDate', 'title', 'lessonTitle', 'hocPhan', 'buoi', 'startTime', 'endTime', 'status').get()).docs;
  const classIds = [...new Set(rows.map(row => row.data().classId).filter(Boolean))];
  if (!classIds.length) return { rows: [] };
  const classrooms = await db.getAll(...classIds.map(key => db.doc(`classes/${id(key, 'Lớp học')}`)),
    { fieldMask: ['className', 'name', 'type', 'batchType', 'attendanceRequired', 'attendancePause', 'attendancePauseHistory'] });
  const byId = new Map(classrooms.filter(row => row.exists).map(row => [row.id, row.data()]));
  return { rows: rows.filter(row => byId.has(row.data().classId)).map(row => lessonView(row, byId.get(row.data().classId)))
    .sort((a, b) => Number(b.open) - Number(a.open) || b.date.localeCompare(a.date) || a.startTime.localeCompare(b.startTime)) };
}

async function delegatedLesson(db, uid, reader, lessonRef) {
  const snapshot = await reader.get(lessonRef);
  const lesson = snapshot.data();
  if (lesson?.attendanceDelegateId !== uid) throw forbidden();
  const classroom = (await reader.get(db.doc(`classes/${id(lesson.classId, 'Lớp học')}`))).data();
  if (!classroom) throw forbidden();
  return { snapshot, lesson, classroom };
}

function eligibleIds(classroom, lesson) {
  return (classroom.studentIds || []).filter(uid => isStudentEligible(classroom, uid, lesson));
}

async function attendanceDetail(db, uid, data) {
  const ref = db.doc(`lessons/${id(data.lessonId, 'Buổi học')}`);
  const { snapshot, lesson, classroom } = await delegatedLesson(db, uid, { get: doc => doc.get() }, ref);
  const account = (await db.doc(`users/${uid}`).get()).data();
  if (!activeAssistant(account)) throw forbidden();
  const members = eligibleIds(scopedClass(account, classroom), lesson);
  const students = members.length ? await db.getAll(...members.map(key => db.doc(`users/${id(key, 'Học viên')}`)),
    { fieldMask: ['displayName', 'name', 'role', 'roles', 'status', ...photoFields] }) : [];
  return { lesson: lessonView(snapshot, classroom),
    handover: { plan: lesson.attendanceHandoverPlan || null,
      report: lesson.attendanceHandoverReport?.authorId === uid ? { covered: lesson.attendanceHandoverReport.covered, nextSteps: lesson.attendanceHandoverReport.nextSteps } : null,
      editable: canMark(lesson, classroom) || (lessonDate(lesson) < studentPauseDate(new Date()) &&
        !['canceled', 'cancelled'].includes(lesson.status) && !isClassLessonPaused(classroom, lesson)) },
    rows: students.filter(row => row.exists && roles(row.data()).includes('student')
    && row.data().status !== 'inactive').map(row => ({ id: row.id, name: row.data().displayName || row.data().name || 'Học viên',
    photoURL: visiblePhoto(row.data()), status: statusOf(lesson.studentAttendance?.[row.id]) })).sort((a, b) => a.name.localeCompare(b.name, 'vi')) };
}

async function attendanceClassIn(db, uid, data) {
  const ref = db.doc(`lessons/${id(data.lessonId, 'Buổi học')}`);
  return db.runTransaction(async transaction => {
    const account = (await transaction.get(db.doc(`users/${uid}`))).data();
    if (!activeAssistant(account)) throw forbidden();
    const { snapshot, lesson, classroom } = await delegatedLesson(db, uid, transaction, ref);
    const view = lessonView(snapshot, classroom);
    const state = !view.classIn ? 'unsupported' : !canMark(lesson, classroom) ? 'closed'
      : classroom.classInConfigured !== true ? 'unconfigured' : 'available';
    if (state !== 'available' || data.reveal !== true) return { lesson: view, state };
    const credentials = await readClassInCredentials(db, transaction, lesson.classId);
    return { lesson: view, state: credentials ? 'available' : 'unconfigured', account: credentials };
  });
}

async function saveAttendance(db, uid, data) {
  if (!Array.isArray(data.marks) || !data.marks.length || data.marks.length > 200) throw invalid('Chọn ít nhất một dòng điểm danh.');
  const marks = new Map();
  for (const row of data.marks) {
    const studentId = id(row?.studentId, 'Học viên');
    if (marks.has(studentId) || (row.status !== null && !statuses.has(row.status)) ||
        (row.previous !== null && !statuses.has(row.previous))) throw invalid('Trạng thái điểm danh không hợp lệ.');
    marks.set(studentId, row);
  }
  const ref = db.doc(`lessons/${id(data.lessonId, 'Buổi học')}`);
  return db.runTransaction(async tx => {
    const actor = (await tx.get(db.doc(`users/${uid}`))).data();
    if (!activeAssistant(actor)) throw forbidden();
    const { lesson, classroom } = await delegatedLesson(db, uid, tx, ref);
    if (classroom.attendanceRequired === false) throw new HttpsError('failed-precondition', 'Lớp này không yêu cầu điểm danh.');
    if (!canMark(lesson, classroom)) throw new HttpsError('failed-precondition', 'Chỉ điểm danh trong ngày học theo giờ Việt Nam.');
    const eligible = new Set(eligibleIds(scopedClass(actor, classroom), lesson));
    if ([...marks.keys()].some(id => !eligible.has(id))) throw forbidden();
    const students = await tx.getAll(...[...marks.keys()].map(key => db.doc(`users/${key}`)));
    if (students.some(row => !row.exists || !roles(row.data()).includes('student') || row.data().status === 'inactive')) throw forbidden();
    const attendance = { ...lesson.studentAttendance };
    for (const [studentId, mark] of marks) {
      const saved = statusOf(attendance[studentId]);
      if (saved !== mark.previous && saved !== mark.status) {
        throw new HttpsError('aborted', 'Điểm danh vừa thay đổi. Hãy tải lại buổi học rồi lưu lại.');
      }
      if (mark.status === null) delete attendance[studentId];
      else attendance[studentId] = mark.status;
    }
    tx.update(ref, { studentAttendance: attendance, attendanceTakenBy: uid, attendanceTakenAt: FieldValue.serverTimestamp(),
      ...(lesson.status !== 'completed' && Object.values(attendance).some(statusOf)
        ? { status: 'completed', completedAt: lesson.completedAt || FieldValue.serverTimestamp() } : {}) });
    return { ok: true };
  });
}

async function saveHandover(db, uid, data) {
  const ref = db.doc(`lessons/${id(data.lessonId, 'Buổi học')}`);
  const covered = handoverText(data.covered, 3000);
  const nextSteps = handoverText(data.nextSteps, 2000);
  if (!covered) throw invalid('Nhập nội dung đã dạy.');
  return db.runTransaction(async tx => {
    const actor = (await tx.get(db.doc(`users/${uid}`))).data();
    if (!activeAssistant(actor)) throw forbidden();
    const { lesson, classroom } = await delegatedLesson(db, uid, tx, ref);
    if (!lessonDate(lesson) || lessonDate(lesson) > studentPauseDate(new Date()) ||
      ['canceled', 'cancelled'].includes(lesson.status) || isClassLessonPaused(classroom, lesson)) {
      throw new HttpsError('failed-precondition', 'Có thể ghi bàn giao từ ngày dạy của buổi còn hiệu lực.');
    }
    tx.update(ref, { attendanceHandoverReport: { covered, nextSteps, authorId: uid, authorName: actor.displayName || actor.name || '',
      submittedAt: FieldValue.serverTimestamp() } });
    return { ok: true };
  });
}

module.exports = { assignAttendance, listAttendanceLessons, attendanceDetail, attendanceClassIn, saveAttendance, saveHandover, activeAssistant };

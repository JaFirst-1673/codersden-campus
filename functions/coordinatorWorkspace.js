const { assistantObservation } = require('./proctoring/assistantObserver');
const { scopedClass } = require('./assistantScope');
const { classFollowUp } = require('./classFollowUp');
const { randomUUID, createHash } = require('node:crypto');
const { FieldValue } = require('firebase-admin/firestore');
const { HttpsError, onCall } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { assignAttendance, listAttendanceLessons, attendanceDetail, attendanceClassIn, saveAttendance, saveHandover, activeAssistant } = require('./delegatedAttendance');
const { normalizeNotificationEmail } = require('./notificationEmail');
const { id, roles } = require('./proctoring/policy');
const { resetManagedPassword } = require('./managedPasswordReset');
const { gmailUser, gmailAppPassword } = require('./secrets');
const { photoFields, visiblePhoto } = require('./profilePhoto');

const text = (value, max = 500) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const nameOf = data => text(data?.displayName) || text(data?.name);
const list = value => Array.isArray(value) ? value : [];
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(value);
const forbidden = () => new HttpsError('permission-denied', 'Bạn không được phân công xử lý mục này.');
const invalid = message => new HttpsError('invalid-argument', message);
const millis = value => (value?.toMillis?.() ?? (typeof value === 'number' ? value : Date.parse(value))) || null;
const roleHas = (data, role) => roles(data || {}).includes(role);
const isStudentAccount = data => roleHas(data, 'student')
  && !roles(data).some(role => ['admin', 'teacher', 'coordinator'].includes(role));
const caseStatuses = { new_request: 'Mới', in_progress: 'Đang xử lý', done: 'Hoàn thành', rejected: 'Từ chối' };
const enabledCoordinator = activeAssistant;
const certStatuses = ['pending', 'approved', 'rejected'];
const adminActions = ['setProctors', 'certificateQueue', 'certificateReview'];
const pcapModuleNames = ['Modules and Packages', 'Exceptions', 'Strings', 'Object-Oriented Programming', 'Miscellaneous'];

function classScope(account, classId) {
  if (!list(account.coordinatorClassIds).includes(classId)) throw forbidden();
}

async function classroomFor(db, user, rawId) {
  const classId = id(rawId, 'Lớp học');
  classScope(user, classId);
  const snapshot = await db.doc(`classes/${classId}`).get();
  if (!snapshot.exists) throw forbidden();
  return scopedClass(user, { ...snapshot.data(), classId });
}

async function records(db, path, ids, fields) {
  const unique = [...new Set(list(ids).filter(validId))];
  if (!unique.length) return [];
  return (await db.getAll(...unique.map(key => db.doc(`${path}/${key}`)), { fieldMask: fields })).filter(row => row.exists);
}

function plainText(value, max = 16000) {
  return text(value, max).replace(/<\/(?:p|div|li|h[1-6])\s*>|<br\s*\/?\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/g, entity => ({
      '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'", '&nbsp;': ' ',
    })[entity]).trim();
}

async function roster(db, classroom, extraFields = []) {
  return (await records(db, 'users', classroom.studentIds, ['displayName', 'name', 'studentCode', 'email', 'personalEmail', 'role', 'roles', ...extraFields]))
    .filter(row => roleHas(row.data(), 'student'));
}

async function directory(db, classroom) {
  const students = await roster(db, classroom, photoFields);
  return students.filter(row => isStudentAccount(row.data())).map(row => ({
    id: row.id, name: nameOf(row.data()), role: 'student', email: text(row.data().email), photoURL: visiblePhoto(row.data()),
    canReset: Boolean(normalizeNotificationEmail(row.data().personalEmail)),
  }));
}

async function classProfile(db, classroom) {
  const [subjects, staff] = await Promise.all([
    records(db, 'subjects', [classroom.subjectId], ['subjectName', 'name']),
    records(db, 'users', [classroom.teacherId, ...list(classroom.teacherIds)], ['displayName', 'name']),
  ]);
  const subject = subjects[0]?.data();
  const timetable = classroom.timetable;
  return {
    name: text(classroom.className || classroom.name),
    classroom: {
      type: text(classroom.type || classroom.batchType), deliveryMode: text(classroom.deliveryMode), location: text(classroom.location),
      startHocPhan: Number(classroom.startHocPhan) || null,
      startDate: millis(classroom.startDate), expectedEndDate: millis(classroom.expectedEndDate),
      timetable: { day: text(timetable?.day), startTime: text(timetable?.startTime), endTime: text(timetable?.endTime) },
    },
    studentCount: list(classroom.studentIds).length,
    subjectName: text(subject?.subjectName || subject?.name || classroom.subjectName),
    teachers: staff.map(row => ({ displayName: nameOf(row.data()) })).filter(row => row.displayName),
  };
}

async function workList(db, collection, classId) {
  const snapshot = await db.collection(collection).where('classId', '==', classId)
    .select('title', 'name', 'hocPhan', 'dueDate', 'opensAt', 'closesAt', 'totalPoints', 'proctorIds').get();
  return snapshot.docs.map(row => ({ id: row.id, ...row.data() }));
}

function workOption(row) {
  return { id: row.id, title: text(row.title) || text(row.name) || 'Chưa đặt tên',
    module: Number(row.hocPhan) || null, date: millis(row.opensAt || row.dueDate),
    maxScore: Number.isFinite(row.totalPoints) ? row.totalPoints : null };
}

const moduleOf = value => Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
const modulesIn = rows => [...new Set(rows.map(row => row.module).filter(Boolean))].sort((a, b) => a - b);

async function loadResults(db, classroom, data, exams) {
  const workType = data.kind === 'exam' ? 'exam' : 'assignment';
  const assignments = workType === 'assignment';
  const allWorks = (assignments ? await workList(db, 'assignments', classroom.classId) : exams)
    .map(workOption).sort((a, b) => (b.date || 0) - (a.date || 0));
  const filteredModule = moduleOf(data.module);
  const modules = modulesIn(allWorks);
  const works = allWorks.filter(row => !filteredModule || row.module === filteredModule);
  const requested = data.workId ? allWorks.find(work => work.id === id(data.workId)) : null;
  if (data.workId && !requested) throw forbidden();
  const selected = works.includes(requested) ? requested : works[0];
  if (!selected) return { works, modules, rows: [] };
  const [students, results] = await Promise.all([
    roster(db, classroom),
    db.collection(assignments ? 'submissions' : 'examResults').where(assignments ? 'assignmentId' : 'examId', '==', selected.id)
      .select('studentId', 'userId', 'classId', 'status', 'grade', 'score', 'totalScore', 'submittedAt', 'submissionDate').get(),
  ]);
  const byStudent = new Map(results.docs.map(row => row.data())
    .filter(row => !row.classId || row.classId === classroom.classId)
    .sort((a, b) => (millis(a.submittedAt) || 0) - (millis(b.submittedAt) || 0))
    .map(row => [row.studentId || row.userId, row]));
  return { works, modules, selected: selected.id, rows: students.map(student => {
    const row = byStudent.get(student.id);
    const score = assignments ? row?.grade : row?.score ?? row?.totalScore;
    return { id: student.id, name: nameOf(student.data()), code: text(student.data().studentCode),
      status: text(row?.status, 50) || 'missing', score: Number.isFinite(score) ? score : null,
      submittedAt: millis(row?.submittedAt || row?.submissionDate) };
  }) };
}

async function reports(db, classroom, { reportId, module }) {
  const snapshot = await db.collection('lessons').where('classId', '==', classroom.classId)
    .select('hocPhan', 'buoi', 'date', 'periodicStudentReports').get();
  const members = new Set(list(classroom.studentIds));
  const available = snapshot.docs.map(row => ({
    id: row.id, ...row.data(), module: moduleOf(row.data().hocPhan), entries: Object.entries(row.data().periodicStudentReports || {})
      .filter(([studentId, report]) => members.has(studentId) && report && typeof report === 'object'),
  })).filter(row => row.entries.length).sort((a, b) => (millis(b.date) || 0) - (millis(a.date) || 0));
  const filteredModule = moduleOf(module);
  const filtered = available.filter(row => !filteredModule || row.module === filteredModule);
  const requested = reportId ? available.find(row => row.id === id(reportId)) : null;
  if (reportId && !requested) throw forbidden();
  const selected = filtered.includes(requested) ? requested : filtered[0];
  const students = selected
    ? new Map((await records(db, 'users', selected.entries.map(([uid]) => uid), ['displayName', 'name']))
      .map(row => [row.id, nameOf(row.data())])) : new Map();
  return {
    modules: modulesIn(available),
    options: filtered.map(row => ({ id: row.id, module: row.module, session: Number(row.buoi) || null, date: millis(row.date) })),
    selected: selected?.id || null,
    rows: (selected?.entries || []).map(([studentId, row]) => ({
      id: studentId, name: students.get(studentId) || 'Học viên', published: row.isPublished === true, review: plainText(row.reviewContent),
      learned: plainText(row.kienThucDaHoc), upcoming: plainText(row.kienThucSapHoc), updatedAt: millis(row.lastUpdated),
    })),
  };
}

function caseInClass(row, classroom) {
  const classId = row.classId || row.caseData?.classId;
  const className = text(row.className);
  return list(classroom.studentIds).includes(row.studentId)
    && (classId ? classId === classroom.classId : !className || className === (classroom.className || classroom.name));
}

function caseView(row) {
  const data = row.data();
  return {
    id: row.id, code: text(data.caseId), type: text(data.caseType), name: text(data.studentName), studentId: text(data.studentId),
    status: text(data.status), updatedAt: millis(data.updatedAt),
    details: Object.entries(data.caseData || {}).slice(0, 30).flatMap(([key, value]) =>
      typeof value === 'string' || typeof value === 'number' ? [{ key, value: plainText(String(value), 4000) }] : []),
    logs: list(data.progressLogs).slice(-100).map(log => ({ id: text(log.id), note: plainText(log.note, 4000),
      author: text(log.createdBy), date: millis(log.createdAt) })),
  };
}

async function selectedCases(db, uid, classroom, caseId) {
  if (caseId) {
    const row = await db.doc(`risk_cases/${id(caseId, 'Hồ sơ')}`).get();
    if (!row.exists || row.data().responsibleId !== uid || !caseInClass(row.data(), classroom)) throw forbidden();
    return { selected: caseView(row) };
  }
  const snapshot = await db.collection('risk_cases').where('responsibleId', '==', uid).get();
  return { rows: snapshot.docs.filter(row => caseInClass(row.data(), classroom)).map(row => {
    const { details, logs, ...summary } = caseView(row);
    return summary;
  }).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)) };
}

async function liveScope(tx, db, uid, classId) {
  const [account, classroom] = await tx.getAll(db.doc(`users/${uid}`), db.doc(`classes/${classId}`));
  if (!enabledCoordinator(account.data()) || !classroom.exists) throw forbidden();
  classScope(account.data(), classId);
  return { account: account.data(), classroom: scopedClass(account.data(), { ...classroom.data(), classId }) };
}

async function updateCase(db, uid, classroom, data) {
  const note = text(data.note, 2001);
  const status = data.status || null;
  if ((!note && !status) || note.length > 2000 || (status && !Object.hasOwn(caseStatuses, status))) {
    throw invalid('Nhập ghi chú tối đa 2.000 ký tự hoặc chọn trạng thái.');
  }
  const ref = db.doc(`risk_cases/${id(data.caseId, 'Hồ sơ')}`);
  return db.runTransaction(async tx => {
    const [{ account, classroom: latest }, record] = await Promise.all([liveScope(tx, db, uid, classroom.classId), tx.get(ref)]);
    if (!record.exists || record.data().responsibleId !== uid || !caseInClass(record.data(), latest)) throw forbidden();
    const row = record.data();
    const author = nameOf(account) || 'Teacher Assistant';
    const log = { id: randomUUID(), authorId: uid, createdBy: author, isTeacher: true,
      kind: note ? 'note' : 'status_change', note: note ? note.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]) : `Trạng thái: ${caseStatuses[status]}`,
      createdAt: new Date(), ...(note ? {} : { isSystemLog: true }) };
    tx.update(ref, { ...(status ? { status } : {}), progressLogs: FieldValue.arrayUnion(log), updatedAt: FieldValue.serverTimestamp() });
    if (note) tx.create(db.collection('notifications').doc(), { receiverId: row.studentId,
      title: 'Hồ sơ hỗ trợ có phản hồi mới', message: `${author} đã thêm ghi chú.`, type: 'student_request',
      caseDocId: record.id, link: '/student-care', isRead: false, createdAt: FieldValue.serverTimestamp() });
    return { ok: true };
  });
}

const certView = row => ({ id: row.id, studentId: text(row.data().studentId), name: text(row.data().studentName), type: text(row.data().type),
  code: text(row.data().certCode), course: text(row.data().courseName || row.data().moduleName),
  status: text(row.data().status), issuedAt: millis(row.data().issuedAt) });
const certRequestView = row => {
  const record = row.data();
  return { id: row.id, classId: text(record.classId), className: text(record.className), studentId: text(record.studentId),
    name: text(record.studentName), requestedBy: text(record.requestedByName), type: text(record.type),
    module: Number(record.moduleNumber) || null, status: text(record.status), note: text(record.note, 2000),
    decision: text(record.decision, 2000), certCode: text(record.certCode), date: millis(record.createdAt) };
};

async function certificateList(db, classroom, uid) {
  const students = await roster(db, classroom);
  const certificates = [];
  for (let index = 0; index < students.length; index += 30) {
    const snapshot = await db.collection('certificates').where('studentId', 'in', students.slice(index, index + 30).map(row => row.id))
      .select('studentId','studentName','classId','type','certCode','courseName','moduleName','status','issuedAt').get();
    certificates.push(...snapshot.docs.filter(row => !row.data().classId || row.data().classId === classroom.classId).map(certView));
  }
  const requests = await db.collection('coordinatorCertificateRequests').where('requesterId', '==', uid).get();
  return { students: students.map(row => ({ id: row.id, name: nameOf(row.data()) })), certificates,
    requests: requests.docs.filter(row => row.data().classId === classroom.classId && list(classroom.studentIds).includes(row.data().studentId)).map(certRequestView)
      .sort((a, b) => (b.date || 0) - (a.date || 0)) };
}

async function createCertificateRequest(db, uid, classroom, data) {
  const studentId = id(data.studentId, 'Học viên');
  const type = data.type;
  const moduleNumber = type === 'pcap_module' ? Number(data.moduleNumber) : null;
  const note = text(data.note, 2001);
  if (!['course', 'pcap_module'].includes(type) || (type === 'pcap_module' && ![1,2,3,4,5].includes(moduleNumber))
    || note.length > 2000) throw invalid('Loại chứng chỉ, học phần hoặc ghi chú không hợp lệ.');
  const key = createHash('sha256').update(JSON.stringify([classroom.classId, studentId, type, moduleNumber])).digest('hex');
  const ref = db.doc(`coordinatorCertificateRequests/${key}`);
  return db.runTransaction(async tx => {
    const [scope, student, existing] = await Promise.all([liveScope(tx, db, uid, classroom.classId),
      tx.get(db.doc(`users/${studentId}`)), tx.get(ref)]);
    if (!student.exists || !roleHas(student.data(), 'student') || !list(scope.classroom.studentIds).includes(studentId)) throw forbidden();
    if (existing.exists && existing.data().status !== 'rejected') {
      if (existing.data().requesterId === uid) return { ok: true };
      throw new HttpsError('already-exists', 'Học viên đã có yêu cầu cho chứng chỉ này.');
    }
    tx.set(ref, { classId: classroom.classId, className: text(scope.classroom.className || scope.classroom.name), studentId,
      studentName: nameOf(student.data()), requesterId: uid, requestedByName: nameOf(scope.account),
      type, moduleNumber, note, status: 'pending', createdAt: FieldValue.serverTimestamp() });
    return { ok: true };
  });
}

async function reviewCertificate(db, uid, data) {
  const ref = db.doc(`coordinatorCertificateRequests/${id(data.requestId)}`);
  const decision = text(data.note, 2001);
  if (!['approved', 'rejected'].includes(data.status) || decision.length > 2000 || (data.status === 'rejected' && !decision)) {
    throw invalid('Cần ghi lý do khi từ chối yêu cầu.');
  }
  return db.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) throw new HttpsError('not-found', 'Không tìm thấy yêu cầu.');
    const request = snapshot.data();
    if (request.status === data.status) return { ok: true, certCode: request.certCode || null };
    if (request.status !== 'pending') throw new HttpsError('failed-precondition', 'Yêu cầu đã được xử lý.');
    let certCode = null;
    if (data.status === 'approved') {
      const [student, classroom] = await tx.getAll(db.doc(`users/${request.studentId}`), db.doc(`classes/${request.classId}`));
      if (!roleHas(student.data(), 'student') || !list(classroom.data()?.studentIds).includes(request.studentId)) {
        throw new HttpsError('failed-precondition', 'Học viên hiện không thuộc lớp của yêu cầu.');
      }
      const course = request.type === 'course';
      certCode = `CERT-${course ? 'C' : 'P'}-${randomUUID().replace(/-/g, '').slice(0, 14).toUpperCase()}`;
      await require("./awardDesk").fromQueue(db,tx,uid, { certCode, studentId: request.studentId,
        studentName: nameOf(student.data()), type: request.type, classId: course ? request.classId : null,
        courseName: course ? text(classroom.data().className || classroom.data().name) : null, moduleNumber: request.moduleNumber,
        moduleName: course ? null : pcapModuleNames[request.moduleNumber - 1], status: 'active',
        createdManually: true, createdBy: uid, issuedAt: FieldValue.serverTimestamp(), completedAt: FieldValue.serverTimestamp(),
        imageUrl: null, qrImageUrl: null, coordinatorRequestId: ref.id });
    }
    tx.update(ref, { status: data.status, decision, reviewedBy: uid, reviewedAt: FieldValue.serverTimestamp(), certCode });
    return { ok: true, certCode };
  });
}

async function resetPassword(db, uid, classroom, rawId) {
  const target = id(rawId, 'Tài khoản');
  const ref = db.doc(`users/${target}`);
  return resetManagedPassword({
    db, ref, emailRequired: true,
    async authorize(tx, user) {
      const scope = await liveScope(tx, db, uid, classroom.classId);
      if (!isStudentAccount(user) || !list(scope.classroom.studentIds).includes(target)) throw forbidden();
    },
  });
}

async function assignProctors(db, data) {
  const examRef = db.doc(`exams/${id(data.examId, 'Ca thi')}`);
  if (!Array.isArray(data.proctorIds) || data.proctorIds.length > 50) throw invalid('Danh sách giám thị không hợp lệ.');
  const proctorIds = [...new Set(data.proctorIds.map(value => id(value, 'Giám thị')))];
  return db.runTransaction(async tx => {
    const exam = (await tx.get(examRef)).data();
    if (!exam) throw new HttpsError('not-found', 'Không tìm thấy ca thi.');
    if (proctorIds.length) {
      const users = await tx.getAll(...proctorIds.map(uid => db.doc(`users/${uid}`)));
      if (users.some(row => !enabledCoordinator(row.data()) || !list(row.data().coordinatorClassIds).includes(exam.classId))) {
        throw invalid('Chỉ chọn tài khoản Teacher Assistant đã được phân công lớp của ca thi.');
      }
    }
    tx.update(examRef, { proctorIds });
    return { ok: true };
  });
}

async function monitorSnapshot(db, uid, classroom, exam) {
  if (!exam || !list(exam.proctorIds).includes(uid)) throw forbidden();
  const members = new Set(list(classroom.studentIds));
  const root = db.doc(`examMonitoring/${exam.id}`);
  const [students, attempts, requests, events] = await Promise.all([
    roster(db, classroom),
    db.collection('examResults').where('examId', '==', exam.id).select('studentId','status','lastActiveAt','tabViolations','visibilityViolations','submissionState').get(),
    root.collection('requests').select('studentId', 'kind', 'status', 'text', 'createdAt', 'replies').get(),
    root.collection('events').orderBy('time', 'desc').limit(50).select('studentId', 'type', 'reason', 'time').get(),
  ]);
  const names = new Map(students.map(row => [row.id, nameOf(row.data())]));
  const byStudent = new Map(attempts.docs.map(row => [row.data().studentId,row.data()]));
  return { rows: students.map(row => {
    const attempt = byStudent.get(row.id);
    return { id: row.id, name: names.get(row.id), status: text(attempt?.status) || 'missing',
      canObserve: attempt?.status === 'in_progress' && attempt.submissionState !== 'pending',
      lastActive: millis(attempt?.lastActiveAt), alerts: Math.max(Number(attempt?.tabViolations) || 0, Number(attempt?.visibilityViolations) || 0) };
  }), requests: requests.docs.filter(row => members.has(row.data().studentId)).map(row => {
    const request = row.data();
    return { id: row.id, studentId: request.studentId, name: names.get(request.studentId) || 'Học viên', status: text(request.status),
      kind: text(request.kind), text: text(request.text, 2000), date: millis(request.createdAt),
      replies: list(request.replies).map(reply => ({ text: text(reply.text, 2000), kind: text(reply.role) })) };
  }), events: events.docs.filter(row => members.has(row.data().studentId)).map(row => ({
    id: row.id, studentId: row.data().studentId, name: names.get(row.data().studentId) || 'Học viên', type: text(row.data().type),
    reason: text(row.data().reason), date: millis(row.data().time),
  })) };
}

exports.coordinatorWorkspace = onCall({ secrets: [gmailUser, gmailAppPassword] }, async request => {
  const { db, uid, user } = await requireAccount(request, ['admin', 'teacher', 'coordinator'], { allowCoordinator: true });
  const data = request.data || {};
  if (['followUpSignals','followUpAssign','parentDrafts','parentDraftRecipients','parentDraftSubmit','parentDraftReview','supportRequest','supportReview','supportTickets','studentWork','studentReminder'].includes(data.action)) {
    return classFollowUp(db, uid, data);
  }
  if (data.action === 'assignAttendance') return assignAttendance(db, uid, data);
  if (roleHas(user, 'admin')) {
    if (data.action === 'setProctors') return assignProctors(db, data);
    if (data.action === 'certificateReview') return reviewCertificate(db, uid, data);
    if (data.action === 'certificateQueue') {
      const status = certStatuses.includes(data.status) ? data.status : 'pending';
      const snapshot = await db.collection('coordinatorCertificateRequests').where('status', '==', status).get();
      return { rows: snapshot.docs.map(certRequestView).sort((a, b) => (b.date || 0) - (a.date || 0)) };
    }
    throw forbidden();
  }
  if (!enabledCoordinator(user) || adminActions.includes(data.action)) throw forbidden();
  if (data.action === 'attendanceLessons') return listAttendanceLessons(db, uid);
  if (data.action === 'attendanceDetail') return attendanceDetail(db, uid, data);
  if (data.action === 'attendanceClassIn') return attendanceClassIn(db, uid, data);
  if (data.action === 'saveHandover') return saveHandover(db, uid, data);
  if (data.action === 'saveAttendance') return saveAttendance(db, uid, data);
  if (data.action === 'classes') {
    const rows = await records(db, 'classes', user.coordinatorClassIds, ['className', 'name']);
    return { rows: rows.map(row => ({ id: row.id, name: text(row.data().className) || text(row.data().name) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi')) };
  }
  if (data.action === 'caseLocation') {
    const record = (await db.doc(`risk_cases/${id(data.caseId, 'Hồ sơ')}`).get()).data();
    if (!record || record.responsibleId !== uid) throw forbidden();
    const rows = await records(db, 'classes', user.coordinatorClassIds, ['className', 'name', 'studentIds']);
    const classroom = rows.find(row => caseInClass(record, scopedClass(user, { ...row.data(), classId: row.id })));
    if (!classroom) throw forbidden();
    return { classId: classroom.id };
  }
  const classroom = await classroomFor(db, user, data.classId);
  switch (data.action) {
    case 'classProfile': return classProfile(db, classroom);
    case 'portraits': {
      const profiles = await records(db, 'users', classroom.studentIds, ['role', 'roles', ...photoFields]);
      return { photos: Object.fromEntries(profiles.flatMap(row => {
        const url = roleHas(row.data(), 'student') && visiblePhoto(row.data());
        return url ? [[row.id, url]] : [];
      })) };
    }
    case 'results': return loadResults(db, classroom, data, data.kind === 'exam' ? await workList(db, 'exams', classroom.classId) : []);
    case 'reports': return reports(db, classroom, data);
    case 'cases': return selectedCases(db, uid, classroom, data.caseId);
    case 'caseUpdate': return updateCase(db, uid, classroom, data);
    case 'directory': return { rows: await directory(db, classroom) };
    case 'resetPassword': return resetPassword(db, uid, classroom, data.userId);
    case 'certificates': return certificateList(db, classroom, uid);
    case 'certificateRequest': return createCertificateRequest(db, uid, classroom, data);
    case 'monitorList': {
      return { rows: (await workList(db, 'exams', classroom.classId)).filter(row => list(row.proctorIds).includes(uid)).map(workOption) };
    }
    case 'monitor': {
      const row = await db.doc(`exams/${id(data.examId, 'Ca thi')}`).get();
      if (row.data()?.classId !== classroom.classId) throw forbidden();
      return monitorSnapshot(db, uid, classroom, { id: row.id, proctorIds: row.data().proctorIds });
    }
    case 'observerStart':
    case 'observerStop':
    case 'observerVerify':
    case 'observerSend': return assistantObservation(db, uid, classroom, data);
    case 'monitorReply': throw forbidden();
    default: throw invalid('Thao tác không hợp lệ.');
  }
});

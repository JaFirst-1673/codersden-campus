const { scopedClass } = require('./assistantScope');
const { createHash } = require('node:crypto');
const { FieldValue } = require('firebase-admin/firestore');
const { HttpsError } = require('firebase-functions/v2/https');
const nodemailer = require('nodemailer');
const { id, roles } = require('./proctoring/policy');
const { activeAssistant } = require('./delegatedAttendance');
const { isStudentEligible, studentPauseDate } = require('./studentPause');
const { meetsWarningThreshold, publishedAssignmentScore, publishedExamScore } = require('./academicSupportCases');
const { normalizeNotificationEmail } = require('./notificationEmail');
const { gmailUser, gmailAppPassword } = require('./secrets');

const denied = () => new HttpsError('permission-denied', 'Bạn không phụ trách lớp hoặc hồ sơ này.');
const invalid = message => new HttpsError('invalid-argument', message);
const phase = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
const nameOf = account => account?.displayName || account?.name || '';
const time = value => value?.toMillis?.() ?? Date.parse(value);
const teaches = (classroom, uid) => classroom.teacherId === uid || classroom.teacherIds?.includes(uid);
const keyFor = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const cases = db => db.collection('risk_cases');
const drafts = db => db.collection('parentMessageDrafts');

function staffAccess(actor, classroom, uid) {
  return roles(actor || {}).includes('admin') || (roles(actor || {}).includes('teacher') && teaches(classroom, uid));
}

function scope(actor, classroom, uid, classId) {
  if (!actor || actor.status === 'inactive' || !classroom || (!staffAccess(actor, classroom, uid)
    && !(activeAssistant(actor) && Array.isArray(actor.coordinatorClassIds) && actor.coordinatorClassIds.includes(classId)))) throw denied();
}

function bounded(value, max, label, required = false) {
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) throw invalid(`${label} không hợp lệ.`);
  return value.trim();
}

async function classroomScope(db, reader, uid, classId) {
  const [user, classSnap] = await reader.getAll(db.doc(`users/${uid}`), db.doc(`classes/${classId}`));
  scope(user.data(), classSnap.data(), uid, classId);
  return { actor: user.data(), classroom: activeAssistant(user.data()) ? scopedClass(user.data(), classSnap.data()) : classSnap.data() };
}

async function byClass(db, collection, classId, fields) {
  return (await db.collection(collection).where('classId', '==', classId).select(...fields).get())
    .docs.map(row => ({ ...row.data(), id: row.id }));
}

async function byWorks(db, collection, key, rows, fields) {
  const batches = [];
  for (let i = 0; i < rows.length; i += 30) {
    batches.push(db.collection(collection).where(key, 'in', rows.slice(i, i + 30).map(row => row.id)).select(...fields).get());
  }
  return (await Promise.all(batches)).flatMap(batch => batch.docs.map(row => row.data()));
}

async function signals(db, classId, classroom, requestedModule) {
  const [lessons, assignments, exams] = await Promise.all([
    byClass(db, 'lessons', classId, ['hocPhan','date','buoi','status','studentAttendance']),
    byClass(db, 'assignments', classId, ['hocPhan','opensAt','date','createdAt','dueDate','totalPoints','assignedStudentIds','status']),
    byClass(db, 'exams', classId, ['hocPhan','opensAt','date','createdAt','dueDate','totalPoints']),
  ]);
  const modules = [...new Set([...lessons, ...assignments, ...exams].map(row => phase(row.hocPhan)).filter(Boolean))].sort((a,b) => a-b);
  const module = phase(requestedModule) || modules.at(-1);
  if (!module) return { modules, rows: [] };
  const matching = rows => rows.filter(row => phase(row.hocPhan) === module);
  const work = matching(assignments).filter(row => row.status !== 'draft');
  const tests = matching(exams);
  const completed = classroom.attendanceRequired === false ? [] : matching(lessons).filter(row => row.status === 'completed')
    .sort((a,b) => (time(b.date) || 0) - (time(a.date) || 0) || Number(b.buoi) - Number(a.buoi));
  const roster = [...new Set(classroom.studentIds || [])];
  if (!roster.length) return { modules, module, rows: [] };
  const [students, submissions, results, owned] = await Promise.all([
    db.getAll(...roster.map(uid => db.doc(`users/${uid}`)), { fieldMask: ['name','displayName','status','role','roles'] }),
    byWorks(db, 'submissions', 'assignmentId', work, ['studentId','userId','assignmentId','status','grade','gradedAt','resubmitBy']),
    byWorks(db, 'examResults', 'examId', tests, ['studentId','examId','status','score','totalScore','gradedAt','isPublished']),
    cases(db).where('classId', '==', classId).select('studentId','followUpModule','responsibleName','status').get(),
  ]);
  const subBy = new Map(submissions.map(row => [`${row.assignmentId}/${row.studentId || row.userId}`, row]));
  const resultBy = new Map(results.map(row => [`${row.examId}/${row.studentId}`, row]));
  const ownerBy = new Map(owned.docs.filter(row => row.data().followUpModule === module)
    .map(row => [row.data().studentId, { id: row.id, name: row.data().responsibleName || '', status: row.data().status }]));
  const now = Date.now();
  const rows = students.filter(row => row.exists && row.data().status !== 'inactive' && roles(row.data()).includes('student')).map(student => {
    const uid = student.id;
    let absences = 0;
    // An unmarked session cannot establish a consecutive absence.
    for (const lesson of completed) {
      if (!isStudentEligible(classroom, uid, lesson)) continue;
      if (lesson.studentAttendance?.[uid] !== 'absent') break;
      absences += 1;
    }
    let missing = 0;
    let low = 0;
    for (const assignment of work) {
      if (!isStudentEligible(classroom, uid, assignment, 'assignment') ||
        (assignment.assignedStudentIds?.length && !assignment.assignedStudentIds.includes(uid))) continue;
      const submission = subBy.get(`${assignment.id}/${uid}`);
      const due = time(submission?.resubmitBy || assignment.dueDate);
      if (due < now && (!submission || ['draft','returned'].includes(submission.status))) missing += 1;
      if (meetsWarningThreshold(publishedAssignmentScore(submission), assignment.totalPoints)) low += 1;
    }
    for (const exam of tests) {
      if (isStudentEligible(classroom, uid, exam, 'exam') &&
        meetsWarningThreshold(publishedExamScore(resultBy.get(`${exam.id}/${uid}`)), exam.totalPoints)) low += 1;
    }
    return { id: uid, name: nameOf(student.data()) || 'Học viên', absences, missing, low, followUp: ownerBy.get(uid) || null };
  }).filter(row => row.absences >= 2 || row.missing || row.low || row.followUp)
    .sort((a,b) => b.absences-a.absences || b.missing-a.missing || b.low-a.low || a.name.localeCompare(b.name, 'vi'));
  return { modules, module, rows };
}

async function assign(db, uid, classId, data) {
  const studentId = id(data.studentId, 'Học viên');
  const responsibleId = id(data.responsibleId, 'Người theo dõi');
  const module = phase(data.module);
  if (!module) throw invalid('Chọn học phần.');
  const note = bounded(data.note || '', 1500, 'Ghi chú') || `Theo dõi học phần ${module}`;
  const key = keyFor(classId, studentId, module);
  const ref = cases(db).doc(`followup_${key}`);
  return db.runTransaction(async tx => {
    const { actor, classroom } = await classroomScope(db, tx, uid, classId);
    if (!staffAccess(actor, classroom, uid) || !classroom.studentIds?.includes(studentId)) throw denied();
    const [student, responsible, saved] = await tx.getAll(db.doc(`users/${studentId}`), db.doc(`users/${responsibleId}`), ref);
    if (!roles(student.data() || {}).includes('student') || student.data().status === 'inactive' ||
      !responsible.exists || responsible.data().status === 'inactive' ||
      !(activeAssistant(responsible.data()) ? Array.isArray(responsible.data().coordinatorClassIds) && responsible.data().coordinatorClassIds.includes(classId) && scopedClass(responsible.data(), classroom).studentIds?.includes(studentId)
        : roles(responsible.data()).includes('teacher') && teaches(classroom, responsibleId))) throw denied();
    const current = saved.data();
    const assignment = { responsibleId, responsibleName: nameOf(responsible.data()) };
    if (current?.responsibleId === responsibleId && current?.caseData?.description === note) return { id: ref.id };
    if (['done','closed','rejected'].includes(current?.status)) {
      throw new HttpsError('failed-precondition', 'Hãy mở lại hồ sơ hỗ trợ trước khi phân công lại.');
    }
    const updatedAt = FieldValue.serverTimestamp();
    tx.set(ref, { ...assignment, updatedAt, caseData: { description: note },
      ...(current ? {} : { caseId: `TD-${key.slice(0, 9).toUpperCase()}`, caseType: 'other', followUpModule: module,
        status: 'in_progress', studentId, studentName: nameOf(student.data()), classId, className: classroom.className || '',
        createdBy: uid, createdByName: nameOf(actor), createdAt: updatedAt }),
      followUpAssignedBy: uid,
    }, { merge: true });
    return { id: ref.id };
  });
}

async function parentOptions(db, classroom, rawId) {
  const studentId = id(rawId, 'Học viên');
  if (!classroom.studentIds?.includes(studentId)) throw denied();
  const student = (await db.doc(`users/${studentId}`).get()).data();
  if (!roles(student || {}).includes('student')) throw denied();
  const reverse = (await db.collection('users').where('studentId', '==', studentId).get()).docs;
  if (student.parentId) reverse.push(await db.doc(`users/${id(student.parentId, 'Phụ huynh')}`).get());
  return { rows: [...new Map(reverse.map(row => [row.id, row])).values()]
    .filter(row => validParent(row.data(), student, studentId, row.id))
    .map(row => ({ id: row.id, name: nameOf(row.data()) || 'Phụ huynh' })) };
}

function validParent(parent, student, studentId, parentId) {
  return parent?.status !== 'inactive' && roles(parent || {}).includes('parent') &&
    (student.parentId === parentId || parent.studentId === studentId) && Boolean(normalizeNotificationEmail(parent.personalEmail));
}

async function linkedRecipient(db, tx, classroom, studentId, parentId) {
  if (!classroom.studentIds?.includes(studentId)) throw denied();
  const [student, parent] = (await tx.getAll(db.doc(`users/${studentId}`), db.doc(`users/${parentId}`))).map(row => row.data());
  if (!roles(student || {}).includes('student') || student.status === 'inactive' || !validParent(parent, student, studentId, parentId)) {
    throw new HttpsError('failed-precondition', 'Kiểm tra liên kết phụ huynh và email cá nhân trước khi gửi.');
  }
  return { address: normalizeNotificationEmail(parent.personalEmail), studentName: nameOf(student), parentName: nameOf(parent) };
}

async function submitDraft(db, uid, classId, data) {
  const studentId = id(data.studentId, 'Học viên');
  const ref = drafts(db).doc(keyFor(uid, id(data.requestId, 'Mã gửi')));
  const subject = bounded(data.subject, 140, 'Tiêu đề', true);
  if (/[\r\n]/.test(subject)) throw invalid('Tiêu đề phải nằm trên một dòng.');
  const body = bounded(data.body, 3500, 'Nội dung', true);
  return db.runTransaction(async tx => {
    const { actor, classroom } = await classroomScope(db, tx, uid, classId);
    if (!activeAssistant(actor)) throw denied();
    const prior = await tx.get(ref);
    if (prior.exists) {
      const saved = prior.data();
      if (saved.classId !== classId || saved.studentId !== studentId ||
        saved.subject !== subject || saved.body !== body) throw invalid('Mã bản nháp đã được dùng cho nội dung khác.');
      return { id: ref.id };
    }
    if (!classroom.studentIds?.includes(studentId)) throw denied();
    const student = (await tx.get(db.doc(`users/${studentId}`))).data();
    if (!roles(student || {}).includes('student') || student.status === 'inactive') throw denied();
    tx.create(ref, { classId, studentId, studentName: nameOf(student), subject, body, authorId: uid, authorName: nameOf(actor),
      status: 'pending', createdAt: FieldValue.serverTimestamp() });
    return { id: ref.id };
  });
}

async function review(db, uid, classId, data) {
  const ref = drafts(db).doc(id(data.draftId, 'Bản nháp'));
  if (!['approve','reject'].includes(data.decision)) throw invalid('Chọn duyệt hoặc trả lại.');
  const reason = data.decision === 'reject' ? bounded(data.reason, 1500, 'Lý do trả lại', true) : '';
  const delivery = await db.runTransaction(async tx => {
    const { actor, classroom } = await classroomScope(db, tx, uid, classId);
    if (!roles(actor).includes('teacher') || !teaches(classroom, uid)) throw denied();
    const draft = (await tx.get(ref)).data();
    if (!draft || draft.classId !== classId) throw denied();
    if (draft.status !== 'pending') return { status: draft.status };
    const parentId = data.decision === 'approve' ? id(data.parentId || draft.parentId, 'Phụ huynh') : null;
    const recipient = parentId ? await linkedRecipient(db, tx, classroom, draft.studentId, parentId) : null;
    tx.update(ref, { status: recipient ? 'sending' : 'rejected', reviewerId: uid, reviewedAt: FieldValue.serverTimestamp(), reason,
      ...(recipient ? { parentId, parentName: recipient.parentName } : {}) });
    return recipient ? { ...recipient, subject: draft.subject, body: draft.body } : { status: 'rejected' };
  });
  if (delivery.status) return delivery;
  let status = 'sent';
  try {
    const sender = gmailUser.value().trim();
    const delivered = await nodemailer.createTransport({ service: 'gmail', connectionTimeout: 12000,
      greetingTimeout: 12000, socketTimeout: 20000, auth: { user: sender, pass: gmailAppPassword.value().replace(/\s/g, '') },
    }).sendMail({ from: { name: 'Coder’s Den Campus', address: sender }, to: delivery.address, 
      ...require('./campusMail').parentMail(delivery.subject, delivery.body), messageId: `<parent-draft-${ref.id}@codersden.tech>` });
    if (!delivered.accepted?.length) status = 'delivery_unknown';
  } catch (error) {
    console.warn('Could not confirm parent draft delivery', error.code);
    status = 'delivery_unknown';
  }
  await ref.update({ status, finishedAt: FieldValue.serverTimestamp() });
  return { status };
}

async function parentDrafts(db, classId, uid, actor, classroom) {
  const query = activeAssistant(actor) ? drafts(db).where('authorId', '==', uid) : drafts(db).where('classId', '==', classId);
  return { rows: (await query.get()).docs.filter(row => row.data().classId === classId && (!activeAssistant(actor) || classroom.studentIds?.includes(row.data().studentId))).map(row => {
    const { subject, body, studentId, parentId, studentName, parentName, authorName, status, reason, createdAt } = row.data();
    return { id: row.id, subject, body, studentId, studentName, authorName, status, reason: reason || '',
      ...(!activeAssistant(actor) ? { parentId, parentName } : {}), date: createdAt?.toMillis() || 0 };
  }).sort((a,b) => b.date-a.date) };
}

const tickets = db => db.collection('assistantSupportTickets');

async function supportRequest(db, uid, classId, data) {
  const studentId = id(data.studentId, 'Học viên');
  const parentInquiry = data.kind === 'parent_inquiry';
  const subject = parentInquiry ? bounded(data.subject, 140, 'Tiêu đề', true) : '';
  const module = parentInquiry ? null : phase(data.module);
  if (!parentInquiry && !module) throw invalid('Chọn học phần.');
  const note = bounded(data.note, 1500, 'Nội dung cần hỗ trợ', true);
  const ref = tickets(db).doc(parentInquiry ? keyFor(uid, classId, 'parent_inquiry', id(data.requestId, 'Mã gửi'))
    : keyFor(uid, classId, studentId, module));
  return db.runTransaction(async tx => {
    const { actor, classroom } = await classroomScope(db, tx, uid, classId);
    if (!activeAssistant(actor) || !classroom.studentIds?.includes(studentId)) throw denied();
    const existing = (await tx.get(ref)).data();
    if (existing && (parentInquiry || existing.status !== 'rejected')) {
      if (parentInquiry && (existing.studentId !== studentId || existing.subject !== subject || existing.note !== note)) {
        throw invalid('Mã phiếu đã được dùng cho nội dung khác.');
      }
      return { id: ref.id };
    }
    const student = (await tx.get(db.doc(`users/${studentId}`))).data();
    if (!roles(student || {}).includes('student') || student.status === 'inactive') throw denied();
    tx.set(ref, { status: 'pending', classId, className: classroom.className || '', studentId, studentName: nameOf(student),
      module, note, ...(parentInquiry ? { kind: 'parent_inquiry', subject } : {}),
      requesterId: uid, requesterName: nameOf(actor), createdAt: FieldValue.serverTimestamp() });
    return { id: ref.id };
  });
}

async function supportReview(db, uid, classId, data) {
  const ref = tickets(db).doc(id(data.ticketId, 'Phiếu hỗ trợ'));
  if (!['approve', 'reject', 'resolve'].includes(data.decision)) throw invalid('Chọn cách xử lý phiếu.');
  const reason = data.decision !== 'approve' ? bounded(data.reason, 1500, 'Nội dung xử lý', true) : '';
  return db.runTransaction(async tx => {
    const { actor, classroom } = await classroomScope(db, tx, uid, classId);
    if (!roles(actor).includes('admin')) throw denied();
    const ticket = (await tx.get(ref)).data();
    if (!ticket || ticket.classId !== classId) throw denied();
    if (ticket.status !== 'pending') return { status: ticket.status, caseId: ticket.caseId || null };
    const parentInquiry = ticket.kind === 'parent_inquiry';
    if ((parentInquiry && data.decision === 'approve') || (!parentInquiry && data.decision === 'resolve')) throw invalid('Thao tác không áp dụng cho phiếu này.');
    const status = { approve: 'approved', reject: 'rejected', resolve: 'resolved' }[data.decision];
    let caseId = null;
    if (status === 'approved') {
      const assistant = (await tx.get(db.doc(`users/${ticket.requesterId}`))).data();
      if (!activeAssistant(assistant) || !Array.isArray(assistant.coordinatorClassIds) || !assistant.coordinatorClassIds.includes(classId) ||
        !scopedClass(assistant, classroom).studentIds?.includes(ticket.studentId)) {
        throw new HttpsError('failed-precondition', 'TA không còn phụ trách học viên này.');
      }
      caseId = `assistant_${ref.id}`;
      tx.create(cases(db).doc(caseId), { caseType: 'other', caseId: `TA-${ref.id.slice(0,9).toUpperCase()}`,
        studentId: ticket.studentId, studentName: ticket.studentName, classId, className: ticket.className,
        caseData: { description: ticket.note, hocPhan: ticket.module }, status: 'in_progress',
        responsibleId: ticket.requesterId, responsibleName: nameOf(assistant), createdBy: uid, createdByName: nameOf(actor),
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    }
    tx.update(ref, { status, caseId, reason, reviewerId: uid, reviewedAt: FieldValue.serverTimestamp() });
    return { status, caseId };
  });
}

async function supportTickets(db, uid, classId, actor, classroom) {
  if (!activeAssistant(actor) && !roles(actor).includes('admin')) throw denied();
  const own = activeAssistant(actor);
  const query = own ? tickets(db).where('requesterId', '==', uid) : tickets(db).where('classId', '==', classId);
  return { rows: (await query.get()).docs.flatMap(row => {
    const value = row.data();
    if (value.classId !== classId || (own && !classroom.studentIds?.includes(value.studentId))) return [];
    const { studentId, studentName, requesterName, module, note, status, reason, caseId, createdAt, kind, subject } = value;
    return [{ id: row.id, studentId, studentName, requesterName, module, note, status, reason: reason || '', caseId: caseId || null,
      kind: kind || 'learning', subject: subject || '', date: createdAt?.toMillis() || 0 }];
  }).sort((a,b) => b.date-a.date) };
}

async function studentWork(db, classId, classroom, data) {
  const studentId = id(data.studentId, 'Học viên');
  if (!classroom.studentIds?.includes(studentId)) throw denied();
  const [assignments, exams, projects] = await Promise.all([
    byClass(db,'assignments',classId,['title','hocPhan','opensAt','date','createdAt','dueDate','status','assignedStudentIds']),
    byClass(db,'exams',classId,['title','hocPhan','opensAt','closesAt','date','createdAt','dueDate']),
    byClass(db,'capstone_projects',classId,['title','name','hocPhan','deadline','dueDate','status']),
  ]);
  const sources = [
    { kind: 'Bài tập', rows: assignments, collection: 'submissions', field: 'assignmentId' },
    { kind: 'Bài thi', rows: exams, collection: 'examResults', field: 'examId' },
    { kind: 'Đồ án', rows: projects, collection: 'capstone_submissions', field: 'projectId' },
  ];
  const outputs = await Promise.all(sources.map(async ({ kind, rows, collection, field }) => {
    const work = rows.filter(row => row.status !== 'draft' && (!row.assignedStudentIds?.length || row.assignedStudentIds.includes(studentId)));
    const submissions = await byWorks(db, collection, field, work, ['studentId','userId','memberIds','status','submittedAt','submissionDate','resubmitBy']);
    const mine = new Map(submissions.filter(row => (row.studentId || row.userId) === studentId ||
      (collection === 'capstone_submissions' && row.memberIds?.includes(studentId))).map(row => [row[field],row]));
    return work.filter(row => isStudentEligible(classroom, studentId, { ...row, date: row.date ?? row.deadline }, collection === 'examResults' ? 'exam' : collection === 'capstone_submissions' ? 'project' : 'assignment')).map(row => {
      const entry = mine.get(row.id);
      const due = time(entry?.resubmitBy || row.closesAt || row.dueDate || row.deadline) || null;
      const done = ['graded','submitted','completed'].includes(entry?.status) || (collection === 'capstone_submissions' && !!(entry?.submittedAt || entry?.submissionDate) && entry.status !== 'draft');
      const status = done ? 'Đã nộp' : due && due < Date.now() ? 'Quá hạn' : entry?.status === 'in_progress' ? 'Đang làm' : 'Chưa nộp';
      return { id: row.id, kind, title: row.title || row.name || 'Chưa có tên', module: phase(row.hocPhan), due, status };
    });
  }));
  return { rows: outputs.flat().sort((a,b) => (a.due || Infinity)-(b.due || Infinity)) };
}

async function remindStudent(db, uid, classId, data) {
  const studentId = id(data.studentId, 'Học viên');
  const workId = id(data.workId, 'Bài học');
  const destinations = {
    'Bài tập': ['assignments','submissions','assignmentId','/assignments'],
    'Bài thi': ['exams','examResults','examId','/exams'],
    'Đồ án': ['capstone_projects','capstone_submissions','projectId','/projects'],
  };
  if (!Object.hasOwn(destinations, data.kind)) throw invalid('Loại bài không hợp lệ.');
  const [collection, results, field, link] = destinations[data.kind];
  return db.runTransaction(async tx => {
    const { actor, classroom } = await classroomScope(db, tx, uid, classId);
    if (!activeAssistant(actor) || !classroom.studentIds?.includes(studentId)) throw denied();
    const [work, learner] = (await tx.getAll(db.doc(`${collection}/${workId}`), db.doc(`users/${studentId}`))).map(row => row.data());
    if (!work || work.classId !== classId || ['draft','canceled','cancelled'].includes(work.status) ||
        !roles(learner || {}).includes('student') || learner.status === 'inactive' ||
        (work.assignedStudentIds?.length && !work.assignedStudentIds.includes(studentId)) ||
        !isStudentEligible(classroom, studentId, { ...work, date: work.date ?? work.deadline }, field === 'examId' ? 'exam' : field === 'projectId' ? 'project' : 'assignment')) throw denied();
    const submitted = await tx.get(db.collection(results).where(field, '==', workId)
      .select('studentId','userId','memberIds','status','submittedAt','submissionDate'));
    if (submitted.docs.some(row => {
      const record = row.data();
      return ((record.studentId || record.userId) === studentId || (field === 'projectId' && record.memberIds?.includes(studentId))) &&
        (['graded','submitted','completed'].includes(record.status) || (field === 'projectId' && record.status !== 'draft' && (record.submittedAt || record.submissionDate)));
    })) throw new HttpsError('failed-precondition', 'Học viên đã nộp bài này.');
    const ref = db.collection('notifications').doc(`assistant_reminder_${keyFor(studentPauseDate(new Date()), studentId, field, workId)}`);
    if ((await tx.get(ref)).exists) return { sent: false };
    tx.create(ref, { receiverId: studentId, [field]: workId, link, type: 'assistant_reminder', isRead: false,
      title: `Nhắc hoàn thành ${data.kind.toLowerCase()}`, message: work.title || work.name || 'Mở trang học tập để xem công việc.',
      createdAt: FieldValue.serverTimestamp(), senderId: uid });
    return { sent: true };
  });
}

async function classFollowUp(db, uid, data) {
  const classId = id(data.classId, 'Lớp học');
  const { actor, classroom } = await classroomScope(db, db, uid, classId);
  switch (data.action) {
    case 'supportRequest': return supportRequest(db, uid, classId, data);
    case 'supportReview': return supportReview(db, uid, classId, data);
    case 'supportTickets': return supportTickets(db, uid, classId, actor, classroom);
    case 'studentWork': return studentWork(db, classId, classroom, data);
    case 'studentReminder': return remindStudent(db, uid, classId, data);
    case 'followUpSignals': return signals(db, classId, classroom, data.module);
    case 'followUpAssign': return assign(db, uid, classId, data);
    case 'parentDrafts': return parentDrafts(db, classId, uid, actor, classroom);
    case 'parentDraftRecipients':
      if (!roles(actor).includes('teacher') || !teaches(classroom, uid)) throw denied();
      return parentOptions(db, classroom, data.studentId);
    case 'parentDraftSubmit': return submitDraft(db, uid, classId, data);
    case 'parentDraftReview': return review(db, uid, classId, data);
    default: throw invalid('Thao tác không hợp lệ.');
  }
}

module.exports = { classFollowUp };

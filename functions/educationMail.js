const { renderModuleMail } = require('./moduleReportMail');
const { autoConfirmed } = require('./reportConfirmation');
const { audienceOf, directStudentIds } = require('./workAudience');
const { isStudentEligible, isStudentExempt, isClassClosed } = require('./studentPause');
const { warn } = require('firebase-functions/logger');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { FieldValue } = require('firebase-admin/firestore');
const { createHash } = require('node:crypto');
const { requireAccount } = require('./access');
const { roles } = require('./proctoring/policy');
const { sendEmail, verifyEmailTransport } = require('./emailHelpers');
const { validEmail, loadStudentNotificationEmails } = require('./notificationEmail');
const { gmailUser, gmailAppPassword } = require('./secrets');
const { examOpensAt, examClosesAt, timeMillis } = require('./examSchedule');
const { finishDelivery, isWorkReminder, loadDeliveryStatuses, mailVersion, reserveDelivery } = require('./educationMailHistory');
const { dateTime, resourceRows, recipientSections } = require('./educationMailDetails');
const { findReportShare, writeReportShare } = require('./educationMailReportShare');
const { escapeHtml, mailRichContent, reportMailContent } = require('./educationMailRichText');
const { clearLowScoreResponse, meetsWarningThreshold, publishedAssignmentGrade, publishedAssignmentScore,
  publishedExamGrade, publishedExamScore, recordAcademicWarnings } = require('./academicSupportCases');
const { isProjectMail, isProjectReminder, loadProjectRecipients, projectMailTemplates } = require('./projectMail');
const { loadRiskWarning } = require('./riskWarningMail');
const { reportVersion } = require('./reportSignature');

const { isPcapMail, loadPcapMailPaper, loadPcapMailRecipients, pcapMailDetails, pcapMailIcons, pcapMailTemplates } = require('./pcapMail');

const origin = 'https://codersden.tech';
const templates = {
  ...projectMailTemplates,
  ...pcapMailTemplates,
  assignment: ['assignments', 'Nhắc nộp bài tập', 'Giáo viên chưa ghi nhận bài nộp của bạn. Hãy mở bài tập để xem yêu cầu và hạn nộp.', 'Mở bài tập'],
  assignmentGrade: ['assignments', 'Đã công bố điểm bài tập', 'Điểm và nhận xét của bạn đã được công bố.', 'Xem điểm bài tập'],
  exam: ['exams', 'Nhắc nộp bài thi', 'Giáo viên chưa ghi nhận bài thi đã nộp. Hãy kiểm tra lịch thi và hoàn thành bài trước khi phòng thi đóng.', 'Mở phòng thi'],
  examGrade: ['exams', 'Đã công bố điểm bài thi', 'Kết quả bài thi của bạn đã được công bố.', 'Xem điểm bài thi'],
  report: ['lessons', 'Báo cáo học phần', 'Giáo viên đã công bố kết quả học phần. Bạn hãy xem điểm từng bài và đọc nhận xét để biết mình cần luyện thêm gì.', 'Xem báo cáo'],
  reportSignatureReminder: ['lessons', 'Nhắc xác nhận báo cáo học phần', 'Bạn còn một báo cáo học phần cần xác nhận. Hãy kiểm tra điểm và nhận xét trước khi xác nhận.', 'Mở báo cáo để xác nhận'],
  attendance: ['lessons', 'Cảnh báo chuyên cần', 'Bạn đã vắng quá 2 buổi trong học phần này. Hãy kiểm tra điểm danh và trao đổi với giáo viên nếu cần.', 'Xem điểm danh'],
  riskWarning: ['users', 'Cảnh báo theo dõi học tập'],
};
const validId = value => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);
const absenceThreshold = 2;
const attendanceModule = value => /^(?:[1-9]\d*)$/.test(String(value)) ? String(value) : null;
function mailDetails(kind, id, resource, classroom, subjectName) {
  const [, subject, defaultIntro, defaultButton] = templates[kind];
  const examClosed = kind === 'exam' && examClosesAt(resource) <= Date.now();
  const intro = examClosed ? 'Phòng thi đã đóng và giáo viên chưa ghi nhận bài thi đã nộp của bạn. Hãy liên hệ giáo viên để được hướng dẫn.' : defaultIntro;
  const button = examClosed ? 'Xem bài thi' : defaultButton;
  const session = resource.buoi ? `Học phần ${resource.hocPhan || '—'} · Buổi ${resource.buoi}` : subject;
  const moduleReport = kind === 'report' || kind === 'reportSignatureReminder';
  const title = moduleReport ? [subject, resource.hocPhan].filter(Boolean).join(' ') : kind === 'attendance' ? `Điểm danh · Học phần ${resource.hocPhan}` : resource.title || resource.lessonTitle || resource.lessonName || session;
  const className = classroom.className || 'Lớp học';
  const links = {
    assignment: { tab: 'assignments', assignmentId: id },
    assignmentGrade: { tab: 'assignments', assignmentId: id, mode: 'view' },
    exam: { tab: 'exams', work: id },
    examGrade: { tab: 'exams', examReviewId: id },
    report: { tab: 'reports', reportLessonId: id },
    attendance: { tab: 'overview' },
  };
  const isProject = isProjectMail(kind);
  const url = isProject ? `${origin}/projects?${new URLSearchParams({
    classId: resource.classId, hocPhan: resource.hocPhan, projectId: id, view: kind === 'projectGrade' ? 'result' : kind === 'projectBrief' ? 'brief' : 'work',
  })}` : kind === 'reportSignatureReminder' ? `${origin}/reports?${new URLSearchParams({ reportLessonId: id })}`
    : kind === 'exam' && !examClosed ? `${origin}/exam-room/${id}` : `${origin}/student-dashboard?${new URLSearchParams(links[kind])}`;
  return {
    subject: moduleReport ? title : isProject ? `${subject} · ${title}` : subject, intro, button, title, className, subjectName: subjectName || '', url, kind,
    ...(isProject ? { recipientUnit: resource.type === 'GROUP' ? 'nhóm' : 'học viên', subtitle: subject } : {}),
    brand: kind === 'report' ? 'TEKY Academy' : 'Coder’s Den',
    sections: [{ heading: 'Thông tin học tập', rows: [
      ...resourceRows(kind, resource, classroom, subjectName),
      ...(isProject ? [['Hạn nộp', dateTime(resource.deadline) || 'Chưa đặt hạn']] : []),
    ] }],
  };
}

function renderMail(details, name, iconOrigin = origin) {
  if (details.kind === 'report' || details.kind === 'reportSignatureReminder') {
    return renderModuleMail(details, name, origin);
  }
  const { subject, button, title, url } = details;
  const intro = details.absenceCount
    ? `Bạn đã vắng ${details.absenceCount} buổi trong học phần này, vượt giới hạn ${absenceThreshold} buổi. Hãy kiểm tra điểm danh và trao đổi với giáo viên nếu cần.`
    : details.intro;
  const colors = { ink: '#102955', accent: '#164ee6', line: '#dbe6f5' };
  const isProject = isProjectMail(details.kind);
  const loginNote = 'Dùng tài khoản học viên để mở nội dung.';
  const footer = 'Thông báo học tập từ Coder’s Den';
  const sections = details.sections.map(({ heading, rows }) => ({
    heading, rows: rows.filter(([, value]) => value != null && value !== ''),
  })).filter(section => section.rows.length);
  const metadata = sections.map(({ heading, rows }) => `
    <p style="margin:17px 0 6px;color:${colors.ink};font-weight:bold;font-size:14px;">${escapeHtml(heading)}</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#fafcfe" style="table-layout:fixed;border:1px solid ${colors.line};background:#fafcfe;border-radius:10px;">
      ${rows.map(([label, value], index) => {
        const score = /^(Điểm|Tổng điểm)/.test(label);
        const separator = index ? `border-top:1px solid ${colors.line};` : '';
        return `<tr bgcolor="${score ? '#e0f8f1' : index % 2 ? '#f1f6ff' : '#ffffff'}">
          <td width="34%" valign="top" style="padding:8px 10px 8px 12px;${separator}color:#476079;font-size:13px;line-height:19px;overflow-wrap:anywhere;">${escapeHtml(label)}</td>
          <td valign="top" style="padding:8px 12px 8px 0;${separator}font-size:${score ? 17 : 14}px;line-height:21px;color:${score ? '#046351' : colors.ink};font-weight:bold;overflow-wrap:anywhere;word-wrap:break-word;">${escapeHtml(value)}</td>
        </tr>`;
      }).join('')}
    </table>`).join('');
  const content = details.content || [];
  const narrative = content.map(({ heading, html }) => `
    <div style="margin:24px 0 0;border-top:1px solid ${colors.line};padding-top:17px;">
      <h2 style="margin:0 0 10px;color:${colors.accent};font-size:17px;line-height:24px;">${escapeHtml(heading)}</h2>
      <div class="mail-report-prose" style="color:#263c34;font-size:15px;line-height:24px;font-weight:normal;overflow-wrap:anywhere;word-wrap:break-word;">${html}</div>
    </div>`).join('');
  const { frame, action, note, subjectLine } = require('./campusMail');
  const cta = url ? action(button, url) + note(loginNote) : '';
  // Use a hosted PNG for email clients that do not render inline SVG.
  const icon = isProject ? 'project' : details.kind === 'riskWarning' ? 'attendance' : pcapMailIcons[details.kind] || details.kind;
  const html = frame({ title, name, intro, mascot: !['riskWarning','attendance','projectOverdue'].includes(details.kind), tag: details.subtitle || (title === subject ? 'Học tập' : subject),
    icon: `${iconOrigin}/brand/mail-icons/${icon}.png`,
    warn: ['attendance','riskWarning','projectOverdue'].includes(details.kind) || subject.startsWith('Cảnh báo'),
    body: isProject ? cta + metadata + narrative : metadata + narrative + cta,
  });
  const textLink = [url && `${button}: ${url}`, loginNote];
  const text = [
    subject, title !== subject && title, `Chào ${name},`, intro,
    ...(isProject ? textLink : []),
    ...sections.map(({ heading, rows }) => [heading, ...rows.map(([label, value]) => `${label}: ${value}`)].join('\n')),
    ...content.map(({ heading, text }) => `${heading}\n${text}`),
    ...(isProject ? [] : textLink), footer,
  ].filter(Boolean).join('\n\n');
  return { subject: subjectLine(subject), html, text };
}

function renderRecipientMail(details, student, resource, iconOrigin) {
  const reminderNumber = student.history?.nextReminderNumber;
  if (reminderNumber > 1 && !['reportSignatureReminder', 'report'].includes(details.kind)) {
    const label = `Cảnh báo lần ${reminderNumber}`;
    details = {
      ...details,
      subject: `${label} · ${details.title}`,
      subtitle: label,
      intro: `Giáo viên đã gửi email nhắc bạn về “${details.title}”. ${details.intro}`,
    };
  }
  if (isProjectMail(details.kind)) {
    return renderMail({ ...details, sections: [...details.sections, ...student.sections],
      content: mailRichContent(student.content) }, student.name, iconOrigin);
  }
  if (isPcapMail(details.kind)) {
    const { title = details.title, subject = details.subject, url = details.url, sections,
      intro = details.intro, button = details.button } = student;
    return renderMail({ ...details, title, subject, url, intro, button, sections: [...details.sections, ...sections] }, student.name, iconOrigin);
  }
  const learner = student.learner || student;
  const sections = recipientSections(details.kind, learner, resource);
  return renderMail({
    ...details,
    ...(details.kind === 'report' ? {
      url: student.shareId ? `${origin}/p/${student.shareId}` : '',
      content: reportMailContent(learner.report),
      ...(student.learner ? { intro: `Giáo viên đã công bố báo cáo học phần của ${learner.name}. Quý phụ huynh có thể mở báo cáo bằng liên kết bên dưới.` } : {}),
    } : {}),
    sections: details.kind === 'report' ? [...details.sections, ...sections] : [...sections, ...details.sections],
    ...(student.absence ? {
      absenceCount: student.absence.count,
      url: `${details.url}&${new URLSearchParams({ attendanceLessonId: student.absence.lessonId })}`,
    } : {}),
  }, student.name, iconOrigin);
}

function setReportAttendance(student, classroom) {
  student.reportAttendanceRequired = classroom.attendanceRequired !== false;
  if (!student.reportAttendanceRequired) return;
  const records = student.reportDailyRecords;
  const count = (...statuses) => records.filter(row => statuses.includes(row.attendance)).length;
  const present = count('present', 'late');
  const absent = count('absent');
  const excused = count('with_permission', 'excused');
  const total = present + absent + excused;
  student.reportAttendance = { total, present, absent, excused, missing: records.length - total };
}

async function loadReportContext(db, resource, classroom, students) {
  const module = attendanceModule(resource.hocPhan);
  if (!module) return;
  const legacy = [];
  for (const student of students) {
    const report = resource.periodicStudentReports?.[student.id];
    const snapshot = report?.isPublished && report.gradeSnapshot;
    if (!snapshot || !Array.isArray(snapshot.dailyRecords) || !Array.isArray(snapshot.gradeList)) {
      legacy.push(student);
      continue;
    }
    student.reportDailyRecords = snapshot.dailyRecords;
    student.reportGrades = snapshot.gradeList.filter(row => row.score != null).map(row => ({ ...row, maximum: 10 }));
    setReportAttendance(student, classroom);
  }
  if (!legacy.length) return;
  const queryClass = name => db.collection(name).where('classId', '==', resource.classId).get();
  const [lessons, assignments, exams, submissions, results] = await Promise.all(
    ['lessons', 'assignments', 'exams', 'submissions', 'examResults'].map(queryClass),
  );
  const moduleEntries = snapshot => snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }))
    .filter(entry => attendanceModule(entry.hocPhan) === module);
  const completed = moduleEntries(lessons)
    .filter(lesson => lesson.status === 'completed' && Number(lesson.buoi) <= Number(resource.buoi))
    .sort((a, b) => Number(a.buoi) - Number(b.buoi));
  const cutoff = timeMillis(resource.date ?? resource.scheduledDate);
  const assignmentDefs = moduleEntries(assignments).filter(assignment =>
    !Number.isFinite(cutoff) || !Number.isFinite(timeMillis(assignment.dueDate)) || timeMillis(assignment.dueDate) <= cutoff);
  const examDefs = moduleEntries(exams).sort((a, b) => (examOpensAt(a) || 0) - (examOpensAt(b) || 0));
  const stageExams = Number(resource.buoi) >= 10 ? examDefs : examDefs.slice(0, Number(resource.buoi) >= 5 ? 2 : 1);
  const assignmentGrades = new Map();
  const examGrades = new Map();
  for (const doc of submissions.docs) {
    const row = doc.data();
    if (row.status === 'graded' && row.gradedAt) assignmentGrades.set(`${row.studentId}/${row.assignmentId}`, row.grade);
  }
  for (const doc of results.docs) {
    const row = doc.data();
    if (publishedExamGrade(row)) examGrades.set(`${row.studentId}/${row.examId}`, row.score ?? row.totalScore);
  }
  for (const student of legacy) {
    const requiredLessons = completed.filter(lesson => !isStudentExempt(classroom, student.id, lesson));
    student.reportDailyRecords = requiredLessons.map(lesson => ({
      buoi: lesson.buoi ?? null, date: lesson.date ?? lesson.scheduledDate ?? null,
      attendance: lesson.studentAttendance?.[student.id] ?? null,
      score: lesson.studentScores?.[student.id] ?? null,
      evaluation: lesson.studentEvaluations?.[student.id] ?? '',
    }));
    setReportAttendance(student, classroom);
    const gradeRows = (definitions, grades, activityType, label) => definitions
      .filter(definition => !isStudentExempt(classroom, student.id, definition, activityType)).map(definition => ({
      title: definition.title, type: label, dueDate: definition.dueDate ?? null,
      score: grades.get(`${student.id}/${definition.id}`),
      maximum: definition.totalPoints ?? 10,
    })).filter(row => row.title && row.score != null);
    student.reportGrades = [...gradeRows(assignmentDefs, assignmentGrades, 'assignment', 'BTVN'),
      ...gradeRows(stageExams, examGrades, 'exam', 'Bài thi')];
  }
}

const receiptRef = (db, studentId, lessonId) => db.doc(`learnerReportSignatures/${studentId}/items/${lessonId}`);

async function loadRecipients(db, kind, id, resource, classroom, onlyStudentId, includeEmail = true, selectedIds) {
  const signatureReminder = kind === 'reportSignatureReminder';
  const ids = [...new Set(classroom.studentIds || [])]
    .filter(uid => (!onlyStudentId || uid === onlyStudentId) && (!selectedIds || selectedIds.has(uid))
      && validId(uid) && (kind === 'attendance'
        ? classroom.studentStatuses?.[uid]?.status !== 'withdrawn'
        : isStudentEligible(classroom, uid, resource, kind.startsWith('exam') ? 'exam' : kind.startsWith('assignment') ? 'assignment' : undefined)));
  if (ids.length === 0) return [];
  const results = new Map();
  const isAssignment = kind === 'assignment' || kind === 'assignmentGrade';
  const isExam = kind === 'exam' || kind === 'examGrade';
  const submitted = new Set();
  if (isAssignment || isExam) {
    const collection = isAssignment ? 'submissions' : 'examResults';
    const field = isAssignment ? 'assignmentId' : 'examId';
    const snapshot = await db.collection(collection).where(field, '==', id).get();
    for (const doc of snapshot.docs) {
      const row = doc.data();
      const learnerId = row.studentId || (isAssignment ? row.userId : undefined);
      results.set(learnerId, { data: row, ref: doc.ref });
      if (isAssignment ? ['submitted', 'graded'].includes(row.status)
        : ['completed', 'graded', 'submitted'].includes(row.status) ||
          ['pending', 'approved', 'completed'].includes(row.submissionState)) {
        submitted.add(learnerId);
      }
    }
  }
  const absences = new Map();
  if (kind === 'attendance') {
    const lessons = await db.collection('lessons').where('classId', '==', resource.classId).get();
    for (const doc of lessons.docs) {
      const lesson = doc.data();
      if (lesson.status !== 'completed' || attendanceModule(lesson.hocPhan) !== attendanceModule(resource.hocPhan)) continue;
      const date = timeMillis(lesson.date ?? lesson.scheduledDate);
      for (const [studentId, status] of Object.entries(lesson.studentAttendance || {})) {
        if (status !== 'absent' || isStudentExempt(classroom, studentId, lesson)) continue;
        const current = absences.get(studentId);
        const latest = current && !(date > current.date || (!Number.isFinite(current.date) && Number.isFinite(date)))
          ? current : { date, lessonId: doc.id };
        const sessions = current?.sessions || [];
        sessions.push({ buoi: lesson.buoi, date: lesson.date ?? lesson.scheduledDate });
        absences.set(studentId, { ...latest, count: sessions.length, sessions });
      }
    }
  }
  const profiles = await db.getAll(...ids.map(uid => db.collection('users').doc(uid)));
  const emails = includeEmail
    ? await loadStudentNotificationEmails(db, profiles.map(profile => [profile.id, profile.data()])) : new Map();
  const signatures = signatureReminder ? await db.getAll(...ids.map(uid => receiptRef(db, uid, id))) : [];
  const signedVersions = new Map(signatures.map(snapshot => [snapshot.ref.parent.parent.id, snapshot.data()?.version]));
  return profiles.map(profile => {
    const student = profile.data() || {};
    const { data: result, ref: resultRef } = results.get(profile.id) || {};
    const publishedGrade = kind === 'assignmentGrade' ? publishedAssignmentGrade(result) : publishedExamGrade(result);
    let reason = '';
    if (kind === 'assignment' && submitted.has(profile.id)) reason = 'Đã nộp bài tập';
    if (kind === 'exam' && submitted.has(profile.id)) reason = 'Đã nộp bài thi hoặc đang chờ duyệt';
    if ((kind === 'assignmentGrade' || kind === 'examGrade') && !publishedGrade) reason = 'Chưa công bố điểm';
    if (kind === 'report' && resource.periodicStudentReports?.[profile.id]?.isPublished !== true) reason = 'Chưa công bố báo cáo';
    if (signatureReminder) {
      const report = resource.periodicStudentReports?.[profile.id];
      if (!roles(student).includes('student')) reason = 'Tài khoản học viên không còn hợp lệ';
      else if (report?.isPublished !== true) reason = 'Chưa công bố báo cáo';
      else if (autoConfirmed(report, resource)) reason = 'Hệ thống đã tự xác nhận';
      else if (signedVersions.get(profile.id) === reportVersion(report)) reason = 'Học viên đã xác nhận';
    }
    const absence = absences.get(profile.id);
    if (kind === 'attendance' && (absence?.count || 0) <= absenceThreshold) reason = 'Chưa vượt mức 2 buổi vắng';
    const email = emails.get(profile.id) || '';
    if (includeEmail && !reason && !email) reason = 'Thiếu email nhận thông báo hợp lệ';
    return { id: profile.id, name: student.displayName || student.name || 'Học viên', reason, email, absence, result, resultRef,
      report: resource.periodicStudentReports?.[profile.id], version: mailVersion(kind, resource, result, profile.id, absence) };
  }).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

async function loadParentRecipients(db, kind, resourceId, resource, classroom, selectedParentId) {
  const learners = await loadRecipients(db, kind, resourceId, resource, classroom, undefined, false);
  const byId = new Map(learners.map(learner => [learner.id, learner]));
  const parents = [];
  if (selectedParentId) {
    parents.push(await db.collection('users').doc(selectedParentId).get());
  } else {
    const ids = [...byId.keys()];
    for (let offset = 0; offset < ids.length; offset += 30) {
      const snapshot = await db.collection('users').where('studentId', 'in', ids.slice(offset, offset + 30)).get();
      parents.push(...snapshot.docs);
    }
  }
  return parents.flatMap(parent => {
    const profile = parent.data();
    const learner = byId.get(profile?.studentId);
    if (!profile || !learner || !roles(profile).includes('parent')) return [];
    const email = typeof profile.personalEmail === 'string' ? profile.personalEmail.trim() : '';
    const reason = learner.report?.isPublished !== true ? 'Chưa công bố báo cáo'
      : validEmail(email) ? '' : 'Phụ huynh chưa có email cá nhân hợp lệ';
    return [{
      id: parent.id, name: profile.displayName || profile.name || 'Phụ huynh',
      reason, email, learner, version: learner.version,
    }];
  }).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

function canPreviewRecipient(kind, student) {
  return kind === 'attendance' ? (student.absence?.count || 0) > absenceThreshold : !student.reason;
}

async function recordMailWarnings(transaction, db, details, student, delivery) {
  const { kind, resource, resourceId } = details;
  if (isProjectReminder(kind)) {
    const accepted = new Set((delivery.accepted || []).map(email => email.toLowerCase()));
    const students = delivery.partial ? student.members.filter(member => accepted.has(member.email.toLowerCase())) : student.members;
    return recordAcademicWarnings(transaction, db, {
      ...details, kind: 'projectSubmission', students, projectWarning: student.projectWarning,
    });
  }
  if (kind === 'assignmentGrade' || kind === 'examGrade') {
    const assignment = kind === 'assignmentGrade';
    const readScore = assignment ? publishedAssignmentScore : publishedExamScore;
    if (!student.resultRef) return 0;
    const current = (await transaction.get(student.resultRef)).data();
    const score = readScore(current);
    const field = assignment ? 'assignmentId' : 'examId';
    const learnerId = current?.studentId || (assignment ? current?.userId : undefined);
    if (score === null || score !== readScore(student.result) || current[field] !== resourceId || learnerId !== student.id) return 0;
    const maximum = Number(resource.totalPoints ?? 10);
    const warningKind = assignment ? 'lowAssignmentScore' : 'lowExamScore';
    if (!meetsWarningThreshold(score, maximum)) {
      if (assignment && Number.isFinite(maximum) && maximum > 0) {
        await clearLowScoreResponse(transaction, db, resourceId, student.id, warningKind);
      }
      return 0;
    }
    return recordAcademicWarnings(transaction, db, { ...details, kind: warningKind, students: [student], score, maximum });
  }
  return recordAcademicWarnings(transaction, db, { ...details, students: [student] });
}

async function handleEducationMail(request) {
  const { db, uid, user } = await requireAccount(request, ['admin', 'teacher']);
  const { kind, resourceId, action, studentId, studentIds, requestId, previewStudentId, reminderNumbers, audience = 'students' } = request.data || {};
  if (!Object.hasOwn(templates, kind) || !validId(resourceId) || !['preview', 'send'].includes(action)) {
    throw new HttpsError('invalid-argument', 'Thông báo không hợp lệ.');
  }
  const isRiskWarning = kind === 'riskWarning';
  const signatureReminder = kind === 'reportSignatureReminder';
  const workReminder = isWorkReminder(kind);
  if (isRiskWarning && !roles(user).includes('admin')) {
    throw new HttpsError('permission-denied', 'Bạn không có quyền gửi cảnh báo theo dõi học tập.');
  }
  if (audience !== 'students' && (kind !== 'report' || audience !== 'parents')) {
    throw new HttpsError('invalid-argument', 'Nhóm người nhận không hợp lệ.');
  }
  const parents = audience === 'parents';
  const hasSelection = studentIds === undefined
    ? studentId === null || validId(studentId)
    : Array.isArray(studentIds) && studentIds.length > 0 && studentIds.every(validId);
  if (action === 'send' && (!validId(requestId) || !hasSelection)) {
    throw new HttpsError('invalid-argument', 'Chọn người nhận trước khi gửi.');
  }
  if (signatureReminder && (!Array.isArray(studentIds) || !studentIds.length || studentIds.length > 200 || !studentIds.every(validId))) {
    throw new HttpsError('invalid-argument', 'Chọn từ 1 đến 200 học viên để gửi nhắc xác nhận.');
  }
  const signatureSelection = signatureReminder ? new Set(studentIds) : undefined;
  const pcap = isPcapMail(kind);
  const stored = (await db.collection(templates[kind][0]).doc(resourceId).get()).data();
  if (!stored) throw new HttpsError('not-found', 'Không tìm thấy nội dung để gửi.');
  const risk = isRiskWarning ? await loadRiskWarning(db, resourceId, stored) : null;
  const resource = risk?.resource || (pcap ? { ...stored, classId: resourceId } : stored);
  if (kind === 'attendance' && !attendanceModule(resource?.hocPhan)) {
    throw new HttpsError('failed-precondition', 'Vui lòng tải lại trang và chọn học phần cần gửi cảnh báo.');
  }
  const direct = directStudentIds(resource).length > 0 && ['assignment', 'exam'].includes(kind);
  if (!risk && !direct && !validId(resource?.classId)) throw new HttpsError('not-found', 'Không tìm thấy nội dung để gửi.');
  const classroom = risk ? { className: risk.className || 'Theo dõi học tập' }
    : pcap ? stored : direct ? audienceOf(resource) : (await db.collection('classes').doc(resource.classId).get()).data();
  if (!classroom) throw new HttpsError('not-found', 'Không tìm thấy lớp.');
  if (!roles(user).includes('admin') &&
      classroom.teacherId !== uid && !classroom.teacherIds?.includes(uid)) {
    throw new HttpsError('permission-denied', 'Bạn chỉ có thể gửi mail cho lớp mình phụ trách.');
  }

  if (kind === 'attendance' && classroom.attendanceRequired === false) {
    throw new HttpsError('failed-precondition', 'Lớp này không yêu cầu điểm danh.');
  }
  if (kind === 'attendance' && isClassClosed(classroom)) {
    throw new HttpsError('failed-precondition', 'Lớp đang tạm đóng. Đã tạm dừng gửi cảnh báo vắng học.');
  }

  const paper = kind === 'pcapMockReminder' ? await loadPcapMailPaper(db, request.data.paperKey) : null;
  const subjectId = resource.subjectId || classroom.subjectId;
  const subject = !pcap && validId(subjectId) ? (await db.collection('subjects').doc(subjectId).get()).data() : null;
  const details = risk ? {
    kind, subject: [templates[kind][1], risk.level].filter(Boolean).join(' · '), title: resource.title, className: classroom.className,
    intro: `Đây là email cảnh báo theo dõi học tập từ Coder’s Den. Mức độ hiện tại của bạn là ${risk.level || 'chưa xác định'}. Bạn có thể xem các chỉ số và lý do cảnh báo dưới đây, rồi trao đổi với giáo viên qua hồ sơ hỗ trợ.`,
    button: 'Mở hồ sơ hỗ trợ', url: `${origin}/student-care`, brand: 'Coder’s Den',
    sections: [
      { heading: 'Các chỉ số học tập', rows: risk.rows },
      { heading: 'Lý do nhận cảnh báo', rows: risk.signals },
    ],
  } : pcap ? pcapMailDetails(kind, classroom, origin, paper)
    : mailDetails(kind, resourceId, resource, classroom, subject?.subjectName || resource.subjectName || classroom.subjectName);
  const requestScope = kind === 'attendance' ? [resource.classId, attendanceModule(resource.hocPhan)]
    : parents ? [resourceId, 'parents'] : paper ? [resourceId, paper.key] : resourceId;
  const getRecipients = id => risk
    ? (!id || id === resourceId ? [{
      ...risk.recipient,
      reason: risk.reason || (risk.recipient.email ? '' : 'Thiếu email nhận thông báo hợp lệ'),
      recipientsLine: validEmail(risk.recipient.email) ? risk.recipient.email : '',
      version: JSON.stringify([risk.rows, risk.signals]),
      riskSignals: risk.signals,
      riskLevel: risk.level,
    }] : [])
    : pcap
    ? loadPcapMailRecipients({ db, kind, classroom, onlyStudentId: id, paper, origin, validId })
    : isProjectMail(kind)
    ? loadProjectRecipients(db, kind, resourceId, resource, classroom, id)
    : parents
    ? loadParentRecipients(db, kind, resourceId, resource, classroom, id)
    : loadRecipients(db, kind, resourceId, resource, classroom, id, true, signatureSelection);
  if (action === 'preview' && previewStudentId !== undefined) {
    if (!validId(previewStudentId)) {
      throw new HttpsError('invalid-argument', 'Học viên xem trước không hợp lệ.');
    }
    const [student] = await getRecipients(previewStudentId);
    if (!student || !canPreviewRecipient(kind, student)) {
      throw new HttpsError('failed-precondition', 'Chưa có mẫu email phù hợp cho học viên này.');
    }
    if (workReminder) await loadDeliveryStatuses(db, [student], kind, requestScope);
    if (kind === 'report') {
      const learner = student.learner || student;
      await loadReportContext(db, resource, classroom, [learner]);
      student.shareId = await findReportShare(db, resourceId, learner.id, resource.periodicStudentReports?.[learner.id]);
    }
    const { html, subject } = renderRecipientMail(details, student, resource, '');
    return { html, subject };
  }
  const recipients = await getRecipients();
  await loadDeliveryStatuses(db, recipients, kind, requestScope);
  if (action === 'preview') {
    const preview = renderMail(kind === 'report' ? { ...details, url: '' } : details,
      parents ? 'Quý phụ huynh' : 'Học viên', '');
    return {
      ...details,
      subject: preview.subject,
      html: preview.html,
      recipients: recipients.map(({ id, name, reason, absence, history, learner, recipientsLine }) => ({
        id, name, reason: reason || history.blocked, canPreview: canPreviewRecipient(kind, { reason, absence }),
        lastSentAt: history.lastSentAt, changed: history.changed, change: history.change,
        ...(workReminder ? { nextReminderNumber: history.nextReminderNumber } : {}),
        ...(learner ? { learnerId: learner.id, learnerName: learner.name } : {}),
        ...(recipientsLine ? { recipientsLine } : {}),
        ...(kind === 'attendance' ? { absenceCount: absence?.count || 0 } : {}),
      })),
    };
  }

  const selection = studentIds === undefined
    ? new Set(studentId === null ? recipients.map(student => student.id) : [studentId])
    : new Set(studentIds);
  const selected = recipients.filter(student => selection.has(student.id));
  const key = createHash('sha256').update(JSON.stringify([uid, kind, requestScope, requestId])).digest('hex');
  const sendRef = db.collection('educationMailRequests').doc(key);
  const available = selected.filter(student => !student.reason && !student.history.blocked);
  const eligible = workReminder && reminderNumbers != null
    ? available.filter(student => reminderNumbers[student.id] === student.history.nextReminderNumber)
    : available;
  if (!eligible.length && !workReminder) {
    const previous = (await sendRef.get()).data()?.summary;
    if (previous) return previous;
    throw new HttpsError('failed-precondition', 'Không có email mới để gửi. Vui lòng mở lại bảng để xem trạng thái mới nhất.');
  }

  if (kind === 'report') {
    const learners = new Map(eligible.map(student => {
      const learner = student.learner || student;
      return [learner.id, learner];
    }));
    await loadReportContext(db, resource, classroom, learners.values());
  }

  try {
    await sendRef.create({ kind, resourceId, createdAt: FieldValue.serverTimestamp() });
  } catch (error) {
    if (error.code !== 6) throw error;
    const previous = (await sendRef.get()).data()?.summary;
    if (previous) return previous;
    throw new HttpsError('already-exists', 'Lượt gửi này đã được tiếp nhận. Vui lòng chờ kết quả.');
  }

  const recordsResends = kind === 'pcapInactivity' || isRiskWarning;
  const recordsWarnings = ['assignment', 'exam', 'assignmentGrade', 'examGrade'].includes(kind)
    || recordsResends || isProjectReminder(kind);
  const summary = { sent: 0, skipped: selection.size - eligible.length, failed: [], failureCodes: [],
    ...(recordsWarnings ? { warningsCreated: 0 } : {}),
    ...(workReminder ? { remindersChanged: available.length - eligible.length } : {}),
    ...(recordsResends ? { warningsUpdated: 0 } : {}) };
  const connection = eligible.length ? await verifyEmailTransport(15000) : { success: true };
  if (!connection.success) {
    summary.failed = eligible.map(student => student.name);
    summary.failureCodes.push(connection.failure);
  }
  for (let offset = 0; connection.success && offset < eligible.length; offset += 4) {
    await Promise.all(eligible.slice(offset, offset + 4).map(async student => {
      const stillEligible = signatureReminder ? async transaction => {
        const [lessonSnap, classSnap, receiptSnap] = await transaction.getAll(
          db.doc(`lessons/${resourceId}`), db.doc(`classes/${resource.classId}`), receiptRef(db, student.id, resourceId),
        );
        const lesson = lessonSnap.data();
        const currentClass = classSnap.data();
        const report = lesson?.periodicStudentReports?.[student.id];
        return lesson?.classId === resource.classId && currentClass?.studentIds?.includes(student.id)
          && (roles(user).includes('admin') || currentClass.teacherId === uid || currentClass.teacherIds?.includes(uid))
          && isStudentEligible(currentClass, student.id, lesson)
          && report?.isPublished === true && !autoConfirmed(report, lesson) && reportVersion(report) === student.version
          && receiptSnap.data()?.version !== student.version;
      } : undefined;
      if (!await reserveDelivery(db, student, key, kind, stillEligible)) {
        summary.skipped++;
        if (workReminder) summary.remindersChanged++;
        return;
      }
      if (kind === 'report') {
        try {
          student.shareId = await writeReportShare(db, resourceId, student.learner || student, resource, details);
        } catch (error) {
          await finishDelivery(db, student, key, false);
          summary.failed.push(student.name);
          if (!summary.failureCodes.includes('reportShare')) summary.failureCodes.push('reportShare');
          warn('Could not prepare public report email', { code: error.code || 'unknown' });
          return;
        }
      }
      const message = renderRecipientMail(details, student, resource);
      const result = await sendEmail({ ...message, to: student.email, additionalRecipients: student.additionalRecipients, privateLog: true, timeoutMs: 15000 });
      const warningCount = await finishDelivery(db, student, key, result.success,
        recordsWarnings ? (transaction, at) => recordMailWarnings(transaction, db, {
          kind, resourceId, resource, classroom, actorId: uid,
          actorName: user.displayName || user.name || 'Giáo viên', at,
          reminderNumber: student.history.nextReminderNumber,
        }, student, result) : undefined);
      if (warningCount) summary.warningsCreated += warningCount;
      if (recordsResends && result.success && warningCount === 0) summary.warningsUpdated++;
      if (result.partial) {
        (summary.partial ||= []).push(student.name);
      } else if (result.success) summary.sent++;
      else {
        summary.failed.push(student.name);
        if (!summary.failureCodes.includes(result.failure)) summary.failureCodes.push(result.failure);
      }
    }));
  }
  if (summary.failed.length) warn('Education email delivery failed', { kind, failed: summary.failed.length, failureCodes: summary.failureCodes });
  await sendRef.update({ summary, completedAt: FieldValue.serverTimestamp() });
  return summary;
}

exports.educationMail = onCall({ secrets: [gmailUser, gmailAppPassword], timeoutSeconds: 540 }, handleEducationMail);

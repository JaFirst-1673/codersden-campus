const { createHash } = require('node:crypto');
const { timeMillis } = require('./examSchedule');
const { dateTime } = require('./educationMailDetails');
const { normalizeNotificationEmail, loadStudentNotificationEmails } = require('./notificationEmail');

const projectMailTemplates = {
  projectBrief: ['capstone_projects', 'Giao đề đồ án', 'Giáo viên đã giao đề đồ án. Hãy mở đồ án để xem yêu cầu và kế hoạch thực hiện.', 'Xem đề và phân công'],
  projectReminder: ['capstone_projects', 'Nhắc nộp đồ án', 'Giáo viên chưa ghi nhận bài nộp đồ án. Hãy mở đồ án để kiểm tra yêu cầu và nộp bài.', 'Mở đồ án'],
  projectGrade: ['capstone_projects', 'Đã công bố kết quả đồ án', 'Giáo viên đã công bố kết quả đồ án. Hãy mở đồ án để xem chi tiết.', 'Xem kết quả'],
  projectOverdue: ['capstone_projects', 'Nhắc đồ án quá hạn', 'Đã quá hạn nộp đồ án và vẫn còn phần chưa hoàn thành. Hãy kiểm tra tiến độ và liên hệ giáo viên nếu cần hỗ trợ.', 'Xem phần còn thiếu'],
};
const isProjectMail = kind => Object.hasOwn(projectMailTemplates, kind);
const isProjectReminder = kind => kind === 'projectReminder' || kind === 'projectOverdue';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const validId = value => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);
const sortedIds = ids => [...new Set(Array.isArray(ids) ? ids : [])].filter(validId).sort();
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const submittedAt = row => timeMillis(row?.submittedAt ?? row?.createdAt);
const scoreValue = row => row?.teacherScoreTotal ?? row?.score;
const hasScore = row => {
  const score = scoreValue(row);
  return (typeof score === 'number' || (typeof score === 'string' && score.trim())) && Number.isFinite(Number(score));
};

function resolveProjectRecipients({ kind, project, classroom, profiles, notificationEmails, submissions = [], reports = [], now = Date.now() }) {
  const active = new Set(sortedIds(classroom.studentIds)
    .filter(id => (classroom.studentStatuses?.[id]?.status || 'active') === 'active'));
  const isGroup = project.type === 'GROUP';
  const seen = new Map();
  const configured = new Map();
  for (const [index, group] of (isGroup && Array.isArray(project.groups) ? project.groups : []).entries()) {
    const ids = sortedIds(group?.memberIds);
    if (!ids.length) continue;
    const id = `group_${digest(ids)}`;
    for (const member of ids) seen.set(member, (seen.get(member) || 0) + 1);
    configured.set(id, { id, ids, name: group.name || `Nhóm ${index + 1}`, leaderId: group.leaderId });
  }
  const targets = isGroup
    ? [...configured.values(), ...[...active].filter(id => !seen.has(id)).map(id => ({ id, ids: [id], unassigned: true }))]
    : [...active].map(id => ({ id, ids: [id] }));
  const deadline = timeMillis(project.deadline);
  const weeks = project.requiresWeeklyProgress ? (Number(project.weeklyProgressCount) || 4) : 0;
  const submittedWeeks = new Map();
  for (const row of reports) {
    const week = Number(row.weekNumber);
    if (!Number.isInteger(week) || week < 1 || week > weeks || !row.submittedAt) continue;
    const existing = submittedWeeks.get(row.ownerId) || new Set();
    existing.add(week);
    submittedWeeks.set(row.ownerId, existing);
  }
  const gradeByMembers = new Map();
  const submittedByMembers = new Map();
  for (const row of submissions) {
    const ids = sortedIds(Array.isArray(row.memberIds) && row.memberIds.length ? row.memberIds : [row.studentId]);
    if (!ids.length) continue;
    const key = ids.join('/');
    const previous = submittedByMembers.get(key);
    if (!previous || (submittedAt(row) || 0) > (submittedAt(previous) || 0)) submittedByMembers.set(key, row);
    if (row.isPublished !== true || !hasScore(row)) continue;
    const grade = gradeByMembers.get(key);
    if (!grade || (timeMillis(row.publishedAt ?? row.gradedAt) || 0) >= (timeMillis(grade.publishedAt ?? grade.gradedAt) || 0)) {
      gradeByMembers.set(key, row);
    }
  }
  return targets.map(target => {
    const { id, ids, leaderId, unassigned } = target;
    const toId = ids.includes(leaderId) ? leaderId : ids[0];
    const members = [toId, ...ids.filter(member => member !== toId)].map(member => {
      const profile = profiles.get(member);
      return { id: member, name: profile?.displayName || profile?.name || 'Học viên',
        email: notificationEmails?.get(member) || normalizeNotificationEmail(profile?.personalEmail), leader: member === leaderId };
    });
    const emails = [...new Map(members.map(member => [member.email.toLowerCase(), member.email])).values()];
    const [to, ...additionalRecipients] = emails;
    const name = target.name || members[0].name;
    const key = ids.join('/');
    const submission = submittedByMembers.get(key);
    const grade = gradeByMembers.get(key);
    const topic = isGroup ? null : project.assignedTopics?.[toId];
    const completedWeeks = submittedWeeks.get(isGroup ? leaderId : toId)?.size || 0;
    const closed = project.status === 'completed';
    const incomplete = !submission || completedWeeks < weeks;
    const missing = members.filter(member => !member.email).map(member => member.name);
    const unavailable = isGroup && ids.some(member => !active.has(member) || seen.get(member) > 1);
    const reason = unassigned ? 'Học viên chưa được phân nhóm'
      : unavailable ? 'Kiểm tra thành viên trùng nhóm hoặc không còn học trong lớp'
        : kind === 'projectGrade' && !grade ? 'Chưa có điểm đã công bố'
          : kind === 'projectReminder' && (closed || submission) ? (submission ? 'Đã nộp đồ án' : 'Đồ án đã kết thúc')
            : kind === 'projectOverdue' && (closed || !Number.isFinite(deadline) || deadline >= now || !incomplete)
              ? (closed ? 'Đồ án đã kết thúc' : !Number.isFinite(deadline) ? 'Chưa đặt hạn nộp' : deadline >= now ? 'Chưa quá hạn nộp' : 'Đã hoàn thành bài nộp và tiến độ')
              : missing.length ? `Thiếu email nhận thông báo hợp lệ của ${missing.join(', ')}` : '';
    const statusRows = [['Bài nộp cuối', submission ? 'Đã nộp' : 'Chưa nộp'], ['Phiếu tiến độ', weeks ? `${completedWeeks}/${weeks} tuần` : '']];
    const groupRows = isGroup && !unassigned ? [['Nhóm', name], ['Nhóm trưởng', members.find(member => member.leader)?.name],
      ['Thành viên', members.map(member => member.name).join(', ')]] : [];
    const sections = [{ heading: 'Người nhận đồ án', rows: groupRows }];
    if (kind === 'projectBrief' && topic?.title) sections.push({ heading: 'Đề tài được giao', rows: [['Đề tài', topic.title]] });
    if (kind === 'projectGrade' && grade) {
      const maximum = (project.teacherRubric || []).reduce((sum, category) => sum + (category.items || [])
        .reduce((subtotal, item) => subtotal + (Number(item.maxPoints) || 0), 0), 0) || 10;
      sections.push({ heading: 'Kết quả', rows: [
        ['Bài đã nộp', grade.projectName || grade.title],
        [isGroup ? 'Điểm đồ án của nhóm' : 'Điểm đồ án', `${number.format(Number(scoreValue(grade)))} / ${number.format(maximum)} điểm`],
        ['Nộp bài lúc', dateTime(grade.submittedAt)],
        ['Công bố lúc', dateTime(grade.publishedAt ?? project.publishedAt)],
      ] });
    }
    const reminder = isProjectReminder(kind);
    if (reminder) sections.push({ heading: 'Tình trạng làm đồ án', rows: statusRows });
    const content = kind === 'projectBrief' ? [['Yêu cầu đồ án', project.description], ['Yêu cầu đề tài', topic?.description]]
      : kind === 'projectGrade' ? [['Nhận xét của giáo viên', grade?.teacherFeedback]] : [];
    const version = digest([kind, name, leaderId, members.map(({ name, email, leader }) => ({ name, email, leader })), project.title, deadline, sections, content,
      kind === 'projectBrief' ? project.promptPdf : null]);
    const groupNote = isGroup && !unassigned ? ` Nhóm: ${name}.` : '';
    const projectWarning = reminder ? {
      topic: submission ? 'Đồ án quá hạn và còn thiếu báo cáo tiến độ' : 'Chưa nộp đồ án',
      description: submission
        ? `Giáo viên đã gửi email nhắc đồ án quá hạn. Đã nộp ${completedWeeks}/${weeks} báo cáo tiến độ tuần.${groupNote}`
        : `Giáo viên đã gửi email nhắc nộp đồ án. Hệ thống chưa ghi nhận bài nộp cuối.${groupNote}`,
    } : null;
    return { id, name, email: to, additionalRecipients, reason, version, sections, content, members, projectWarning,
      isGroup: isGroup && !unassigned, recipientsLine: isGroup && !unassigned
        ? `Gửi riêng · ${members.map(member => member.name).join(', ')}`
        : '' };
  }).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

async function loadProjectRecipients(db, kind, projectId, project, classroom, onlyId) {
  const studentIds = sortedIds(classroom.studentIds);
  const byProject = collection => db.collection(collection).where('projectId', '==', projectId).get();
  const [users, submissions, reports] = await Promise.all([
    studentIds.length ? db.getAll(...studentIds.map(id => db.collection('users').doc(id))) : [],
    kind !== 'projectBrief' ? byProject('capstone_submissions') : null,
    project.requiresWeeklyProgress && isProjectReminder(kind) ? byProject('weekly_progress_reports') : null,
  ]);
  const profiles = new Map(users.map(doc => [doc.id, doc.data()]));
  return resolveProjectRecipients({
    kind, project, classroom,
    profiles, notificationEmails: await loadStudentNotificationEmails(db, profiles),
    submissions: submissions?.docs.map(doc => doc.data()),
    reports: reports?.docs.map(doc => doc.data()),
  }).filter(target => !onlyId || target.id === onlyId);
}

module.exports = { isProjectMail, isProjectReminder, loadProjectRecipients, projectMailTemplates, resolveProjectRecipients };

const { createHash } = require('node:crypto');
const { examOpensAt, examClosesAt, timeMillis } = require('./examSchedule');
const { isPcapMail } = require('./pcapMail');
const { isProjectReminder } = require('./projectMail');
const { reportVersion } = require('./reportSignature');

const sendLeaseMs = 10 * 60 * 1000;
const isWorkReminder = kind => kind === 'assignment' || kind === 'exam' || kind === 'reportSignatureReminder' || isProjectReminder(kind);
const digest = data => createHash('sha256').update(JSON.stringify(data, (_, value) => (
  value && Object.prototype.toString.call(value) === '[object Object]'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
    : value
))).digest('hex');

const changeReasons = {
  assignment: 'Hạn nộp hoặc nội dung bài tập đã thay đổi',
  assignmentGrade: 'Điểm hoặc nhận xét bài tập đã thay đổi',
  exam: 'Lịch thi hoặc thông tin bài thi đã thay đổi',
  examGrade: 'Điểm hoặc nhận xét bài thi đã thay đổi',
  report: 'Nội dung báo cáo đã thay đổi',
  pcapInactivity: 'Tình trạng ôn tập đã thay đổi',
  pcapMockGrade: 'Có kết quả của lượt thi mới',
  riskWarning: 'Các tín hiệu học tập đã thay đổi',
  projectBrief: 'Đề bài, hạn nộp hoặc danh sách người nhận đã thay đổi',
  projectReminder: 'Hạn nộp, tiến độ hoặc danh sách người nhận đã thay đổi',
  projectGrade: 'Kết quả hoặc danh sách người nhận đã thay đổi',
  projectOverdue: 'Hạn nộp, tiến độ hoặc danh sách người nhận đã thay đổi',
};

function mailVersion(kind, resource, result, studentId, absence) {
  switch (kind) {
    case 'attendance':
      return digest(absence?.count || 0);
    case 'assignment':
      return digest([resource.title, timeMillis(resource.dueDate), resource.content,
        resource.mcQuestions, resource.essayQuestions, resource.codeProblems]);
    case 'exam':
      return digest([resource.title, examOpensAt(resource), examClosesAt(resource), resource.durationMinutes ?? resource.duration]);
    case 'report': {
      const report = resource.periodicStudentReports?.[studentId];
      const contents = [report?.reviewContent, report?.kienThucDaHoc, report?.kienThucSapHoc, report?.attachedGrades];
      if (report?.publicationVersion) contents.push(report.publicationVersion);
      return digest(contents);
    }
    case 'reportSignatureReminder':
      return reportVersion(resource.periodicStudentReports?.[studentId]);
    default:
      return digest([result?.grade ?? result?.score ?? (kind === 'examGrade' ? result?.totalScore : undefined),
        result?.generalFeedback || result?.teacherFeedback || '',
        result?.itemizedGrades, resource.totalPoints]);
  }
}

function deliveryRef(db, kind, scope, studentId) {
  return db.collection('educationMailDeliveries').doc(digest([kind, scope, studentId]));
}

function sentCount(history) {
  return history?.sentCount ?? (history?.sentAt ? 1 : 0);
}

function blockReason(history, version, now, kind) {
  if (history?.pendingUntil > now) return 'Đang gửi email';
  if (history?.version === version && kind !== 'riskWarning' && !isPcapMail(kind) && !isWorkReminder(kind)) {
    return 'Nội dung chưa thay đổi kể từ lần gửi trước';
  }
  return '';
}

function deliveryStatus(history, student, kind, now, oldOverdue) {
  if (isWorkReminder(kind)) {
    return {
      lastSentAt: Math.max(history?.sentAt || 0, oldOverdue?.sentAt || 0) || null,
      blocked: blockReason(history, student.version, now, kind) || blockReason(oldOverdue, student.version, now, kind),
      changed: false,
      change: '',
      nextReminderNumber: sentCount(history) + sentCount(oldOverdue) + 1,
    };
  }
  // Recognize deliveries created before the report digest included publicationVersion.
  const report = student.learner?.report || student.report;
  if (kind === 'report' && report?.publicationVersion && history?.sentAt >= report.lastUpdated?.toMillis?.()) {
    const oldVersion = digest([report.reviewContent, report.kienThucDaHoc, report.kienThucSapHoc, report.attachedGrades]);
    if (history.version === oldVersion) history = { ...history, version: student.version };
  }
  const blocked = blockReason(history, student.version, now, kind);
  const lastSentAt = history?.sentAt || null;
  const changed = Boolean(lastSentAt && history.version !== student.version);
  const change = !changed ? '' : kind === 'attendance'
    ? `Số buổi vắng thay đổi từ ${history.absenceCount} thành ${student.absence?.count || 0} buổi`
    : changeReasons[kind];
  return { lastSentAt, blocked, changed, change };
}

async function reserveDelivery(db, student, requestKey, kind, stillEligible) {
  return db.runTransaction(async transaction => {
    const history = (await transaction.get(student.delivery)).data();
    const oldOverdue = student.oldOverdueDelivery ? (await transaction.get(student.oldOverdueDelivery)).data() : undefined;
    const now = Date.now();
    const status = deliveryStatus(history, student, kind, now, oldOverdue);
    if (status.blocked || (isWorkReminder(kind) && status.nextReminderNumber !== student.history.nextReminderNumber)) return false;
    if (stillEligible && !await stillEligible(transaction)) return false;
    transaction.set(student.delivery, { pendingUntil: now + sendLeaseMs, pendingRequest: requestKey }, { merge: true });
    return true;
  });
}

async function finishDelivery(db, student, requestKey, sent, onSent) {
  return db.runTransaction(async transaction => {
    const history = (await transaction.get(student.delivery)).data();
    if (history?.pendingRequest !== requestKey) return;
    const update = { pendingUntil: null, pendingRequest: null };
    let outcome;
    if (sent) {
      update.version = student.version;
      update.sentAt = Date.now();
      if (student.history?.nextReminderNumber) update.sentCount = sentCount(history) + 1;
      update.absenceCount = student.absence?.count ?? null;
      if (onSent) outcome = await onSent(transaction, new Date(update.sentAt));
    }
    transaction.update(student.delivery, update);
    return outcome;
  });
}

async function loadDeliveryStatuses(db, recipients, kind, scope) {
  if (!recipients.length) return;
  const refs = recipients.flatMap(student => {
    // Both project reminders share one counter. Include prior overdue deliveries recorded under the old key.
    student.delivery = deliveryRef(db, isProjectReminder(kind) ? 'projectReminder' : kind, scope, student.id);
    if (!isProjectReminder(kind)) return [student.delivery];
    student.oldOverdueDelivery = deliveryRef(db, 'projectOverdue', scope, student.id);
    return [student.delivery, student.oldOverdueDelivery];
  });
  const snapshots = await db.getAll(...refs);
  const histories = new Map(snapshots.map(snapshot => [snapshot.id, snapshot.data()]));
  const now = Date.now();
  for (const student of recipients) {
    student.history = deliveryStatus(histories.get(student.delivery.id), student, kind, now, histories.get(student.oldOverdueDelivery?.id));
  }
}

module.exports = { deliveryRef, deliveryStatus, finishDelivery, isWorkReminder, loadDeliveryStatuses, mailVersion, reserveDelivery };

const { createHash } = require('node:crypto');
const { FieldValue } = require('firebase-admin/firestore');
const { examClosesAt } = require('./examSchedule');
const { dateTime } = require('./educationMailDetails');

const warningTopics = {
  assignment: 'Chưa nộp bài tập',
  exam: 'Chưa nộp bài thi',
  lowExamScore: 'Điểm bài thi từ 5/10 trở xuống',
  lowAssignmentScore: 'Điểm bài tập từ 5/10 trở xuống',
  attendance: 'Vắng từ 3 buổi trong học phần',
  riskWarning: 'Cần theo dõi tiến độ học tập',
};
const scoreFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
const publishedExamGrade = result => result?.status === 'graded' &&
  (result.isPublished ?? Boolean(result.gradedAt)) === true;
const publishedAssignmentGrade = result => result?.status === 'graded' && Boolean(result.gradedAt);

function validScore(raw) {
  if ((typeof raw !== 'number' && typeof raw !== 'string') || (typeof raw === 'string' && !raw.trim())) return null;
  const score = Number(raw);
  return Number.isFinite(score) && score >= 0 ? score : null;
}

const publishedExamScore = result => publishedExamGrade(result) ? validScore(result.score ?? result.totalScore) : null;
const publishedAssignmentScore = result => publishedAssignmentGrade(result) ? validScore(result.grade) : null;
const meetsWarningThreshold = (score, maximum) => score !== null && Number.isFinite(maximum) && maximum > 0 && score <= maximum / 2;

function warningRef(db, kind, resourceId, studentId) {
  const hash = createHash('sha256').update(JSON.stringify([kind, resourceId, studentId])).digest('hex');
  return { hash, ref: db.collection('risk_cases').doc(`academic_${hash}`) };
}

async function clearLowScoreResponse(transaction, db, resourceId, studentId, kind = 'lowExamScore') {
  const { ref } = warningRef(db, kind, resourceId, studentId);
  const current = (await transaction.get(ref)).data();
  if (current && current.requiresResponse !== false) {
    transaction.update(ref, { requiresResponse: false, updatedAt: FieldValue.serverTimestamp() });
  }
}

async function recordAcademicWarnings(transaction, db, { kind, resourceId, students, ...details }) {
  const cases = await Promise.all(students.map(async student => {
    const scope = kind === 'pcapInactivity' ? [resourceId, student.version] : resourceId;
    const { hash, ref } = warningRef(db, kind, scope, student.id);
    const existing = (await transaction.get(ref)).data();
    return { student, hash, ref, existing };
  }));
  return cases.filter(item => writeAcademicWarning(transaction, { ...details, kind, resourceId, ...item })).length;
}

async function recordAcademicWarning(transaction, db, { student, ...details }) {
  return (await recordAcademicWarnings(transaction, db, { ...details, students: [student] })) > 0;
}

function writeAcademicWarning(transaction, { kind, resourceId, resource, classroom, student,
  actorId, actorName, at, score, maximum, absenceCount, projectWarning, reminderNumber, hash, ref, existing }) {
  const pcapWarning = kind === 'pcapInactivity' ? student.pcapWarning : null;
  const isAttendance = kind === 'attendance';
  const isLowScore = kind === 'lowExamScore' || kind === 'lowAssignmentScore';
  const requiresResponse = kind !== 'riskWarning' && (!isAttendance || absenceCount >= 3);
  if (isAttendance && !requiresResponse && !existing) return false;
  const title = pcapWarning ? 'Ôn luyện PCAP' : isAttendance ? `Điểm danh · Học phần ${resource.hocPhan}`
    : resource.title || (projectWarning ? 'Đồ án' : kind === 'assignment' || kind === 'lowAssignmentScore' ? 'Bài tập' : 'Bài thi');
  const scoreLabel = isLowScore ? `${scoreFormat.format(score)} / ${scoreFormat.format(maximum)} điểm` : '';
  const riskSummary = kind === 'riskWarning'
    ? [`Mức độ theo dõi: ${student.riskLevel}`, ...student.riskSignals.map(([label, value]) => `${label}: ${value}`)].join(' · ')
    : '';
  const description = riskSummary || pcapWarning?.description || projectWarning?.description || (isAttendance ? `Đã ghi nhận ${absenceCount} buổi vắng trong học phần này. Mỗi học phần được vắng tối đa 2 buổi.`
    : isLowScore ? `Điểm đã công bố là ${scoreLabel}, thuộc ngưỡng cảnh báo từ 5 điểm trở xuống trên thang 10.`
      : 'Giáo viên đã gửi email nhắc học viên nộp bài.');
  const due = projectWarning ? resource.deadline
    : kind === 'assignment' || kind === 'lowAssignmentScore' ? resource.dueDate
      : kind === 'exam' || kind === 'lowExamScore' ? examClosesAt(resource) : null;
  const log = {
    id: `${hash.slice(0, 12)}_${at.getTime()}_${score ?? absenceCount ?? 'mail'}`,
    kind: 'created', isSystemLog: true,
    note: reminderNumber > 1 ? `Đã gửi email cảnh báo lần ${reminderNumber} cho “${title}”.`
      : riskSummary ? `${existing ? 'Đã gửi lại' : 'Đã gửi'} email cảnh báo học tập. ${description}`
      : pcapWarning && existing ? `Đã gửi lại email nhắc ôn PCAP. ${description}` : description,
    createdBy: actorName, createdAt: at, isTeacher: true,
  };
  const caseData = {
    topic: pcapWarning?.topic || projectWarning?.topic || warningTopics[kind],
    resourceTitle: title,
    className: classroom.className || 'Lớp học',
    module: pcapWarning?.module || (resource.hocPhan == null ? '' : String(resource.hocPhan)),
    dueAt: dateTime(due),
    score: scoreLabel,
    ...(isAttendance ? { absenceCount: `${absenceCount} buổi` } : {}),
    description,
  };
  if (existing) {
    if ((isLowScore && existing.caseData?.score === scoreLabel && existing.requiresResponse !== false)
        || (isAttendance && existing.caseData?.absenceCount === caseData.absenceCount)) return false;
    transaction.update(ref, { caseData, requiresResponse, updatedAt: FieldValue.serverTimestamp(), progressLogs: FieldValue.arrayUnion(log) });
    return false;
  }
  transaction.create(ref, {
    caseId: `CB-${hash.slice(0, 10).toUpperCase()}`, caseType: 'academic_warning', caseData,
    studentId: student.id, studentName: student.name, classId: resource.classId, className: caseData.className,
    status: 'new_request', requiresResponse, source: { kind, resourceId },
    createdBy: actorId, createdByName: actorName, responsibleId: actorId, responsibleName: actorId ? actorName : null,
    createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), progressLogs: [log],
  });
  return true;
}

module.exports = { clearLowScoreResponse, meetsWarningThreshold, publishedAssignmentGrade, publishedAssignmentScore,
  publishedExamGrade, publishedExamScore, recordAcademicWarning, recordAcademicWarnings };

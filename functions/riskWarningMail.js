const { isClassClosed, isStudentEligible } = require('./studentPause');
const { timeMillis } = require('./examSchedule');
const { roles } = require('./proctoring/policy');
const { loadStudentNotificationEmails } = require('./notificationEmail');

const dayMs = 86400000;
const trendWindowMs = 14 * dayMs;
const average = values => values.reduce((sum, score) => sum + score, 0) / values.length;
const scoreLabel = score => score == null ? 'Chưa ghi nhận' : `${Number(score.toFixed(1))}/10`;
const percentLabel = rate => rate == null ? 'Chưa ghi nhận' : `${rate}%`;

function metricTrend(points, now, threshold) {
  const recentStart = now - trendWindowMs;
  const previousStart = recentStart - trendWindowMs;
  const recent = points.filter(({ date }) => date >= recentStart).map(({ value }) => value);
  const previous = points.filter(({ date }) => date >= previousStart && date < recentStart).map(({ value }) => value);
  if (recent.length < 2 || previous.length < 2) return null;
  const drop = average(previous) - average(recent);
  if (drop > threshold) return 'falling';
  if (drop < -threshold) return 'improving';
  return 'stable';
}

function trendLabel(trends) {
  if (trends.includes('falling')) return 'Đang giảm';
  if (trends.includes('improving')) return 'Cải thiện';
  if (trends.includes('stable')) return 'Ổn định';
  return 'Chưa đủ dữ liệu';
}

function riskWarningSignals({ attendanceRate, avgScore, submissionRate, pcapStatus }) {
  return [
    attendanceRate != null && attendanceRate < 70 && ['Chuyên cần thấp', `${percentLabel(attendanceRate)} (ngưỡng theo dõi dưới 70%)`],
    avgScore != null && avgScore <= 5 && ['Điểm trung bình buổi học thấp', `${scoreLabel(avgScore)} (ngưỡng theo dõi từ 5/10 trở xuống)`],
    submissionRate != null && submissionRate < 70 && ['Tỷ lệ nộp bài thấp', `${percentLabel(submissionRate)} (ngưỡng theo dõi dưới 70%)`],
    pcapStatus === 'Ngừng luyện' && ['Ôn luyện PCAP', 'Hơn 7 ngày chưa ghi nhận hoạt động'],
  ].filter(Boolean);
}

async function loadRiskWarning(db, studentId, profile, now = Date.now()) {
  const [enrolled, emails] = await Promise.all([
    db.collection('classes').where('studentIds', 'array-contains', studentId).get(),
    loadStudentNotificationEmails(db, [[studentId, profile]]),
  ]);
  const classrooms = new Map(enrolled.docs.map(doc => [doc.id, doc.data()]).filter(([, classroom]) =>
    !isClassClosed(classroom) && isStudentEligible(classroom, studentId, { date: now })));
  const className = [...classrooms.values()].map(classroom => classroom.className || 'Lớp học').sort().join(', ');
  const recipient = {
    id: studentId,
    name: profile.displayName || profile.name || 'Học viên',
    email: emails.get(studentId) || '',
  };
  const resource = {
    classId: classrooms.size === 1 ? classrooms.keys().next().value : null,
    title: 'Cảnh báo theo dõi học tập',
  };
  if (!roles(profile).includes('student') || !classrooms.size) {
    return { resource, className, recipient, signals: [], rows: [], reason: 'Học viên hiện không có lớp đang học.' };
  }
  const classDocuments = collection => Promise.all([...classrooms.keys()].map(classId =>
    db.collection(collection).where('classId', '==', classId).get()))
    .then(snapshots => snapshots.flatMap(snapshot => snapshot.docs));
  const [lessons, assignments, submissions, progress] = await Promise.all([
    classDocuments('lessons'), classDocuments('assignments'),
    db.collection('submissions').where('studentId', '==', studentId).get(),
    db.collection('pcap_progress').doc(studentId).get(),
  ]);
  const attendance = [];
  const scores = [];
  for (const doc of lessons) {
    const lesson = doc.data();
    if (!isStudentEligible(classrooms.get(lesson.classId), studentId, lesson)) continue;
    const status = lesson.studentAttendance?.[studentId];
    const date = timeMillis(lesson.date || lesson.createdAt);
    if (classrooms.get(lesson.classId)?.attendanceRequired !== false && ['present', 'late', 'absent'].includes(status)) {
      attendance.push({ date, value: status === 'absent' ? 0 : 100 });
    }
    const score = lesson.studentScores?.[studentId];
    if (Number.isFinite(score)) scores.push({ date, value: score });
  }
  const pastDue = assignments.filter(doc => {
    const assignment = doc.data();
    return timeMillis(assignment.dueDate) < now
      && isStudentEligible(classrooms.get(assignment.classId), studentId, assignment, 'assignment');
  });
  const submitted = new Set(submissions.docs.map(doc => doc.data())
    .filter(row => ['submitted', 'graded'].includes(row.status) || (!row.status && Boolean(row.submittedAt || row.submissionDate)))
    .map(row => row.assignmentId));
  const submissionPoints = pastDue.map(doc => ({
    date: timeMillis(doc.data().dueDate), value: submitted.has(doc.id) ? 100 : 0,
  }));
  const latestPractice = Math.max(-Infinity, ...(progress.data()?.activity?.dates || [])
    .map(timeMillis).filter(Number.isFinite));
  const attendanceRate = attendance.length ? Math.round(average(attendance.map(point => point.value))) : null;
  const avgScore = scores.length ? average(scores.map(point => point.value)) : null;
  const submissionRate = submissionPoints.length ? Math.round(average(submissionPoints.map(point => point.value))) : null;
  const pcapStatus = !Number.isFinite(latestPractice) ? 'Chưa tham gia'
    : Math.floor((now - latestPractice) / dayMs) > 7 ? 'Ngừng luyện' : 'Đang luyện';
  const trend = trendLabel([
    metricTrend(attendance, now, 15),
    metricTrend(scores, now, 2),
    metricTrend(submissionPoints, now, 15),
  ]);
  const signals = riskWarningSignals({
    attendanceRate, avgScore, submissionRate, pcapStatus,
  });
  const level = signals.length >= 2 ? 'Nguy cơ cao' : signals.length === 1 ? 'Cần chú ý' : 'Ổn định';
  const rows = [
    ['Mức độ theo dõi', level],
    ['Lớp đang học', className],
    ['Chuyên cần', percentLabel(attendanceRate)],
    ['Điểm trung bình buổi học', scoreLabel(avgScore)],
    ['Tỷ lệ nộp bài đã đến hạn', percentLabel(submissionRate)],
    ['Trạng thái ôn luyện PCAP', pcapStatus],
    ['Xu hướng học tập', trend],
  ];
  return { resource, className, recipient, signals, level, rows,
    reason: signals.length ? '' : 'Dữ liệu hiện tại chưa có dấu hiệu cần gửi cảnh báo.' };
}

module.exports = { loadRiskWarning, riskWarningSignals };

const { examOpensAt, examClosesAt, timeMillis } = require('./examSchedule');

const vietnamZone = 'Asia/Ho_Chi_Minh';
const calendarDate = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: vietnamZone });
const clock = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: vietnamZone });
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

function dateTime(value) {
  const millis = timeMillis(value);
  return Number.isFinite(millis) ? `${clock.format(millis)} · ${calendarDate.format(millis)}` : '';
}

function dayLabel(value) {
  const millis = timeMillis(value);
  return Number.isFinite(millis) ? calendarDate.format(millis) : '';
}

function scoreLabel(score, maximum) {
  if (score == null || score === '' || !Number.isFinite(Number(score))) return '';
  return maximum != null && maximum !== '' && Number(maximum) > 0
    ? `${number.format(score)} / ${number.format(maximum)} điểm` : `${number.format(score)} điểm`;
}

function durationLabel(value) {
  if (!Number.isFinite(Number(value)) || Number(value) <= 0) return '';
  return `${number.format(value)} phút`;
}

function plainExcerpt(value, maxLength = 700) {
  if (typeof value !== 'string') return '';
  const text = value.replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ').replace(/&(?:nbsp|amp|lt|gt|quot|#39);/gi, entity => ({
      '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'",
    })[entity.toLowerCase()]).replace(/\s+/g, ' ').trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trimEnd()}…` : text;
}

const formatNames = {
  mc: 'Trắc nghiệm', essay: 'Tự luận', code: 'Thực hành code', file: 'Nộp link hoặc tệp', hkico: 'HKICO',
};

function formatLabel(value) {
  if (typeof value !== 'string') return '';
  return [...new Set(value.replace(/file_(?:link|upload)/g, 'file').split('_')
    .map(part => formatNames[part]).filter(Boolean))].join(' + ');
}

function resourceRows(kind, resource, classroom, subjectName) {
  const rows = [
    ['Lớp học', classroom.className || 'Lớp học'],
    ['Môn học', subjectName],
    ['Học phần', resource.hocPhan],
  ];
  if (kind === 'assignment' || kind === 'assignmentGrade') {
    rows.push(['Hình thức', formatLabel(resource.assignmentFormat)],
      ['Ngày giao bài', dayLabel(resource.createdAt)],
      ['Hạn nộp', dateTime(resource.dueDate) || 'Chưa đặt hạn'],
      ['Thời lượng làm bài', durationLabel(resource.durationMinutes ?? resource.duration)],
      ['Điểm tối đa', scoreLabel(resource.totalPoints ?? 10)]);
  }
  if (kind === 'exam' || kind === 'examGrade') {
    rows.push(['Hình thức', formatLabel(resource.examFormat)],
      ['Mở phòng thi', dateTime(examOpensAt(resource)) || 'Chưa đặt lịch'],
      ['Hạn vào thi', dateTime(examClosesAt(resource)) || 'Chưa đặt hạn'],
      ['Thời lượng làm bài', durationLabel(resource.durationMinutes ?? resource.duration)],
      ['Điểm tối đa', scoreLabel(resource.totalPoints ?? 10)]);
  }
  return rows;
}

function recipientSections(kind, student, resource) {
  if (kind === 'assignmentGrade' || kind === 'examGrade') {
    const result = student.result || {};
    const isExam = kind === 'examGrade';
    const start = timeMillis(result.startedAt);
    const submissionTime = isExam
      ? result.submissionRequestedAt ?? result.submittedAt ?? result.completedAt : result.submittedAt ?? result.submissionDate;
    const finish = timeMillis(submissionTime);
    const duration = Number.isFinite(start) && finish > start ? Math.max(1, Math.round((finish - start) / 60000)) : null;
    const score = isExam ? result.score ?? result.totalScore : result.grade;
    const rows = [
      ['Điểm đã công bố', scoreLabel(score, resource.totalPoints ?? 10)],
      ['Bắt đầu làm bài', dateTime(start)],
      ['Nộp bài lúc', dateTime(finish)],
      ['Thời gian làm thực tế', durationLabel(duration)],
      ['Công bố điểm lúc', dateTime(result.gradedAt)],
      ['Nhận xét giáo viên', plainExcerpt(result.generalFeedback || result.teacherFeedback)],
    ];
    return [{ heading: 'Kết quả của bạn', rows }];
  }

  if (kind === 'report' && student.report?.isPublished === true) {
    const report = student.report;
    const attendance = student.reportAttendance;
    const rows = [
      ['Công bố báo cáo lúc', dateTime(report.publishedAt ?? report.lastUpdated)],
      ['Điểm tổng kết', scoreLabel(report.finalSummary?.gpa10 ?? report.gpa10 ?? report.finalGrade, 10)],
      ['Xếp loại', report.finalSummary?.letter ?? report.letter],
      ['Chuyên cần', attendance?.total ? `${attendance.present}/${attendance.total} buổi có mặt hoặc đi trễ (${number.format(100 * attendance.present / attendance.total)}%)` : ''],
      ['Chưa điểm danh', attendance?.missing ? `${attendance.missing} buổi` : ''],
      ['Vắng', attendance?.total && attendance.absent != null ? `${attendance.absent} buổi` : ''],
      ['Vắng có phép', attendance?.total && attendance.excused != null ? `${attendance.excused} buổi` : ''],
    ];
    const grades = (student.reportGrades || []).map(grade =>
      [grade.title, scoreLabel(grade.score, grade.maximum)]);
    return [{ heading: 'Tóm tắt báo cáo', rows },
      { heading: 'Điểm bài tập và bài thi đã công bố', rows: grades }];
  }

  if (kind === 'attendance' && student.absence) {
    return [{ heading: 'Tình hình chuyên cần', rows: [
      ['Số buổi vắng', `${student.absence.count} buổi`],
      ['Giới hạn', '2 buổi mỗi học phần'],
      ['Những buổi vắng', [...(student.absence.sessions || [])].sort((a, b) => Number(a.buoi) - Number(b.buoi)).map(lesson =>
        [lesson.buoi != null ? `Buổi ${lesson.buoi}` : '', dayLabel(lesson.date)].filter(Boolean).join(' · ')
      ).filter(Boolean).join('; ')],
    ] }];
  }
  return [];
}

module.exports = { dateTime, dayLabel, resourceRows, recipientSections };

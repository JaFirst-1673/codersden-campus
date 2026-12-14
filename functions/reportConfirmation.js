// Keep in sync with src/utils/reportConfirmation.js (separate Firebase deployment).
const cutoff = Date.parse('2026-12-10T00:00:00+07:00');

function autoConfirmed(report, lesson) {
  if (report?.isPublished !== true) return false;
  // TE-C-PA-1518-2023LTWD-0011 includes republished reports from HP4–7.
  if (lesson?.classId === 's9yBMcaLYbpsLyA10Fl9' && [4, 5, 6, 7].includes(Number(lesson.hocPhan))) return true;
  const date = report.publishedAt ?? report.lastUpdated;
  const time = date?.toMillis?.() ?? (date instanceof Date ? date.getTime()
    : typeof date === 'string' ? Date.parse(date) : date);
  return Number.isFinite(time) && time > 0 && time < cutoff;
}

module.exports = { autoConfirmed };

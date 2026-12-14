const localDateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
});

function studentPauseDate(value) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const time = typeof value?.toMillis === 'function' ? value.toMillis()
    : value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(time) ? localDateFormat.format(time) : '';
}

const isClassClosed = classroom => Boolean(classroom?.attendancePause?.from && !classroom.attendancePause.until);

function isClassLessonPaused(classroom, lesson) {
  const date = lesson?.date ?? lesson?.scheduledDate;
  const startsAt = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? Date.parse(`${date}T${/^\d{2}:\d{2}$/.test(lesson.startTime) ? lesson.startTime : '00:00'}:00+07:00`)
    : typeof date?.toMillis === 'function' ? date.toMillis() : typeof date === 'number' ? date : Date.parse(date);
  if (!Number.isFinite(startsAt)) return false;
  return [...(classroom?.attendancePauseHistory || []), classroom?.attendancePause].some(period =>
    period?.from && startsAt >= Date.parse(period.from) && (!period.until || startsAt < Date.parse(period.until)));
}

function isStudentOnLeave(classroom, id, activity = {}, type) {
  if (!type && isClassLessonPaused(classroom, activity)) return true;
  const status = classroom?.studentStatuses?.[id];
  if (status?.status === 'paused' && !status.leave?.date) return true;
  const periods = [...(status?.leaveHistory || []), ...(status?.leave?.date ? [status.leave] : [])];
  const activityDate = studentPauseDate(type === 'exam' ? activity.opensAt ?? activity.dueDate ?? activity.date
    : (type === 'assignment' || type === 'project') ? activity.dueDate ?? activity.date ?? activity.createdAt
      : activity.date ?? activity.scheduledDate ?? activity.deadline ?? activity.createdAt);
  return periods.some(({ date, hocPhan, buoi, until }) => {
    if (activityDate) {
      if (until && activityDate >= until) return false;
      if (activityDate !== date) return activityDate > date;
    }
    const module = Number(activity.hocPhan);
    const lesson = Number(activity.buoi);
    if (!activityDate && module !== Number(hocPhan)) return module > Number(hocPhan) && !until;
    if (lesson > 0 && module === Number(hocPhan)) return lesson >= Number(buoi) && (!until || Boolean(activityDate));
    return Boolean(activityDate);
  });
}

function isDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isBeforeStudentEnrollment(classroom, id, activity = {}, type) {
  const enrolledFrom = classroom?.studentEnrollmentDates?.[id];
  if (!isDateOnly(enrolledFrom)) return false;
  if (type && type !== 'assignment' && type !== 'exam') return false;
  if (type && (activity.recipientId === id || activity.recipientIds?.includes(id))) return false;
  const activityDate = (type
    ? [activity.opensAt, activity.date, activity.dueDate, activity.createdAt]
    : [activity.date, activity.scheduledDate]
  ).map(studentPauseDate).find(isDateOnly);
  return Boolean(activityDate && activityDate < enrolledFrom);
}

function isStudentExempt(classroom, id, activity, type) {
  return isBeforeStudentEnrollment(classroom, id, activity, type) || isStudentOnLeave(classroom, id, activity, type);
}

function isStudentEligible(classroom, id, activity, type) {
  return classroom?.studentStatuses?.[id]?.status !== 'withdrawn' && !isStudentExempt(classroom, id, activity, type);
}

module.exports = { studentPauseDate, isStudentOnLeave, isStudentEligible, isStudentExempt, isBeforeStudentEnrollment, isDateOnly, isClassClosed, isClassLessonPaused };

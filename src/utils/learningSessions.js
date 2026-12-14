import { examOpensAt, workTime } from './learnerWorkStatus';

const timeZone = 'Asia/Ho_Chi_Minh';
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' });
const dateFormat = new Intl.DateTimeFormat('vi-VN', { timeZone, day: '2-digit', month: '2-digit', year: 'numeric' });
const dateTimeFormat = new Intl.DateTimeFormat('vi-VN', { timeZone, dateStyle: 'short', timeStyle: 'short' });

export function sessionDay(value) {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const time = workTime(value);
    return Number.isFinite(time) ? dayFormat.format(time) : '';
}

export function sessionDate(value, includeTime = false) {
    const time = workTime(value);
    if (!Number.isFinite(time)) return '';
    const dateOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
    return (includeTime && !dateOnly ? dateTimeFormat : dateFormat).format(time);
}

export const lessonDay = lesson => sessionDay(lesson.date || lesson.scheduledDate);
export const cancelledLesson = lesson => ['canceled', 'cancelled'].includes(lesson.status);
export const lessonModule = lesson => String(lesson.hocPhan || '');
export const matchesModule = (item, lesson) => !lessonModule(item) || lessonModule(item) === lessonModule(lesson);
export const lessonTitle = lesson => lesson.lessonTitle || lesson.title || lesson.lessonName;
export const sessionUrl = (classId, lessonId) => {
    const params = new URLSearchParams({ classId });
    if (lessonId) params.set('lessonId', lessonId);
    return `/learning-sessions?${params}`;
};

export function assignedSession(work, lessons, type) {
    if (Object.hasOwn(work, 'lessonId')) return { id: work.lessonId, inferred: false };
    const day = sessionDay(type === 'exam' ? examOpensAt(work) : work.dueDate);
    if (!day) return { id: null, inferred: false };
    const matches = lessons.filter(lesson => lesson.classId === work.classId && !cancelledLesson(lesson)
        && matchesModule(work, lesson) && lessonDay(lesson) === day);
    return matches.length === 1 ? { id: matches[0].key, inferred: true } : { id: null, inferred: false };
}

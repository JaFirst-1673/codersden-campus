import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);
const VIETNAM_OFFSET = 7 * 60;

export function analyticsDate(value) {
    if (value == null) return null;
    const date = dayjs(value?.toDate ? value.toDate() : value).utcOffset(VIETNAM_OFFSET);
    return date.isValid() ? date : null;
}

export function analyticsWindow(range, customRange, now = Date.now()) {
    const asOf = analyticsDate(now);
    const today = asOf.startOf('day');
    const custom = Boolean(customRange?.[0]?.isValid() && customRange?.[1]?.isValid());
    const asCalendarDay = date => analyticsDate(`${date.format('YYYY-MM-DD')}T00:00:00+07:00`);
    const start = custom ? asCalendarDay(customRange[0]) : today.subtract(Number(range) - 1, 'day');
    const lastDay = custom ? asCalendarDay(customRange[1]) : today;
    const end = lastDay.add(1, 'day');
    const until = Math.min(end.valueOf(), asOf.valueOf());
    const days = lastDay.diff(start, 'day') + 1;
    return { start, days, since: start.toDate(), until: new Date(until), asOf,
        previous: !custom ? {
            since: start.subtract(days, 'day').toDate(),
            until: analyticsDate(until).subtract(days, 'day').toDate(),
        } : null };
}

export function dailyVisits(sessions, start, days) {
    const buckets = new Map();
    for (let index = 0; index < days; index += 1) {
        buckets.set(start.add(index, 'day').format('YYYY-MM-DD'), 0);
    }
    for (const session of sessions) {
        const key = analyticsDate(session.startedAt)?.format('YYYY-MM-DD');
        if (buckets.has(key)) buckets.set(key, buckets.get(key) + 1);
    }
    return [...buckets].map(([day, count]) => ({ day, date: day.slice(8) + '/' + day.slice(5, 7), 'Lượt truy cập': count }));
}

export function groupPageViews(views) {
    const grouped = new Map();
    for (const view of views) {
        if (!grouped.has(view.sessionId)) grouped.set(view.sessionId, []);
        grouped.get(view.sessionId).push(view);
    }
    return grouped;
}

export function sessionDuration(session, cutoff) {
    const start = analyticsDate(session.startedAt);
    const end = analyticsDate(session.endedAt);
    if (!start || !end || end.isBefore(start) || (cutoff && end.isAfter(cutoff))) return null;
    const duration = end.diff(start, 'second');
    return Number.isFinite(session.activeSeconds) && session.activeSeconds >= 0 ? Math.min(session.activeSeconds, duration) : duration;
}

export function summarizeSessions(sessions, viewsBySession, cutoff) {
    let duration = 0;
    let completed = 0;
    let eligibleBounce = 0;
    let singlePage = 0;
    let short = 0;
    for (const session of sessions) {
        const seconds = sessionDuration(session, cutoff);
        if (seconds === null) continue;
        completed += 1;
        duration += seconds;
        if (seconds < 15) short += 1;
        const views = viewsBySession.get(session.key)?.length || 0;
        if (views) eligibleBounce += 1;
        if (views === 1) singlePage += 1;
    }
    return { duration, completed, short, average: completed ? duration / completed : null,
        bounceRate: eligibleBounce ? singlePage / eligibleBounce : null };
}

export function growthFromPrevious(current, previous) {
    if (!Number.isFinite(previous) || previous <= 0 || previous === current) return null;
    const change = Math.round(((current - previous) / previous) * 100);
    return change ? { pct: Math.abs(change), dir: change > 0 ? 'up' : 'down' } : null;
}

export function csvCell(value) {
    const text = String(value ?? '');
    const safe = typeof value === 'string' && /^(?:\s*[=+@-]|[\t\r\n])/.test(text) ? `'${text}` : text;
    return /[,"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

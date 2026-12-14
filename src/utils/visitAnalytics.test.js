import dayjs from 'dayjs';
import { analyticsWindow, csvCell, dailyVisits, groupPageViews, growthFromPrevious, summarizeSessions } from './visitAnalytics';

test('a 30-day report and its comparison use Vietnam dates with nonoverlapping, equally elapsed windows', () => {
    const now = Date.parse('2026-12-03T01:15:00+07:00');
    const window = analyticsWindow('30', null, now);
    expect(window.since.toISOString()).toBe('2026-11-03T17:00:00.000Z');
    expect(window.until.getTime()).toBe(now);
    expect(window.previous.since.toISOString()).toBe('2026-10-04T17:00:00.000Z');
    expect(window.until - window.since).toBe(window.previous.until - window.previous.since);
    expect(window.previous.until.getTime()).toBeLessThan(window.since.getTime());

    const trend = dailyVisits([
        { startedAt: '2026-11-03T16:59:59Z' },
        { startedAt: '2026-11-03T17:00:00Z' },
        { startedAt: '2026-12-02T17:00:00Z' },
    ], window.start, window.days);
    expect(trend).toHaveLength(30);
    expect(trend[0]).toMatchObject({ day: '2026-11-04', 'Lượt truy cập': 1 });
    expect(trend.at(-1)).toMatchObject({ day: '2026-12-03', 'Lượt truy cập': 1 });
});

test('a custom report includes both selected dates and keeps separate buckets for different years', () => {
    const window = analyticsWindow('7', [dayjs('2025-12-02'), dayjs('2026-12-02')], Date.parse('2026-12-05T12:00:00+07:00'));
    expect(window.until.toISOString()).toBe('2026-12-02T17:00:00.000Z');
    expect(window.previous).toBeNull();
    const trend = dailyVisits([
        { startedAt: '2025-12-02T10:00:00+07:00' },
        { startedAt: '2026-12-02T18:30:00+07:00' },
    ], window.start, window.days);
    expect(trend).toHaveLength(366);
    expect(trend[0]).toMatchObject({ day: '2025-12-02', 'Lượt truy cập': 1 });
    expect(trend.at(-1)).toMatchObject({ day: '2026-12-02', 'Lượt truy cập': 1 });
});

test('an open or invalid session does not reduce average time or count as a single-page session', () => {
    const start = '2026-12-03T08:00:00+07:00';
    const summary = summarizeSessions([
        { key: 'open', startedAt: start },
        { key: 'invalid', startedAt: start, endedAt: '2026-12-03T07:59:00+07:00' },
        { key: 'single', startedAt: start, endedAt: '2026-12-03T08:02:00+07:00' },
        { key: 'empty', startedAt: start, endedAt: '2026-12-03T08:01:00+07:00' },
        { key: 'multi', startedAt: start, endedAt: '2026-12-03T08:03:00+07:00' },
    ], groupPageViews(['open', 'invalid', 'single', 'multi', 'multi'].map(sessionId => ({ sessionId }))));
    expect(summary).toMatchObject({ completed: 3, average: 120, bounceRate: 0.5, short: 0 });
    expect(growthFromPrevious(12, 0)).toBeNull();
    expect(growthFromPrevious(12, 8)).toEqual({ pct: 50, dir: 'up' });
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('Tên, "Lớp"')).toBe('"Tên, ""Lớp"""');
});

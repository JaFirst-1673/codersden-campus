import { pendingReadActions } from './actionFollowup';
export const isSubmitted = student => ['completed', 'graded'].includes(student.status);
export function monitorSummary({ students = [], streams = {}, health = {}, desk = {}, events = [] }) {
    const unfinished = students.filter(s => !isSubmitted(s));
    const latestChecks = new Map();
    (desk.saveChecks || []).forEach(c => { if (!latestChecks.has(c.studentId) || latestChecks.get(c.studentId).requestedAt < c.requestedAt) latestChecks.set(c.studentId, c); });
    return {
        unfinished,
        reminders: (desk.reminders || []).filter(r => r.status === 'pending'),
        readActions: pendingReadActions(desk.messages),
        missingScreen: unfinished.filter(s => !streams[s.studentId] || ['stalled','disconnected'].includes(health[s.studentId]?.state)),
        saveIssues: [...latestChecks.values()].filter(c => c.status !== 'saved'),
        requests: (desk.requests || []).filter(r => ['pending','working'].includes(r.status)),
        pins: (desk.pins || []).filter(p => !p.done),
        evidence: events.filter(e => e.saveStatus !== 'saved'),
        presence: (desk.presence || []).filter(p => !p.confirmedAt),
    };
}

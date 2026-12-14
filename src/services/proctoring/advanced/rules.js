export const DEFAULT_RULES = { enabled: false, autoFocus: false, recording: false, preSeconds: 30, postSeconds: 10, disconnectSeconds: 20, staticSeconds: 60, tabCount: 3, windowSeconds: 60, cooldownSeconds: 60, ignorePermitted: true, excludedStudents: [] };
export function evaluateRules({ config, students, health, content, events, now, disconnectedSince }) {
    const c = { ...DEFAULT_RULES, ...config }, alerts = [];
    for (const s of students) {
        const id = s.studentId;
        if (['completed','graded','preflight'].includes(s.status) || c.excludedStudents.includes(id) || (c.ignorePermitted && s.leavePermission?.until > now)) continue;
        if (disconnectedSince[id] && now - disconnectedSince[id] >= c.disconnectSeconds * 1000) alerts.push({ studentId: id, rule: 'connection', priority: 3, reason: `Chưa nhận hình mới trong ít nhất ${c.disconnectSeconds} giây quan sát.` });
        const tabs = events.filter(e => e.studentId === id && e.type === 'TAB' && e.time >= now - c.windowSeconds * 1000 && e.time <= now && !(c.ignorePermitted && s.leavePermission?.from <= e.time && s.leavePermission?.until >= e.time)).length;
        if (tabs >= c.tabCount) alerts.push({ studentId: id, rule: 'tabs', priority: 2, reason: `${tabs} lần ghi nhận rời trang trong ${c.windowSeconds} giây.` });
        if (health[id]?.state === 'receiving' && content[id]?.staticSeconds >= c.staticSeconds) alerts.push({ studentId: id, rule: 'static', priority: 1, reason: `Vẫn nhận khung hình nhưng nội dung ít thay đổi khoảng ${Math.floor(content[id].staticSeconds)} giây; có thể đang đọc, cần kiểm tra.` });
    }
    return alerts.sort((a,b) => b.priority - a.priority);
}
export function changedAnswers(previous, next) {
    if (!previous || !next) return [];
    const changes = [];
    for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
        const a = previous[key], b = next[key];
        if (JSON.stringify(a) === JSON.stringify(b)) continue;
        if (Array.isArray(a) || Array.isArray(b)) {
            for (let i = 0; i < Math.max(a?.length || 0, b?.length || 0); i++) if (JSON.stringify(a?.[i]) !== JSON.stringify(b?.[i])) changes.push(`${key}[${i + 1}]`);
        } else changes.push(key);
    }
    return changes;
}
export function pixelDifference(a, b) {
    if (!a || !b || a.length !== b.length) return 255;
    let sum = 0; for (let i=0; i<a.length; i+=4) sum += Math.abs(a[i]-b[i]) + Math.abs(a[i+1]-b[i+1]) + Math.abs(a[i+2]-b[i+2]);
    return sum / (a.length / 4 * 3);
}

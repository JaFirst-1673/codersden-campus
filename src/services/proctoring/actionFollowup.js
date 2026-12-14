export function pendingReadActions(messages = []) {
    const latest = new Map();
    messages.filter(m => ['reshare', 'submit'].includes(m.kind) && !m.revokedAt).forEach(m => {
        const key = `${m.studentId}_${m.kind}`, prev = latest.get(key);
        if (!prev || m.sentAt > prev.sentAt || (m.sentAt === prev.sentAt && m.id > prev.id)) latest.set(key, m);
    });
    return [...latest.values()].filter(m => m.readAt && !m.completedAt && !m.obsoleteAt).sort((a,b) => a.readAt - b.readAt);
}

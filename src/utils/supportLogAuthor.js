export function supportLogAuthorId(log, item) {
    if (log.authorId) return log.authorId;
    const loggedUid = /^RESP-([a-zA-Z0-9]{28})-/.exec(log.id || '')?.[1];
    if (loggedUid) return loggedUid;
    if (log.isStudentResponse && log.responderRole !== 'parent') return item.studentId;
    if (log.isStudentResponse) return null;
    const authorName = log.createdBy?.trim();
    if (authorName && authorName === item.responsibleName?.trim()) return item.responsibleId;
    if (authorName && authorName === item.createdByName?.trim()) return item.createdBy;
    return null;
}

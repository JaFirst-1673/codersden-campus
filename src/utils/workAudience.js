export function directStudentIds(work) {
    return work?.recipientIds?.length ? work.recipientIds : work?.recipientId ? [work.recipientId] : [];
}

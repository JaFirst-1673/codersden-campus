// A read receipt is never evidence that the requested operation happened.
exports.reconcileActions = async ({ db, root, examId, now }) => {
    const snapshot = await root.collection('messages').get();
    const candidates = snapshot.docs.filter(d => ['reshare', 'submit'].includes(d.data().kind) && !d.data().completedAt && !d.data().obsoleteAt);
    await Promise.all(candidates.map(d => db.runTransaction(async tx => {
        const ref = root.collection('messages').doc(d.id);
        const [message, result, health, exam] = await Promise.all([
            tx.get(ref), tx.get(db.doc(`examResults/${examId}_${d.data().studentId}`)),
            tx.get(root.collection('health').doc(d.data().studentId)), tx.get(db.doc(`exams/${examId}`)),
        ]);
        const m = message.data(), r = result.data(), h = health.data();
        if (!m || m.completedAt || m.obsoleteAt || m.revokedAt) return;
        const submitted = ['completed', 'graded'].includes(r?.status);
        if (m.kind === 'submit' && submitted) tx.update(ref, { completedAt: now, completionEvidence: 'submitted' });
        else if (m.kind === 'reshare' && submitted) tx.update(ref, { obsoleteAt: now, obsoleteReason: 'Bài đã nộp' });
        else if (m.kind === 'reshare' && Object.prototype.hasOwnProperty.call(m, 'baselinePeerId') && r?.screenPeerId && r.screenPeerId !== m.baselinePeerId &&
            r.screenSource?.source === 'monitor' && r.screenSource.updatedAt >= m.sentAt &&
            h?.state === 'receiving' && h.peerId === r.screenPeerId && h.monitorPeerId === exam.data()?.screenMonitorPeerId &&
            h.updatedAt >= m.sentAt && now - h.updatedAt >= 0 && now - h.updatedAt <= 20000) {
            tx.update(ref, { completedAt: now, completionEvidence: 'new-monitor-stream', completedPeerId: h.peerId });
        }
    })));
    return (await root.collection('messages').get()).docs.map(d => ({ id: d.id, ...d.data() }));
};

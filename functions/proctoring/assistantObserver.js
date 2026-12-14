const { HttpsError } = require('firebase-functions/v2/https');
const { id } = require('./policy');
const { activeAssistant } = require('../delegatedAttendance');
const { scopedClass } = require('../assistantScope');

const forbidden = () => new HttpsError('permission-denied', 'Bạn chưa được phân công giám sát học viên trong ca thi này.');
const active = attempt => attempt?.status === 'in_progress' && attempt.submissionState !== 'pending';
const leases = (db, examId) => db.collection(`examMonitoring/${examId}/assistantObservers`);
const canObserve = (account, exam, classroom, uid, studentId) => activeAssistant(account)
    && exam?.proctorIds?.includes(uid) && Array.isArray(account.coordinatorClassIds)
    && account.coordinatorClassIds.includes(exam.classId) && scopedClass(account, classroom).studentIds?.includes(studentId);

async function assistantObservation(db, uid, classroom, data) {
    const examId = id(data.examId, 'Ca thi');
    const studentId = id(data.studentId, 'Học viên');
    const lease = leases(db, examId).doc(uid);
    const attempt = db.doc(`examResults/${examId}_${studentId}`);
    return db.runTransaction(async tx => {
        const [account, exam, currentClass, result] = (await tx.getAll(db.doc(`users/${uid}`), db.doc(`exams/${examId}`),
            db.doc(`classes/${classroom.classId}`), attempt)).map(row => row.data());
        if (!currentClass || exam?.classId !== classroom.classId || !canObserve(account, exam, currentClass, uid, studentId)) throw forbidden();
        const now = Date.now();
        if (data.action === 'observerStop') {
            const saved = (await tx.get(lease)).data();
            if (saved?.peerId === id(data.peerId, 'Phiên quan sát')) tx.delete(lease);
            return { ok: true };
        }
        if (!active(result) || result.examId !== examId || result.studentId !== studentId) {
            throw new HttpsError('failed-precondition', 'Học viên hiện không trong lượt thi đang diễn ra.');
        }
        if (data.action === 'observerStart') {
            tx.set(lease, { studentId, peerId: id(data.peerId, 'Phiên quan sát'), expiresAt: now + 25000 });
            return { ok: true };
        }
        if (data.action === 'observerVerify') {
            const saved = (await tx.get(lease)).data();
            if (!saved || saved.expiresAt <= now || saved.studentId !== studentId ||
                saved.peerId !== id(data.peerId, 'Phiên quan sát') ||
                result.screenPeerId !== id(data.incomingPeerId, 'Màn hình học viên')) throw forbidden();
            return { ok: true };
        }
        const text = typeof data.text === 'string' ? data.text.trim() : '';
        if (!text || text.length > 500 || !['reminder', 'warning'].includes(data.kind)) {
            throw new HttpsError('invalid-argument', 'Nhập nội dung từ 1 đến 500 ký tự.');
        }
        const message = db.doc(`examMonitoring/${examId}/messages/ta_${uid}_${id(data.messageId, 'Tin nhắn')}`);
        if (!(await tx.get(message)).exists) tx.create(message, { studentId, text,
            kind: data.kind === 'warning' ? 'assistantWarning' : 'assistantReminder', sentAt: now, sentBy: uid, readAt: null });
        return { ok: true };
    });
}

async function observerTargets(db, examId, exam, classroom, studentId, now) {
    if (!Array.isArray(exam.proctorIds) || !exam.proctorIds.length) return { targets: [] };
    const result = (await db.doc(`examResults/${examId}_${studentId}`).get()).data();
    if (!active(result) || result.examId !== examId || result.studentId !== studentId) return { targets: [] };
    const snap = await leases(db, examId).where('studentId', '==', studentId).get();
    const rows = snap.docs.filter(row => row.data().expiresAt > now && exam.proctorIds.includes(row.id));
    if (!rows.length) return { targets: [] };
    const accounts = await db.getAll(...rows.map(row => db.doc(`users/${row.id}`)));
    return { targets: [...new Set(rows.filter((row, index) => canObserve(accounts[index].data(), exam, classroom, row.id, studentId))
        .map(row => row.data().peerId))].slice(0, 3) };
}

module.exports = { assistantObservation, observerTargets };

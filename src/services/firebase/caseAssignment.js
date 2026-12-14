import { caseNotificationContext } from '../../utils/notificationDetails';
import { arrayUnion, collection, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../../firebaseConfig';
import { genId, isClosedStatus, normalizeStatus } from '../../config/caseConfig';
import { hasRole, isCoordinatorOnly } from '../../utils/roles';
import { COLLECTIONS } from './collections';

export const CASE_STAFF_ROLES = ['admin', 'coordinator', 'teacher'];

const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

export function assignSupportCase({ caseId, expectedOwner, recipientId, actorId, actorName, classId }) {
    const ref = doc(db, COLLECTIONS.RISK_CASES, caseId);
    const notification = recipientId === actorId ? null : doc(collection(db, COLLECTIONS.NOTIFICATIONS));
    return runTransaction(db, async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists()) throw new Error('Không tìm thấy hồ sơ hỗ trợ.');
        const current = snapshot.data();
        if ((current.responsibleId || null) !== expectedOwner) {
            throw new Error('Người phụ trách vừa thay đổi. Hãy mở lại thao tác và thử lại.');
        }
        const status = normalizeStatus(current.status);
        if (isClosedStatus(status)) throw new Error('Hãy mở lại hồ sơ trước khi chuyển giao.');
        if (recipientId === expectedOwner) throw new Error('Người này đang phụ trách hồ sơ.');

        const profile = (await transaction.get(doc(db, 'staffDirectory', recipientId))).data();
        if (!hasRole(profile, CASE_STAFF_ROLES)) throw new Error('Người này không còn quyền xử lý hồ sơ.');
        const coordinator = isCoordinatorOnly(profile);
        const savedClassId = current.classId || current.caseData?.classId;
        let classFields = {};
        if (coordinator) {
            const targetClassId = savedClassId || classId;
            if (profile.status === 'inactive' || (Array.isArray(profile.coordinatorStudentIds) && !profile.coordinatorStudentIds.includes(current.studentId)) || !targetClassId || !profile.coordinatorClassIds?.includes(targetClassId)) {
                throw new Error('Teacher Assistant chưa được phân công lớp của hồ sơ này.');
            }
            const classroom = (await transaction.get(doc(db, COLLECTIONS.CLASSES, targetClassId))).data();
            const className = classroom?.className || classroom?.name || '';
            if (!classroom?.studentIds?.includes(current.studentId) || (!savedClassId && current.className && className !== current.className)) {
                throw new Error('Hãy chọn lớp của học viên trong hồ sơ này.');
            }
            classFields = { classId: targetClassId, className };
        }
        const recipientName = profile.displayName || profile.name || profile.email || 'Nhân sự';
        const recipient = `<b>${escapeHtml(recipientName)}</b>`;
        const actor = `<b>${escapeHtml(actorName)}</b>`;
        const previous = `<b>${escapeHtml(current.responsibleName || 'người phụ trách trước')}</b>`;
        const note = expectedOwner ? `${actor} đã chuyển hồ sơ từ ${previous} sang ${recipient}.`
            : recipientId === actorId ? `${actor} đã nhận xử lý hồ sơ.`
                : `${actor} đã giao hồ sơ cho ${recipient}.`;
        transaction.update(ref, {
            ...classFields,
            responsibleId: recipientId,
            responsibleName: recipientName,
            ...(status === 'new_request' ? { status: 'in_progress' } : {}),
            updatedAt: serverTimestamp(),
            progressLogs: arrayUnion({
                id: genId(), kind: expectedOwner ? 'transferred' : 'claimed', note,
                createdBy: actorName, createdAt: new Date(), isTeacher: true, isSystemLog: true,
            }),
        });
        if (notification && !coordinator) transaction.set(notification, {
            receiverId: recipientId, title: 'Hồ sơ hỗ trợ được giao cho bạn',
            message: `${actorName} đã giao hồ sơ${current.caseId ? ` ${current.caseId}` : ''} cho bạn.`,
            type: 'support_assignment', caseDocId: caseId, context: caseNotificationContext(current),
            isRead: false, createdAt: serverTimestamp(),
        });
        return recipientName;
    });
}

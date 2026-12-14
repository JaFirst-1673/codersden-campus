const { HttpsError } = require('firebase-functions/v2/https');
const { id } = require('./policy');
const fail = message => { throw new HttpsError('failed-precondition', message); };
exports.assistance = async ({ db, root, examId, uid, classroom, data, now, student }) => {
    if (data.action === 'setSupportPaused') {
        if (typeof data.paused !== 'boolean') fail('Trạng thái không hợp lệ.');
        const operationId = id(data.operationId);
        return db.runTransaction(async tx => {
            const op = root.collection('operations').doc(operationId);
            if ((await tx.get(op)).exists) return { ok: true };
            tx.set(root, { supportPaused: data.paused, supportUpdatedAt: now }, { merge: true });
            tx.create(op, { kind: 'supportPause', paused: data.paused, createdAt: now, createdBy: uid });
            return { ok: true };
        });
    }
    if (data.action === 'requestHelp') {
        if (!student || !['help', 'leave', 'urgent'].includes(data.kind)) fail('Yêu cầu không hợp lệ.');
        const text = typeof data.text === 'string' ? data.text.trim() : '';
        if (!text || text.length > 1000) fail('Nhập lý do tối đa 1000 ký tự.');
        if (data.kind === 'leave' && (!Number.isInteger(data.minutes) || data.minutes < 1 || data.minutes > 120)) fail('Chọn từ 1 đến 120 phút.');
        const requestId = id(data.requestId);
        const ref = root.collection('requests').doc(requestId);
        const slot = root.collection('requestSlots').doc(`${uid}_${data.kind}`);
        return db.runTransaction(async tx => {
            const [existing, current, attempt, settings] = await Promise.all([tx.get(ref), tx.get(slot), tx.get(db.doc(`examResults/${examId}_${uid}`)), tx.get(root)]);
            if (existing.exists) {
                if (existing.data().studentId !== uid) fail('Mã yêu cầu đã được sử dụng.');
                return { id: requestId, ...existing.data() };
            }
            if (settings.data()?.supportPaused && data.kind !== 'urgent') fail('Giáo viên đang xử lý yêu cầu trước. Vui lòng chờ hoặc chọn báo sự cố khẩn.');
            if (attempt.data()?.status !== 'in_progress') fail('Chỉ gửi yêu cầu khi đang làm bài.');
            if (['pending', 'working'].includes(current.data()?.status)) fail('Bạn đã có yêu cầu loại này đang chờ xử lý.');
            const record = { studentId: uid, kind: data.kind, text, minutes: data.kind === 'leave' ? data.minutes : null, status: 'pending', createdAt: now, updatedAt: now };
            tx.create(ref, record); tx.set(slot, { requestId, status: 'pending' });
            return { id: requestId, ...record };
        });
    }
    if (data.action === 'resolveRequest') {
        const requestId = id(data.requestId);
        const ref = root.collection('requests').doc(requestId);
        return db.runTransaction(async tx => {
            const snap = await tx.get(ref);
            if (!snap.exists) fail('Không tìm thấy yêu cầu.');
            const r = snap.data();
            if (!(classroom.studentIds || []).includes(r.studentId)) fail('Học sinh không còn thuộc lớp.');
            const states = ['help','urgent'].includes(r.kind) ? ['working', 'resolved'] : ['approved', 'rejected'];
            if (!states.includes(data.status)) fail('Trạng thái không hợp lệ.');
            if (r.status === data.status) return { ok: true };
            if (!['pending', 'working'].includes(r.status)) fail('Yêu cầu đã được xử lý.');
            const attemptRef = db.doc(`examResults/${examId}_${r.studentId}`);
            const attempt = await tx.get(attemptRef);
            const operationId = `request_${requestId}_${data.status}`;
            if (data.status === 'approved') {
                if (attempt.data()?.status !== 'in_progress') fail('Bài không còn đang làm; không thể cấp quyền.');
                const leavePermission = { from: now, until: now + r.minutes * 60000, reason: r.text, operationId };
                tx.set(root.collection('controls').doc(r.studentId), { leavePermission }, { merge: true });
                tx.set(attemptRef, { leavePermission }, { merge: true });
            }
            tx.update(ref, { status: data.status, updatedAt: now, handledBy: uid });
            tx.set(root.collection('requestSlots').doc(`${r.studentId}_${r.kind}`), { requestId, status: data.status });
            tx.create(root.collection('operations').doc(operationId), { kind: 'request', requestId, status: data.status, createdAt: now, createdBy: uid, applied: [r.studentId], text: r.text });
            const label = { working: 'Giáo viên đang hỗ trợ.', resolved: 'Yêu cầu hỗ trợ đã được xử lý.', approved: `Đã duyệt rời trang ${r.minutes} phút kể từ bây giờ.`, rejected: 'Yêu cầu rời trang chưa được chấp thuận.' }[data.status];
            tx.create(root.collection('messages').doc(operationId), { studentId: r.studentId, kind: 'request', text: `${label} ${r.text}`, sentAt: now, sentBy: uid, readAt: null });
            return { ok: true };
        });
    }
    if (data.action === 'withdrawAnnouncement') {
        const operationId = id(data.operationId), groupId = id(data.groupId);
        const reason = typeof data.reason === 'string' ? data.reason.trim() : '';
        const replacement = typeof data.replacement === 'string' ? data.replacement.trim() : '';
        if (!reason || reason.length > 1000 || replacement.length > 2000) fail('Nhập lý do tối đa 1000 ký tự, nội dung thay thế tối đa 2000 ký tự.');
        return db.runTransaction(async tx => {
            const opRef = root.collection('operations').doc(operationId);
            const groupRef = root.collection('operations').doc(groupId);
            const [prior, group] = await Promise.all([tx.get(opRef), tx.get(groupRef)]);
            if (prior.exists) return prior.data();
            if (group.data()?.kind !== 'announce' || group.data().revokedAt) fail('Thông báo không tồn tại hoặc đã thu hồi.');
            const targets = (group.data().applied || []).filter(s => (classroom.studentIds || []).includes(s));
            const refs = targets.map(s => root.collection('messages').doc(`${groupId}_${s}`));
            const messages = await Promise.all(refs.map(ref => tx.get(ref)));
            const replacementGroupId = replacement ? `${operationId}_replacement` : null;
            const revoked = { revokedAt: now, revokedBy: uid, revokeReason: reason, replacementGroupId };
            tx.update(groupRef, revoked);
            messages.forEach((snap, i) => {
                if (snap.exists) tx.update(refs[i], { ...revoked, readAtWhenRevoked: snap.data().readAt || null });
                const studentId = targets[i];
                tx.create(root.collection('messages').doc(`${operationId}_${studentId}`), { studentId, kind: 'withdrawal', text: `Đã thu hồi thông báo: “${group.data().text}”. Lý do: ${reason}${replacement ? '. Có thông báo thay thế mới trong hộp thư.' : ''}`, sentAt: now, sentBy: uid, readAt: null, operationId, originalGroupId: groupId });
                if (replacement) tx.create(root.collection('messages').doc(`${replacementGroupId}_${studentId}`), { studentId, kind: 'announce', text: replacement, sentAt: now, sentBy: uid, readAt: null, operationId: replacementGroupId, replacesGroupId: groupId });
            });
            if (replacement) tx.create(root.collection('operations').doc(replacementGroupId), { kind: 'announce', text: replacement, createdAt: now, createdBy: uid, applied: targets, replacesGroupId: groupId });
            const record = { kind: 'withdrawal', originalGroupId: groupId, replacementGroupId, text: reason, createdAt: now, createdBy: uid, applied: targets };
            tx.create(opRef, record);
            return record;
        });
    }
    if (data.action === 'remindUnread') {
        const operationId = id(data.operationId), groupId = id(data.groupId);
        return db.runTransaction(async tx => {
            const opRef = root.collection('operations').doc(operationId);
            const [prior, group] = await Promise.all([tx.get(opRef), tx.get(root.collection('operations').doc(groupId))]);
            if (prior.exists) return prior.data();
            if (group.data()?.revokedAt) fail('Thông báo đã thu hồi, không thể nhắc lại.');
            if (group.data()?.kind !== 'announce') fail('Chỉ nhắc lại thông báo đã gửi.');
            const targets = (group.data().applied || []).filter(s => (classroom.studentIds || []).includes(s));
            const refs = targets.map(s => root.collection('messages').doc(`${groupId}_${s}`));
            const messages = await Promise.all(refs.map(ref => tx.get(ref)));
            const applied = [];
            messages.forEach((snap, i) => {
                if (!snap.exists || snap.data().readAt) return;
                applied.push(targets[i]);
                tx.update(refs[i], { remindedAt: now, reminderCount: (snap.data().reminderCount || 0) + 1 });
            });
            const record = { kind: 'remind', groupId, createdAt: now, createdBy: uid, applied };
            tx.create(opRef, record);
            return record;
        });
    }
    throw new HttpsError('invalid-argument', 'Thao tác không hợp lệ.');
};

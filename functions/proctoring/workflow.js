const { getStorage } = require('firebase-admin/storage');
const { HttpsError } = require('firebase-functions/v2/https');
const { answerReleaseAt } = require('../examAnswerRelease');
const { parseAttachment } = require('./attachments');
const { id } = require('./policy');
const fail = text => { throw new HttpsError('failed-precondition', text); };
exports.workflow = async ({ db, root, examId, uid, classroom, data, now, staff }) => {
    if (['scheduleReview', 'finishReviewReminder'].includes(data.action)) {
        const ref = root.collection('reminders').doc(id(data.operationId));
        return db.runTransaction(async tx => {
            const previous = (await tx.get(ref)).data();
            if (data.action === 'finishReviewReminder') {
                if (!previous || previous.createdBy !== uid) throw new HttpsError('permission-denied', 'Không có quyền sửa lịch nhắc này.');
                if (!['done', 'cancelled'].includes(data.status)) fail('Trạng thái không hợp lệ.');
                if (previous.status === 'pending') tx.update(ref, { status: data.status, finishedAt: now });
                return { ok: true };
            }
            const studentId = id(data.target);
            if (!(classroom.studentIds || []).includes(studentId) || ![1,3,5].includes(data.minutes)) fail('Chọn học sinh trong lớp và thời gian 1, 3 hoặc 5 phút.');
            if (previous) { if (previous.createdBy !== uid) throw new HttpsError('permission-denied', 'Lịch nhắc không thuộc bạn.'); return previous; }
            const record = { studentId, createdBy: uid, createdAt: now, dueAt: now + data.minutes * 60000, status: 'pending' };
            tx.create(ref, record); return record;
        });
    }
    if (data.action === 'attachment') {
        const request = (await root.collection('requests').doc(id(data.requestId)).get()).data();
        if (!request || (!staff && request.studentId !== uid)) throw new HttpsError('permission-denied', 'Không có quyền tải tệp.');
        const attachment = (request.replies || []).find(r => r.id === id(data.replyId))?.attachment;
        if (!attachment) fail('Tin nhắn không có tệp đính kèm.');
        const [buffer] = await getStorage().bucket().file(attachment.path).download();
        return { name: attachment.name, mime: attachment.mime, base64: buffer.toString('base64') };
    }
    if (['requestPresence', 'confirmPresence'].includes(data.action)) {
        const operationId = id(data.operationId);
        const ref = root.collection('presence').doc(operationId);
        return db.runTransaction(async tx => {
            const previous = (await tx.get(ref)).data();
            if (data.action === 'confirmPresence') {
                if (!previous || previous.studentId !== uid) throw new HttpsError('permission-denied', 'Không được xác nhận thay người khác.');
                if (!previous.confirmedAt) tx.update(ref, { confirmedAt: now });
                return { ok: true };
            }
            const target = id(data.target);
            if (!(classroom.studentIds || []).includes(target)) fail('Học sinh không thuộc lớp.');
            if (previous) return previous;
            const attempt = (await tx.get(db.doc(`examResults/${examId}_${target}`))).data();
            if (attempt?.status !== 'in_progress') fail('Chỉ kiểm tra học sinh đang làm bài.');
            const record = { studentId: target, requestedAt: now, requestedBy: uid, confirmedAt: null };
            tx.create(ref, record);
            return record;
        });
    }
    if (data.action === 'replyRequest') {
        const ref = root.collection('requests').doc(id(data.requestId));
        const replyId = id(data.replyId), text = typeof data.text === 'string' ? data.text.trim() : '';
        if ((!text && !data.attachment) || text.length > 2000) fail('Nhập nội dung hoặc chọn tệp; nội dung tối đa 2000 ký tự.');
        let attachment = null;
        if (data.attachment) {
            if (!staff) throw new HttpsError('permission-denied', 'Chỉ giáo viên gửi tài liệu hỗ trợ.');
            const current = (await ref.get()).data();
            if (!current || !['pending','working'].includes(current.status)) fail('Yêu cầu không còn mở.');
            const existing = (current.replies || []).find(r => r.id === replyId);
            if (existing) return { ok: true, attachment: existing.attachment || null };
            if ((current.replies || []).length >= 100) fail('Đã đạt giới hạn tin nhắn.');
            const file = parseAttachment(data.attachment);
            const path = `exam-monitoring/${examId}/support/${data.requestId}/${replyId}/${file.hash}`;
            await getStorage().bucket().file(path).save(file.buffer, { resumable: false, metadata: { contentType: file.mime, cacheControl: 'private, no-store' } });
            attachment = { path, name: file.name, mime: file.mime, size: file.size };
        }
        return db.runTransaction(async tx => {
            const snap = await tx.get(ref), r = snap.data();
            if (!r || (!staff && r.studentId !== uid)) throw new HttpsError('permission-denied', 'Không có quyền trả lời yêu cầu này.');
            const replies = r.replies || [];
            const existing = replies.find(x => x.id === replyId);
            if (existing) return { ok: true, attachment: existing.attachment || null };
            if (!['pending', 'working'].includes(r.status)) fail('Yêu cầu đã đóng. Hãy tạo yêu cầu mới nếu cần hỗ trợ thêm.');
            if (replies.length >= 100) fail('Đã đạt 100 tin trong yêu cầu. Hãy mở yêu cầu mới.');
            if (staff) tx.create(root.collection('messages').doc(`reply_${replyId}`), { studentId: r.studentId, kind: 'supportReply', text: `Trả lời yêu cầu “${r.text}”: ${text}${attachment ? ' · Có tệp đính kèm trong cuộc trao đổi hỗ trợ.' : ''}`, sentAt: now, sentBy: uid, readAt: null, requestId: data.requestId });
            tx.update(ref, { replies: [...replies, { id: replyId, text, sentAt: now, sentBy: uid, role: staff ? 'teacher' : 'student', ...(attachment ? { attachment } : {}) }], updatedAt: now });
            return { ok: true, attachment };
        });
    }
    if (data.action === 'pinTask') {
        const studentId = id(data.target), operationId = id(data.operationId);
        if (!(classroom.studentIds || []).includes(studentId)) fail('Học sinh không thuộc lớp.');
        const text = typeof data.text === 'string' ? data.text.trim() : '';
        if (typeof data.done !== 'boolean' || (!data.done && !text) || text.length > 1000) fail('Nhập ghi chú tối đa 1000 ký tự.');
        return db.runTransaction(async tx => {
            const op = root.collection('operations').doc(operationId);
            if ((await tx.get(op)).exists) return { ok: true };
            const ref = root.collection('pins').doc(studentId), previous = (await tx.get(ref)).data();
            tx.set(ref, { studentId, text: data.done ? previous?.text || text : text, done: data.done, updatedAt: now, updatedBy: uid });
            tx.create(op, { kind: 'pin', studentId, text: data.done ? previous?.text || text : text, done: data.done, createdAt: now, createdBy: uid });
            return { ok: true };
        });
    }
    if (['previewTimeCorrection', 'correctTime'].includes(data.action)) {
        const sourceId = id(data.sourceId), operationId = id(data.operationId);
        if (!Number.isInteger(data.minutes) || data.minutes < 0 || data.minutes > 120) fail('Số phút mới từ 0 đến 120.');
        const reason = typeof data.reason === 'string' ? data.reason.trim() : '';
        if (!reason || reason.length > 1000) fail('Nhập lý do tối đa 1000 ký tự.');
        return db.runTransaction(async tx => {
            const auditRef = root.collection('operations').doc(operationId);
            const prior = await tx.get(auditRef);
            if (prior.exists && data.action === 'correctTime') return prior.data();
            const sourceRef = root.collection('operations').doc(sourceId);
            const source = (await tx.get(sourceRef)).data();
            const exam = (await tx.get(db.doc(`exams/${examId}`))).data();
            if (!source || !['extend','incident'].includes(source.kind)) fail('Không tìm thấy lần cộng giờ gốc.');
            const releaseAt = await answerReleaseAt(db, tx, examId, exam, now);
            if (releaseAt !== null && releaseAt <= now) fail('Kỳ thi đã kết thúc và đã đến giờ mở đáp án.');
            const targets = data.target === 'all' ? source.applied || [] : [id(data.target)];
            if (!targets.length || targets.length > 100 || targets.some(s => !(source.applied || []).includes(s) || !(classroom.studentIds || []).includes(s))) fail('Học sinh không thuộc lần cộng giờ này.');
            const results = await Promise.all(targets.map(s => tx.get(db.doc(`examResults/${examId}_${s}`))));
            const controls = await Promise.all(targets.map(s => tx.get(root.collection('controls').doc(s))));
            const rows = targets.map((studentId, i) => {
                const r = results[i].data() || {}, extra = controls[i].data()?.extraTimeSeconds || 0;
                const oldMinutes = source.correctedMinutes?.[studentId] ?? source.minutes;
                const newExtra = extra + (data.minutes - oldMinutes) * 60;
                const deadline = Date.parse(r.startedAt) + Number(exam.durationMinutes) * 60000 + newExtra * 1000;
                const eligible = r.status === 'in_progress' && Number.isFinite(deadline) && newExtra >= 0;
                return { studentId, status: r.status || 'missing', oldMinutes, newMinutes: data.minutes, extra, newExtra, startedAt: r.startedAt || null, durationMinutes: exam.durationMinutes, deadline: Number.isFinite(deadline) ? deadline : null, eligible };
            });
            const fingerprint = JSON.stringify(rows);
            if (data.action === 'previewTimeCorrection') return { rows, fingerprint };
            if (data.fingerprint !== fingerprint) fail('Thời gian/bài làm đã thay đổi. Xem trước lại hạn nộp rồi xác nhận.');
            const correctedMinutes = { ...(source.correctedMinutes || {}) };
            rows.filter(r => r.eligible).forEach(r => {
                correctedMinutes[r.studentId] = data.minutes;
                tx.set(root.collection('controls').doc(r.studentId), { extraTimeSeconds: r.newExtra }, { merge: true });
                tx.set(db.doc(`examResults/${examId}_${r.studentId}`), { extraTimeSeconds: r.newExtra }, { merge: true });
                tx.create(root.collection('messages').doc(`${operationId}_${r.studentId}`), { studentId: r.studentId, kind: 'timeCorrection', text: `Lần cộng giờ được sửa từ ${r.oldMinutes} thành ${data.minutes} phút. Lý do: ${reason}`, sentAt: now, sentBy: uid, readAt: null, operationId });
            });
            tx.update(sourceRef, { correctedMinutes });
            const record = { kind: 'timeCorrection', sourceId, text: reason, rows, applied: rows.filter(r => r.eligible).map(r => r.studentId), createdAt: now, createdBy: uid };
            tx.create(auditRef, record);
            return record;
        });
    }
    if (data.action === 'requestSave') {
        const target = id(data.target), operationId = id(data.operationId);
        if (!(classroom.studentIds || []).includes(target)) fail('Học sinh không thuộc lớp.');
        return db.runTransaction(async tx => {
            const ref = root.collection('saveChecks').doc(operationId);
            const previous = await tx.get(ref);
            if (previous.exists) return previous.data();
            const attempt = (await tx.get(db.doc(`examResults/${examId}_${target}`))).data();
            if (attempt?.status !== 'in_progress') fail('Bài không còn đang làm.');
            const check = { studentId: target, status: 'pending', requestedAt: now, requestedBy: uid };
            tx.create(ref, check);
            return check;
        });
    }
    if (data.action === 'saveCheckResult') {
        const ref = root.collection('saveChecks').doc(id(data.checkId));
        return db.runTransaction(async tx => {
            const check = (await tx.get(ref)).data();
            if (!check || check.studentId !== uid) throw new HttpsError('permission-denied', 'Chỉ học sinh nhận yêu cầu được xác nhận.');
            if (check.status !== 'pending') return { ok: true };
            const attempt = (await tx.get(db.doc(`examResults/${examId}_${uid}`))).data();
            const verified = data.ok === true && attempt?.saveCheckReceipts?.[data.checkId] === true;
            tx.update(ref, { status: verified ? 'saved' : 'failed', respondedAt: now, savedAt: verified ? now : null, error: verified ? null : String(data.error || 'Chưa xác minh được bản lưu theo yêu cầu.').slice(0,500) });
            return { ok: true };
        });
    }
    throw new HttpsError('invalid-argument', 'Thao tác không hỗ trợ.');
};

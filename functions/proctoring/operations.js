const { HttpsError } = require('firebase-functions/v2/https');
const { variantCode } = require('../examVariants');
const { answerReleaseAt } = require('../examAnswerRelease');
const { id } = require('./policy');
const TYPES = ['extend', 'announce', 'leave', 'question', 'submit', 'revoke', 'incident', 'reshare', 'countdown'];
exports.operate = async ({ db, root, examId, uid, classroom, data, now }) => {
    if (!TYPES.includes(data.kind)) throw new HttpsError('invalid-argument', 'Thao tác không hợp lệ.');
    const operationId = id(data.operationId);
    const text = typeof data.text === 'string' ? data.text.trim() : '';
    if (!text || text.length > 2000) throw new HttpsError('invalid-argument', 'Nhập nội dung/lý do, tối đa 2000 ký tự.');
    if (['extend', 'leave', 'incident', 'countdown'].includes(data.kind) && (!Number.isInteger(data.minutes) || data.minutes < 1 || data.minutes > 120)) throw new HttpsError('invalid-argument', 'Thời lượng từ 1 đến 120 phút.');
    if (data.targets !== undefined && (!Array.isArray(data.targets) || !['announce','reshare','extend'].includes(data.kind))) throw new HttpsError('invalid-argument', 'Nhóm đã chọn chỉ hỗ trợ nhắc nhở, chia sẻ lại hoặc cộng giờ.');
    const operationRef = root.collection('operations').doc(operationId);
    return db.runTransaction(async tx => {
        const prior = await tx.get(operationRef);
        if (prior.exists) return prior.data();
        const examRef = db.doc(`exams/${examId}`);
        const exam = (await tx.get(examRef)).data();
        if (['extend', 'incident'].includes(data.kind)) {
            const releaseAt = await answerReleaseAt(db, tx, examId, exam, now);
            if (releaseAt !== null && releaseAt <= now) {
                throw new HttpsError('failed-precondition', 'Kỳ thi đã kết thúc và đã đến giờ mở đáp án.');
            }
        }
        const multiPaper = data.kind === 'question' && exam.paperMode === 'multiple';
        const paper = multiPaper ? exam.paperVariants.find(item => item.code === data.paperCode) : exam;
        if (data.kind === 'question') {
            const lists = { MC: 'mcQuestions', Essay: 'essayQuestions', Code: 'codeProblems' };
            if (!lists[data.questionType] || !Number.isInteger(data.questionIndex) || !paper?.[lists[data.questionType]]?.[data.questionIndex] || typeof data.excluded !== 'boolean') throw new HttpsError('invalid-argument', 'Câu hỏi hoặc mã đề không hợp lệ.');
        }
        const requestedTargets = data.targets !== undefined ? [...new Set(data.targets.map(s => id(s)))] : data.target === 'all' || ['question','countdown'].includes(data.kind) ? [...new Set(classroom.studentIds || [])] : [id(data.target)];
        const targets = multiPaper ? requestedTargets.filter(s => variantCode(exam, s) === paper.code) : requestedTargets;
        if (!targets.length || targets.length > 100 || targets.some(s => !(classroom.studentIds || []).includes(s))) throw new HttpsError('invalid-argument', 'Danh sách học sinh không hợp lệ (tối đa 100).');
        const results = await Promise.all(targets.map(s => tx.get(db.doc(`examResults/${examId}_${s}`))));
        const controls = await Promise.all(targets.map(s => tx.get(root.collection('controls').doc(s))));
        const applied = [];
        targets.forEach((studentId, i) => {
            const result = results[i].data();
            if (['extend', 'leave', 'submit', 'revoke', 'incident', 'reshare'].includes(data.kind) && result?.status !== 'in_progress') return;
            if (data.kind === 'revoke' && !(controls[i].data()?.leavePermission?.until > now)) return;
            applied.push(studentId);
            const patch = {};
            if (['extend', 'incident'].includes(data.kind)) patch.extraTimeSeconds = (controls[i].data()?.extraTimeSeconds || 0) + data.minutes * 60;
            if (data.kind === 'revoke') patch.leavePermission = { from: now, until: now, reason: text, operationId, revoked: true };
            if (data.kind === 'question' && ['completed', 'graded'].includes(result?.status)) tx.set(db.doc(`examResults/${examId}_${studentId}`), { needsRegrade: true }, { merge: true });
            if (data.kind === 'leave') patch.leavePermission = { until: now + data.minutes * 60000, from: now, reason: text, operationId };
            if (Object.keys(patch).length) {
                tx.set(root.collection('controls').doc(studentId), patch, { merge: true });
                // Mirror for teacher progress display; the student's clock reads the protected controls via callable.
                tx.set(db.doc(`examResults/${examId}_${studentId}`), patch, { merge: true });
            }
            const prefix = { countdown: 'Nhắc cả lớp: ', reshare: 'Giám thị yêu cầu chọn và chia sẻ lại toàn bộ màn hình. ', revoke: 'Quyền rời trang đã kết thúc. Vui lòng quay lại bài ngay. ', incident: `Ghi nhận sự cố, bù ${data.minutes} phút: `, extend: `Được cộng ${data.minutes} phút. `, leave: `Được phép rời trang đến ${new Date(now + (data.minutes || 0) * 60000).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}. `, question: `${data.questionType} câu ${data.questionIndex + 1}${data.excluded ? ' (không tính điểm)' : ' (tính điểm bình thường)'}. `, submit: 'Giám thị yêu cầu nộp bài. ', announce: '' }[data.kind];
            tx.create(root.collection('messages').doc(`${operationId}_${studentId}`), { studentId, text: prefix + text, kind: data.kind, sentAt: now, sentBy: uid, readAt: null, operationId, ...(data.kind === 'countdown' ? { endsAt: now + data.minutes * 60000 } : {}), ...(data.kind === 'reshare' ? { baselinePeerId: result?.screenPeerId || null } : {}) });
        });
        if (data.kind === 'question') {
            const key = `${data.questionType}_${data.questionIndex}`;
            const notice = { text, excluded: data.excluded, updatedAt: now, updatedBy: uid };
            if (multiPaper) {
                const byPaper = exam.paperQuestionNotices || {};
                tx.update(examRef, { paperQuestionNotices: { ...byPaper, [paper.code]: { ...byPaper[paper.code], [key]: notice } } });
            } else {
                tx.update(examRef, { questionNotices: { ...(exam.questionNotices || {}), [key]: notice } });
            }
        }
        const record = { kind: data.kind, text, target: data.targets ? 'selected' : ['question','countdown'].includes(data.kind) ? 'all' : data.target || 'all', ...(data.targets ? { targets } : {}), ...(data.kind === 'countdown' ? { endsAt: now + data.minutes * 60000 } : {}), minutes: data.minutes || null, applied, skipped: targets.filter(s => !applied.includes(s)), createdAt: now, createdBy: uid,
            ...(multiPaper ? { paperCode: paper.code } : {}), questionType: data.questionType || null, questionIndex: data.questionIndex ?? null, excluded: data.excluded ?? null };
        tx.create(operationRef, record);
        return record;
    });
};

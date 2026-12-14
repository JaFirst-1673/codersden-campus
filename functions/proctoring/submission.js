const { HttpsError } = require('firebase-functions/v2/https');
const { id } = require('./policy');
const { resolveExamVariant } = require('../examVariants');
const { attemptDeadline, submissionGrace } = require('../examSchedule');
const { randomUUID } = require('crypto');
function snapshotAnswers(exam, raw) {
    const answers = {};
    for (const [field, questions] of [['mcAnswers','mcQuestions'],['essayAnswers','essayQuestions'],['codeAnswers','codeProblems']]) {
        answers[field] = (exam[questions] || []).map((_, i) => raw[field]?.[i] ?? null);
    }
    answers.fileLinkAnswer = typeof raw.fileLinkAnswer === 'string' ? raw.fileLinkAnswer.slice(0, 10000) : null;
    return answers;
}

function snapshotResult(exam, answers, answersSavedAt) {
    let score = 0;
    if (exam.examFormat === 'hkico') score = Math.max(0, (exam.mcQuestions || []).reduce((sum,q,i) => exam.questionNotices?.[`MC_${i}`]?.excluded || !answers.mcAnswers[i] ? sum : sum + (q.correctAnswer === answers.mcAnswers[i] ? Number(exam.hkico_correctPoint || 0) : Number(exam.hkico_wrongPoint ?? -1)), Number(exam.hkico_basePoint || 0)));
    return { answers, answersSavedAt, score, rawScore: score, questionNoticesAtSubmission: exam.questionNotices || {} };
}

async function submission({ db, root, examId, uid, classroom, data, now, student }) {
    const requesting = data.action === 'requestSubmission';
    const recovering = data.action === 'approveSavedSubmission';
    if (requesting && !student) throw new HttpsError('permission-denied', 'Chỉ học sinh được gửi bài.');
    const sid = requesting ? uid : id(data.studentId);
    if (!(classroom.studentIds || []).includes(sid)) throw new HttpsError('permission-denied', 'Học sinh không thuộc lớp.');
    const resultRef = db.doc(`examResults/${examId}_${sid}`);
    const pendingRef = root.collection('submissionRequests').doc(sid);
    return db.runTransaction(async tx => {
        const [examSnap, snap, pendingSnap] = await Promise.all([tx.get(db.doc(`exams/${examId}`)), tx.get(resultRef), tx.get(pendingRef)]);
        const examData = examSnap.data() || {}, result = snap.data() || {}, pending = pendingSnap.data();
        if (['completed', 'graded'].includes(result.status)) return { status: 'completed' };
        if (result.status !== 'in_progress') throw new HttpsError('failed-precondition', 'Bài chưa bắt đầu.');
        const exam = resolveExamVariant(examData, result);
        if (requesting) {
            if (pending?.state === 'pending') return { status: 'pending' };
            const controls = (await tx.get(root.collection('controls').doc(sid))).data();
            const deadline = attemptDeadline(exam, result, controls);
            const timedOut = Number.isFinite(deadline) && now >= deadline + submissionGrace;
            const raw = timedOut ? result.answers || {} : data.answers;
            if (!raw || typeof raw !== 'object' || JSON.stringify(raw).length > 600000) throw new HttpsError('invalid-argument', 'Bài làm không hợp lệ hoặc quá lớn.');
            const answers = snapshotAnswers(exam, raw);
            const final = snapshotResult(exam, answers, now);
            if (exam.requireSubmissionApproval === true) {
                const requestId = randomUUID();
                tx.set(pendingRef, { ...final, requestId, state:'pending', studentId:sid, requestedAt:now, reason:data.reason === 'timeout' ? 'timeout' : 'manual' });
                tx.set(resultRef, { answers, answersSavedAt:now, submissionState:'pending', submissionRequestedAt:now, submissionRequestId:requestId }, {merge:true});
                return {status:'pending'};
            }
            tx.set(resultRef, {...final, status:'completed', submissionState:'completed', completedAt:new Date(now).toISOString()}, {merge:true});
            return {status:'completed'};
        }
        if (recovering) {
            if (exam.requireSubmissionApproval !== true || pending?.state === 'pending' || result.submissionState === 'pending') {
                throw new HttpsError('failed-precondition', 'Trạng thái đã thay đổi. Tải lại danh sách để xem yêu cầu nộp bài.');
            }
            const controls = (await tx.get(root.collection('controls').doc(sid))).data();
            const duration = Number(exam.durationMinutes);
            const deadline = Date.parse(result.startedAt) + duration * 60000 + Number(controls?.extraTimeSeconds || 0) * 1000;
            if (!(duration > 0) || !Number.isFinite(deadline) || deadline > now) {
                throw new HttpsError('failed-precondition', 'Học sinh chưa hết thời gian làm bài.');
            }
            if (!Number.isFinite(result.answersSavedAt) || result.answersSavedAt !== data.answersSavedAt) {
                throw new HttpsError('failed-precondition', 'Bản tự lưu đã thay đổi. Xem lại bản mới nhất trước khi duyệt.');
            }
            const answers = snapshotAnswers(exam, result.answers || {});
            if (![...answers.mcAnswers, ...answers.essayAnswers, ...answers.codeAnswers, answers.fileLinkAnswer]
                .some(answer => answer != null && String(answer).trim())) {
                throw new HttpsError('failed-precondition', 'Chưa có câu trả lời hoặc link đã lưu để duyệt.');
            }
            tx.set(resultRef, { ...snapshotResult(exam, answers, result.answersSavedAt),
                status: 'completed', submissionState: 'approved', completedAt: new Date(now).toISOString(),
                submissionApprovedBy: uid, submissionApprovedAt: now, submissionApprovalSource: 'autosave' }, { merge: true });
            return { status: 'completed' };
        }
        if (!pending || pending.state !== 'pending' || pending.requestId !== data.requestId) throw new HttpsError('failed-precondition', 'Yêu cầu đã thay đổi. Tải lại trước khi duyệt.');
        // Finalize the immutable server-side snapshot, not a mutable student document.
        tx.set(resultRef, { answers:pending.answers, score:pending.score, rawScore:pending.rawScore, questionNoticesAtSubmission:pending.questionNoticesAtSubmission,
            status:'completed', submissionState:'approved', completedAt:new Date(now).toISOString(), submissionApprovedBy:uid, submissionApprovedAt:now }, {merge:true});
        tx.set(pendingRef, {state:'approved', approvedBy:uid, approvedAt:now}, {merge:true});
        return {status:'completed'};
    });
}
module.exports = { submission };

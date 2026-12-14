const { audienceOf } = require('../workAudience');
const { observerTargets } = require('./assistantObserver');
const { getStorage } = require('firebase-admin/storage');
const { FieldPath, getFirestore } = require('firebase-admin/firestore');
const { variantCode } = require('../examVariants');
const { submission } = require('./submission');
const { advanced, defaults: advancedDefaults } = require('./advanced');
const { reconcileActions } = require('./readActions');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { PRIVACY_VERSION, assertCurrentPasswordSession, assertStudentOnboardingComplete } = require('../access');
const { coordinatorOnly } = require('../coordinatorAccess');
const { id, canMonitor, canAttend, reviewInput } = require('./policy');
const { workflow } = require('./workflow');
const { assistance } = require('./assistance');
const { operate } = require('./operations');
const { randomUUID, createHash } = require('crypto');
const HEALTH = ['receiving', 'stalled', 'disconnected', 'waiting', 'completed'];
const CAMERA_REASONS = ['tab_hidden', 'focus_lost', 'fullscreen_exit', 'camera_stopped', 'screen_stopped'];
const CAMERA_ALERTS = ['advanced_connection', 'advanced_tabs', 'advanced_static'];

function jpeg(value) {
    if (value == null || value === '') return null;
    if (typeof value !== 'string' || value.length > 1500000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
        throw new HttpsError('invalid-argument', 'Ảnh quá lớn hoặc không hợp lệ.');
    }
    const bytes = Buffer.from(value, 'base64');
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.length > 1100000) {
        throw new HttpsError('invalid-argument', 'Chỉ nhận ảnh JPEG dưới 1.1 MB.');
    }
    return bytes;
}

async function handleMonitoring(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Vui lòng đăng nhập.');
    const data = request.data || {};
    const examId = id(data.examId, 'Bài thi');
    const uid = request.auth.uid;
    const db = getFirestore();
    const [examSnap, userSnap, privacy] = await Promise.all([
        db.doc(`exams/${examId}`).get(), db.doc(`users/${uid}`).get(),
        db.doc(`privacyConsents/${uid}/versions/${PRIVACY_VERSION}`).get(),
    ]);
    if (!privacy.exists) throw new HttpsError('failed-precondition', 'Vui lòng xác nhận chính sách quyền riêng tư.');
    if (!examSnap.exists || !userSnap.exists || coordinatorOnly(userSnap.data())) throw new HttpsError('permission-denied', 'Không có quyền truy cập bài thi.');
    assertCurrentPasswordSession(userSnap.data(), request.auth.token);
    assertStudentOnboardingComplete(userSnap.data());
    const exam = examSnap.data();
    const classroom = audienceOf(exam, exam.classId ? (await db.doc(`classes/${id(exam.classId)}`).get()).data() : null) || {};
    const staff = canMonitor(uid, userSnap.data(), exam, classroom);
    const student = canAttend(uid, userSnap.data(), exam, classroom);
    const studentActions = ['observerTargets', 'inbox', 'ack', 'prepare', 'source', 'requestHelp', 'replyRequest', 'saveCheckResult', 'attachment', 'confirmPresence', 'recordingConsent', 'requestSubmission', 'cameraConsent', 'cameraEvidence'];
    if (!(staff || (student && studentActions.includes(data.action)))) throw new HttpsError('permission-denied', 'Không có quyền thực hiện thao tác.');
    const root = db.doc(`examMonitoring/${examId}`);
    const events = root.collection('events');
    const now = Date.now();
    const studentId = data.studentId ? id(data.studentId, 'Học sinh') : uid;
    if (studentActions.includes(data.action) && studentId !== uid) throw new HttpsError('permission-denied', 'Chỉ truy cập hộp thư của mình.');
    if (data.action === 'observerTargets') {
        if (!student) throw new HttpsError('permission-denied', 'Chỉ học viên đang thi được lấy kết nối giám sát.');
        return observerTargets(db, examId, exam, classroom, uid, now);
    }
    if (['saveEvent', 'send', 'health'].includes(data.action) && !(classroom.studentIds || []).includes(studentId)) throw new HttpsError('permission-denied', 'Học sinh không thuộc lớp của bài thi.');

    if (['requestSubmission', 'approveSubmission', 'approveSavedSubmission'].includes(data.action)) return submission({ db, root, examId, uid, classroom, data, now, student });
    if (['configureAdvanced','recordingConsent','advancedObserve','saveClipPart','clipData','advancedTimeline','saveCase','listCases'].includes(data.action)) return advanced({ db, root, examId, uid, classroom, data, now });
    if (['replyRequest', 'pinTask', 'previewTimeCorrection', 'correctTime', 'requestSave', 'saveCheckResult', 'attachment', 'requestPresence', 'confirmPresence', 'scheduleReview', 'finishReviewReminder'].includes(data.action)) return workflow({ db, root, examId, uid, classroom, data, now, staff });
    if (['requestHelp', 'resolveRequest', 'remindUnread', 'withdrawAnnouncement', 'setSupportPaused'].includes(data.action)) return assistance({ db, root, examId, uid, classroom, data, now, student });
    if (data.action === 'desk') {
        const settings = (await root.get()).data() || {};
        const [requests, messages, operations, pins, saveChecks, presence, reminders] = await Promise.all([
            root.collection('requests').get(),
            reconcileActions({ db, root, examId, now }), root.collection('operations').get(), root.collection('pins').get(), root.collection('saveChecks').get(), root.collection('presence').get(), root.collection('reminders').where('createdBy', '==', uid).get(),
        ]);
        const permissions = (await root.collection('controls').get()).docs.map(d => ({ studentId: d.id, ...d.data() }));
        const consents = (await root.collection('recordingConsents').get()).docs.map(d => ({ id: d.id, ...d.data() }));
        return { permissions, advanced: settings.advanced || advancedDefaults, recordingConsents: consents, supportPaused: settings.supportPaused === true, serverNow: now, reminders: reminders.docs.map(d => ({ id: d.id, ...d.data() })), presence: presence.docs.map(d => ({ id: d.id, ...d.data() })), timeGrants: operations.docs.map(d => ({ id: d.id, ...d.data() })).filter(o => ['extend','incident'].includes(o.kind)), pins: pins.docs.map(d => ({ id: d.id, ...d.data() })), saveChecks: saveChecks.docs.map(d => ({ id: d.id, ...d.data() })), questionNotices: exam.questionNotices || {}, paperQuestionNotices: exam.paperQuestionNotices || {}, requests: requests.docs.map(d => ({ id: d.id, ...d.data() })), messages, announcements: operations.docs.map(d => ({ id: d.id, ...d.data() })).filter(o => o.kind === 'announce') };
    }
    if (data.action === 'operationsState') return { questionNotices: exam.questionNotices || {}, paperQuestionNotices: exam.paperQuestionNotices || {} };
    if (data.action === 'operate') return operate({ db, root, examId, uid, classroom, data, now });
    if (data.action === 'source') {
        if (!student || !['monitor', 'window', 'browser', 'unknown'].includes(data.source)) throw new HttpsError('invalid-argument', 'Nguồn chia sẻ không hợp lệ.');
        await db.doc(`examResults/${examId}_${uid}`).set({ examId, studentId: uid,
            screenSource: { source: data.source, updatedAt: now } }, { merge: true });
        return { ok: true };
    }
    if (data.action === 'focus') {
        if (data.focusStudentId && !(classroom.studentIds || []).includes(data.focusStudentId)) throw new HttpsError('permission-denied', 'Học sinh không thuộc lớp.');
        await db.runTransaction(async tx => {
            const ref = db.doc(`exams/${examId}`);
            const latest = await tx.get(ref);
            if (!data.monitorPeerId || latest.data()?.screenMonitorPeerId !== data.monitorPeerId) throw new HttpsError('failed-precondition', 'Phiên giám sát đã thay đổi.');
            tx.update(ref, { screenFocus: { studentId: data.focusStudentId || null, monitorPeerId: data.monitorPeerId, expiresAt: now + 30000 } });
        });
        return { ok: true };
    }
    if (data.action === 'connections') {
        let query = root.collection('connections').orderBy(FieldPath.documentId(), 'desc').limit(101);
        if (data.cursor) query = query.startAfter(id(data.cursor));
        const snap = await query.get();
        const docs = snap.docs.slice(0, 100);
        return { entries: docs.map(d => ({ id: d.id, ...d.data() })), cursor: snap.size > 100 ? docs[docs.length - 1].id : null };
    }
    if (data.action === 'prepare') {
        if (!student) throw new HttpsError('permission-denied', 'Chỉ học sinh được kiểm tra trước thi.');
        const result = db.doc(`examResults/${examId}_${uid}`);
        await db.runTransaction(async tx => {
            const snap = await tx.get(result);
            if (snap.data()?.status === 'completed') throw new HttpsError('failed-precondition', 'Bài đã nộp.');
            if (!snap.exists) tx.set(result, { examId, studentId: uid, status: 'preflight', displayName: userSnap.data().displayName || userSnap.data().name || 'Học sinh' });
        });
        return { ok: true };
    }
    if (data.action === 'cameraConsent') {
        if (!student || exam.requireCamera !== true) throw new HttpsError('permission-denied', 'Camera chưa được bật cho ca thi này.');
        const result = db.doc(`examResults/${examId}_${uid}`);
        await db.runTransaction(async tx => {
            const attempt = (await tx.get(result)).data();
            if (attempt?.submissionState === 'pending' || ['completed', 'graded'].includes(attempt?.status)) {
                throw new HttpsError('failed-precondition', 'Bài thi đã được gửi.');
            }
            if (!attempt) tx.set(result, { examId, studentId: uid, status: 'preflight', displayName: userSnap.data().displayName || 'Học sinh', cameraConsentAt: now });
            else if (!attempt.cameraConsentAt) tx.update(result, { cameraConsentAt: now });
        });
        return { ok: true };
    }
    if (data.action === 'saveEvent' || data.action === 'cameraEvidence') {
        const automaticCamera = data.action === 'cameraEvidence';
        const manualCamera = !automaticCamera && data.source === 'camera';
        const fromCamera = automaticCamera || manualCamera;
        const eventKey = id(data.eventId, 'Sự kiện');
        const eventId = automaticCamera ? `camera_${createHash('sha256').update(uid).update(':').update(eventKey).digest('hex')}` : eventKey;
        const alertCamera = manualCamera && data.type === 'CAMERA' && CAMERA_ALERTS.includes(data.reason);
        if (automaticCamera ? !student || !CAMERA_REASONS.includes(data.reason)
            : (!['TAB', 'CAM', 'MANUAL'].includes(data.type) && !alertCamera) || !Number.isInteger(data.count) || data.count < 1 || (manualCamera && data.type !== 'MANUAL' && !alertCamera)) {
            throw new HttpsError('invalid-argument', 'Sự kiện không hợp lệ.');
        }
        const ref = events.doc(eventId);
        const previous = await ref.get();
        if (previous.exists) {
            if (automaticCamera && (previous.data().studentId !== uid || previous.data().createdBy !== uid || previous.data().type !== 'CAMERA')) {
                throw new HttpsError('permission-denied', 'Không có quyền xem sự kiện này.');
            }
            return automaticCamera ? { id: eventId, saved: true } : { id: eventId, ...previous.data() };
        }
        const paired = Object.prototype.hasOwnProperty.call(data, 'screenImage');
        if (paired && !fromCamera) throw new HttpsError('invalid-argument', 'Ảnh màn hình bổ sung chỉ dùng cùng sự kiện camera.');
        const image = jpeg(data.image);
        const screenImage = paired ? jpeg(data.screenImage) : null;
        if (fromCamera) {
            if (exam.requireCamera !== true) throw new HttpsError('failed-precondition', 'Ca thi chưa bật camera.');
            const attemptRef = db.doc(`examResults/${examId}_${studentId}`);
            const rateRef = root.collection('cameraUploads').doc(studentId);
            await db.runTransaction(async tx => {
                const [attemptSnap, rateSnap] = await Promise.all([tx.get(attemptRef), tx.get(rateRef)]);
                const attempt = attemptSnap.data();
                if (attempt?.status !== 'in_progress' || attempt.submissionState === 'pending' || !attempt.cameraConsentAt) {
                    throw new HttpsError('failed-precondition', 'Camera chỉ hoạt động trong lượt thi đang diễn ra đã xác nhận.');
                }
                if (!automaticCamera) return;
                const rate = rateSnap.data();
                if (rate?.eventId === eventId) return;
                if (rate && now - rate.time < 2000) throw new HttpsError('resource-exhausted', 'Đang lưu sự kiện trước.');
                tx.set(rateRef, { eventId, time: now });
            });
        }
        const saveImage = async (bytes, suffix = '') => {
            if (!bytes) return null;
            const path = `exam-monitoring/${examId}/${studentId}/${eventId}${suffix}.jpg`;
            try {
                await getStorage().bucket().file(path).save(bytes, { resumable: false, metadata: { contentType: 'image/jpeg', cacheControl: 'private, no-store' },
                    ...(fromCamera ? { preconditionOpts: { ifGenerationMatch: 0 } } : {}) });
            } catch (error) { if (!fromCamera || Number(error.code) !== 412) throw error; }
            return path;
        };
        const [imagePath, screenImagePath] = await Promise.all([saveImage(image), saveImage(screenImage, '-screen')]);
        const event = { studentId, name: String((automaticCamera ? userSnap.data().displayName || userSnap.data().name : data.name) || 'Học sinh').slice(0, 200),
            type: automaticCamera ? 'CAMERA' : data.type, count: automaticCamera ? 1 : data.count,
            time: Number.isFinite(data.time) ? data.time : now, capturedAt: Number.isFinite(data.capturedAt) ? data.capturedAt : null,
            receivedAt: now, imagePath, captureError: String(data.captureError || '').slice(0, 400), review: !automaticCamera && data.type === 'MANUAL' ? 'check' : 'unreviewed', note: !automaticCamera && data.type === 'MANUAL' ? String(data.note || '').slice(0, 2000) : '', createdBy: uid,
            ...(fromCamera ? { source: 'camera', reason: automaticCamera || alertCamera ? data.reason : 'manual' } : {}),
            ...(paired ? { screenImagePath, screenCapturedAt: Number.isFinite(data.screenCapturedAt) ? data.screenCapturedAt : null,
                screenCaptureError: String(data.screenCaptureError || '').slice(0, 400) } : {}) };
        try { await ref.create(event); } catch (error) { if (error.code !== 6 && error.code !== 'already-exists') throw error; }
        return automaticCamera ? { id: eventId, saved: true } : { id: eventId, ...(await ref.get()).data() };
    }
    if (data.action === 'events') {
        const limit = 100;
        let query = events.orderBy(FieldPath.documentId()).limit(limit + 1);
        if (data.cursor) query = query.startAfter(id(data.cursor));
        const snap = await query.get();
        const docs = snap.docs.slice(0, limit);
        return { events: docs.map(d => ({ id: d.id, ...d.data() })), cursor: snap.size > limit ? docs[docs.length - 1].id : null };
    }
    if (data.action === 'image') {
        const event = (await events.doc(id(data.eventId)).get()).data();
        const path = data.frame === 'screen' ? event?.screenImagePath : event?.imagePath;
        if (!path) throw new HttpsError('not-found', 'Sự kiện không có ảnh từ nguồn này.');
        const [buffer] = await getStorage().bucket().file(path).download();
        return { image: buffer.toString('base64') };
    }
    if (data.action === 'review') {
        const ref = events.doc(id(data.eventId));
        const change = reviewInput(data);
        await db.runTransaction(async tx => {
            const snap = await tx.get(ref);
            if (!snap.exists) throw new HttpsError('not-found', 'Không tìm thấy sự kiện.');
            if ((snap.data().reviewedAt || 0) !== (data.expectedVersion || 0)) throw new HttpsError('aborted', 'Ghi chú đã được người khác cập nhật. Tải lại trước khi sửa.');
            tx.update(ref, { ...change, reviewedAt: now, reviewedBy: uid });
        });
        return { ...change, reviewedAt: now, reviewedBy: uid };
    }
    if (data.action === 'send') {
        const text = typeof data.text === 'string' ? data.text.trim() : '';
        if (!text || text.length > 500) throw new HttpsError('invalid-argument', 'Nhắc nhở phải từ 1 đến 500 ký tự.');
        const messageId = id(data.messageId);
        const ref = root.collection('messages').doc(messageId);
        await db.runTransaction(async tx => {
            const existing = await tx.get(ref);
            if (existing.exists) return;
            tx.create(ref, { studentId, text, sentAt: now, sentBy: uid, readAt: null });
        });
        return { id: messageId, sentAt: now };
    }
    if (data.action === 'ack') {
        const ref = root.collection('messages').doc(id(data.messageId));
        await db.runTransaction(async tx => {
            const snap = await tx.get(ref);
            if (snap.data()?.studentId !== uid) throw new HttpsError('permission-denied', 'Không có quyền đọc tin nhắn này.');
            if (!snap.data().readAt) tx.update(ref, { readAt: now });
        });
        return { ok: true };
    }
    if (data.action === 'inbox') {
        const settings = (await root.get()).data() || {};
        const [messages, health, result, controls, requests, saveChecks, presence] = await Promise.all([
            root.collection('messages').where('studentId', '==', uid).get(), root.collection('health').doc(uid).get(), db.doc(`examResults/${examId}_${uid}`).get(), root.collection('controls').doc(uid).get(), root.collection('requests').where('studentId', '==', uid).get(), root.collection('saveChecks').where('studentId', '==', uid).get(), root.collection('presence').where('studentId', '==', uid).get(),
        ]);
        const consent = (await root.collection('recordingConsents').doc(uid).get()).data();
        const telemetry = health.data();
        return { advanced: settings.advanced || advancedDefaults, recordingConsent: consent && consent.peerId === result.data()?.screenPeerId ? consent : null, serverNow: now, supportPaused: settings.supportPaused === true, presence: presence.docs.map(d => ({ id: d.id, ...d.data() })), saveChecks: saveChecks.docs.map(d => ({ id: d.id, ...d.data() })), requests: requests.docs.map(d => ({ id: d.id, ...d.data() })), messages: messages.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => b.sentAt - a.sentAt),
            questionNotices: (exam.paperMode === 'multiple'
                ? exam.paperQuestionNotices?.[result.data()?.paperCode || variantCode(exam, uid)]
                : exam.questionNotices) || {},
            extraTimeSeconds: controls.data()?.extraTimeSeconds || 0, leavePermission: controls.data()?.leavePermission || null,
            health: telemetry && telemetry.peerId === result.data()?.screenPeerId ? telemetry : null };
    }
    if (data.action === 'health') {
        if (!HEALTH.includes(data.state)) throw new HttpsError('invalid-argument', 'Trạng thái không hợp lệ.');
        // Only the current monitor may record observations. Prevent old tabs polluting totals.
        if (!data.monitorPeerId || data.monitorPeerId !== exam.screenMonitorPeerId) throw new HttpsError('failed-precondition', 'Phiên giám sát đã thay đổi.');
        const ref = root.collection('health').doc(studentId);
        await db.runTransaction(async tx => {
            const snap = await tx.get(ref);
            const latestExam = await tx.get(db.doc(`exams/${examId}`));
            if (latestExam.data()?.screenMonitorPeerId !== data.monitorPeerId) throw new HttpsError('failed-precondition', 'Phiên giám sát đã thay đổi.');
            const prior = snap.data() || {};
            const gap = now - (prior.updatedAt || now);
            const elapsed = prior.monitorPeerId === data.monitorPeerId && gap >= 0 && gap <= 20000 ? gap : 0;
            const totals = { ...(prior.totals || {}) };
            if (prior.state && prior.state !== 'completed' && elapsed) totals[prior.state] = (totals[prior.state] || 0) + elapsed;
            const observationRestarted = !prior.updatedAt || prior.monitorPeerId !== data.monitorPeerId || gap < 0 || gap > 20000;
            const changed = observationRestarted || prior.state !== data.state || prior.peerId !== String(data.peerId || '') || prior.monitorPeerId !== data.monitorPeerId;
            if (changed) tx.create(root.collection('connections').doc(`${now}_${randomUUID()}`), {
                studentId, time: now, from: prior.state || null, state: data.state,
                peerId: String(data.peerId || ''), previousPeerId: prior.peerId || null,
                observationRestarted, peerChanged: !!prior.peerId && prior.peerId !== String(data.peerId || ''),
                monitorPeerId: data.monitorPeerId,
            });
            const transitions = prior.state !== data.state ? (prior.transitions || 0) + 1 : prior.transitions || 0;
            tx.set(ref, { state: data.state, peerId: String(data.peerId || ''), monitorPeerId: data.monitorPeerId,
                updatedAt: now, lastFrameAt: data.state === 'receiving' ? now : prior.lastFrameAt || null, totals, transitions,
                firstObservedAt: prior.firstObservedAt || now });
        });
        return { ok: true };
    }
    if (data.action === 'report') {
        const [health, messages, operations, requests, pins, saveChecks, presence, reminders] = await Promise.all([root.collection('health').get(), root.collection('messages').get(), root.collection('operations').get(), root.collection('requests').get(), root.collection('pins').get(), root.collection('saveChecks').get(), root.collection('presence').get(), root.collection('reminders').where('createdBy', '==', uid).get()]);
        return { generatedAt: now, reminders: reminders.docs.map(d => ({ id: d.id, ...d.data() })), presence: presence.docs.map(d => ({ id: d.id, ...d.data() })), requests: requests.docs.map(d => ({ id: d.id, ...d.data() })), pins: pins.docs.map(d => ({ id: d.id, ...d.data() })), saveChecks: saveChecks.docs.map(d => ({ id: d.id, ...d.data() })), operations: operations.docs.map(d => ({ id: d.id, ...d.data() })), health: health.docs.map(d => ({ studentId: d.id, ...d.data() })), messages: messages.docs.map(d => ({ id: d.id, ...d.data() })) };
    }
    throw new HttpsError('invalid-argument', 'Thao tác không hỗ trợ.');
}

exports.examMonitoring = onCall({ enforceAppCheck: true, timeoutSeconds: 60, memory: '512MiB' }, async request => {
    try { return await handleMonitoring(request); }
    catch (error) {
        if (error instanceof HttpsError) throw error;
        const requestId = randomUUID();
        // Never log payloads: they can include images, video and student answers.
        console.error('examMonitoring failure', { requestId, action: String(request.data?.action || '').slice(0,80), code: String(error.code || 'unknown'), message: String(error.message || '').slice(0,800) });
        const code = error.code === 7 || error.code === 'PERMISSION_DENIED' ? 'failed-precondition' : error.code === 8 ? 'resource-exhausted' : error.code === 14 ? 'unavailable' : 'internal';
        throw new HttpsError(code, code === 'failed-precondition' ? 'Dịch vụ giám sát chưa có quyền truy cập dữ liệu máy chủ. Quản trị viên cần kiểm tra IAM của Cloud Functions.' : 'Không xử lý được yêu cầu giám sát.', { requestId });
    }
});


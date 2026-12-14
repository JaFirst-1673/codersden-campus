const { getStorage } = require('firebase-admin/storage');
const { HttpsError } = require('firebase-functions/v2/https');
const { createHash } = require('crypto');
const { id } = require('./policy');
const fail = message => { throw new HttpsError('failed-precondition', message); };
const rows = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }));
const defaults = { enabled: false, autoFocus: false, recording: false, preSeconds: 30, postSeconds: 10, disconnectSeconds: 20, staticSeconds: 60, tabCount: 3, windowSeconds: 60, cooldownSeconds: 60, ignorePermitted: true, excludedStudents: [] };
exports.defaults = defaults;
function configInput(value, classroom) {
    const c = { ...defaults, ...value };
    for (const key of ['enabled','autoFocus','recording','ignorePermitted']) if (typeof c[key] !== 'boolean') fail('Thiết lập bật/tắt không hợp lệ.');
    for (const [key,min,max] of [['disconnectSeconds',10,300],['staticSeconds',30,300],['tabCount',2,20],['windowSeconds',30,300],['cooldownSeconds',15,600]]) if (!Number.isInteger(c[key]) || c[key] < min || c[key] > max) fail(`Ngưỡng ${key} không hợp lệ.`);
    if (![30,60].includes(c.preSeconds) || c.postSeconds !== 10) fail('Bộ đệm trước 30/60 giây, sau 10 giây.');
    if (!Array.isArray(c.excludedStudents) || c.excludedStudents.some(s => !(classroom.studentIds || []).includes(s))) fail('Ngoại lệ không thuộc lớp.');
    return Object.fromEntries(Object.keys(defaults).map(k => [k, c[k]]));
}
exports.advanced = async ({ db, root, examId, uid, classroom, data, now }) => {
    if (data.action === 'configureAdvanced') {
        const config = configInput(data.config, classroom), operationId = id(data.operationId);
        return db.runTransaction(async tx => {
            const op = root.collection('operations').doc(operationId);
            const [old, settings] = await Promise.all([tx.get(op), tx.get(root)]);
            if (old.exists) return old.data();
            const previous = settings.data()?.advanced || defaults;
            const recordingChanged = previous.recording !== config.recording || previous.preSeconds !== config.preSeconds;
            const revision = recordingChanged ? operationId : previous.revision || operationId;
            const advanced = { ...config, revision, updatedAt: now, updatedBy: uid };
            tx.set(root, { advanced }, { merge: true });
            tx.create(op, { kind: 'advancedConfig', createdAt: now, createdBy: uid, config: advanced });
            return advanced;
        });
    }
    if (data.action === 'recordingConsent') {
        if (typeof data.accepted !== 'boolean') fail('Cần xác nhận lựa chọn.');
        return db.runTransaction(async tx => {
            const [settings, result] = await Promise.all([tx.get(root), tx.get(db.doc(`examResults/${examId}_${uid}`))]);
            const c = settings.data()?.advanced, r = result.data();
            if (!c?.recording || c.revision !== data.revision || !r?.screenPeerId || !['in_progress','preflight'].includes(r.status)) fail('Hãy kết nối chia sẻ và tải lại thông báo ghi hình hiện tại.');
            const consent = { studentId: uid, revision: c.revision, peerId: r.screenPeerId, accepted: data.accepted, time: now };
            tx.set(root.collection('recordingConsents').doc(uid), consent);
            return consent;
        });
    }
    if (data.action === 'advancedObserve') {
        const studentId = id(data.studentId), observationId = id(data.observationId);
        if (!(classroom.studentIds || []).includes(studentId) || !['answer','content','rule'].includes(data.kind)) fail('Quan sát không hợp lệ.');
        const details = String(data.details || '').slice(0,2000);
        return db.runTransaction(async tx => {
            const ref = root.collection('observations').doc(observationId);
            const [existing, exam] = await Promise.all([tx.get(ref), tx.get(db.doc(`exams/${examId}`))]);
            if (existing.exists) return existing.data();
            if (!data.monitorPeerId || exam.data()?.screenMonitorPeerId !== data.monitorPeerId) fail('Phiên quan sát đã thay đổi.');
            const row = { studentId, kind: data.kind, details, time: now, observedAt: Number.isFinite(data.observedAt) ? data.observedAt : now, createdBy: uid };
            tx.create(ref, row); return row;
        });
    }
    if (data.action === 'saveClipPart') {
        const studentId = id(data.studentId), clipId = id(data.clipId), groupId = id(data.groupId);
        if (!(classroom.studentIds || []).includes(studentId)) fail('Học sinh không thuộc lớp.');
        if (!['video/webm','video/mp4'].includes(data.mime) || typeof data.base64 !== 'string' || data.base64.length > 4200000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data.base64)) fail('Đoạn video không hợp lệ hoặc quá 3 MB.');
        const bytes = Buffer.from(data.base64, 'base64');
        if (!bytes.length || bytes.length > 3 * 1024 * 1024 || (data.mime === 'video/webm' ? bytes.subarray(0,4).toString('hex') !== '1a45dfa3' : bytes.subarray(4,8).toString() !== 'ftyp')) fail('Định dạng video không hợp lệ.');
        if (!Number.isFinite(data.from) || !Number.isFinite(data.to) || data.to < data.from || data.to - data.from > 15000 || data.from < now - 10 * 60000 || data.to > now + 30000) fail('Khoảng ghi hình không hợp lệ.');
        const ref = root.collection('clips').doc(clipId);
        const previous = await ref.get();
        if (previous.exists) return { id: clipId, ...previous.data() };
        const check = async tx => {
            const [settings, consent, exam, result] = await Promise.all([tx.get(root), tx.get(root.collection('recordingConsents').doc(studentId)), tx.get(db.doc(`exams/${examId}`)), tx.get(db.doc(`examResults/${examId}_${studentId}`))]);
            const c = settings.data()?.advanced, a = consent.data();
            if (!c?.recording || c.revision !== data.revision || !a?.accepted || a.revision !== c.revision || a.peerId !== data.peerId || a.time > data.from || result.data()?.screenPeerId !== data.peerId || result.data()?.screenSource?.source !== 'monitor' || exam.data()?.screenMonitorPeerId !== data.monitorPeerId) fail('Chưa có xác nhận ghi hình hợp lệ hoặc phiên đã thay đổi.');
        };
        await db.runTransaction(check);
        const sha256 = createHash('sha256').update(bytes).digest('hex');
        const path = `exam-monitoring/${examId}/clips/${clipId}/${sha256}`;
        await getStorage().bucket().file(path).save(bytes, { resumable: false, metadata: { contentType: data.mime, cacheControl: 'private, no-store' } });
        return db.runTransaction(async tx => {
            const existing = await tx.get(ref);
            if (existing.exists) return { id: clipId, ...existing.data() };
            await check(tx);
            const row = { studentId, groupId, reason: String(data.reason || '').slice(0,500), from: data.from, to: data.to, time: data.from, mime: data.mime, path, sha256, size: bytes.length, revision: data.revision, peerId: data.peerId, createdBy: uid, savedAt: now };
            tx.create(ref, row); return { id: clipId, ...row };
        });
    }
    if (data.action === 'clipData') {
        const clip = (await root.collection('clips').doc(id(data.clipId)).get()).data();
        if (!clip) fail('Không tìm thấy đoạn ghi hình.');
        const [bytes] = await getStorage().bucket().file(clip.path).download();
        return { base64: bytes.toString('base64'), mime: clip.mime, sha256: clip.sha256 };
    }
    if (data.action === 'advancedTimeline') {
        const names = ['events','connections','messages','observations','clips','operations'];
        const snapshots = await Promise.all(names.map(n => root.collection(n).get()));
        const items = snapshots.flatMap((s,i) => rows(s).flatMap(row => {
            const category = names[i];
            const studentIds = row.studentId ? [row.studentId] : row.applied || [];
            const item = { ...row, ref: `${category}/${row.id}`, category, studentIds, time: row.time || row.sentAt || row.createdAt || row.from || 0 };
            return category === 'messages' && row.readAt ? [item, { ...item, ref: item.ref + ':read', category: 'receipt', time: row.readAt }] : [item];
        })).filter(e => e.time >= Number(data.from || 0) && e.time <= Number(data.to || now)).sort((a,b) => a.time - b.time);
        return { items: items.slice(-2000), truncated: items.length > 2000, generatedAt: now };
    }
    if (data.action === 'saveCase') {
        const caseId = id(data.caseId), refs = data.refs;
        if (!Array.isArray(refs) || !refs.length || refs.length > 100 || !String(data.title || '').trim()) fail('Chọn 1–100 mục và nhập tiêu đề.');
        const unique = [...new Set(refs)];
        const snapshots = await Promise.all(unique.map(ref => {
            if (typeof ref !== 'string' || !/^(events|connections|messages|observations|clips|operations)\/[A-Za-z0-9_-]{1,160}$/.test(ref)) fail('Tham chiếu hồ sơ không hợp lệ.');
            return db.doc(`examMonitoring/${examId}/${ref}`).get();
        }));
        if (snapshots.some(s => !s.exists)) fail('Có dữ liệu đã mất, hãy tải lại dòng thời gian.');
        const studentIds = [...new Set(snapshots.flatMap(s => s.data().studentId ? [s.data().studentId] : s.data().applied || []))].filter(s => (classroom.studentIds || []).includes(s));
        const studentDocs = await Promise.all(studentIds.map(s => db.doc(`users/${s}`).get()));
        const students = studentIds.map((studentId,i) => ({ studentId, name: studentDocs[i].data()?.displayName || studentDocs[i].data()?.name || studentId }));
        const record = { examId, students, title: String(data.title).trim().slice(0,200), note: String(data.note || '').slice(0,2000), refs: unique, items: snapshots.map((s,i) => ({ ref: unique[i], ...s.data() })), createdAt: now, createdBy: uid };
        if (JSON.stringify(record).length > 700000) fail('Hồ sơ quá lớn; chọn ít mục hơn.');
        const ref = root.collection('cases').doc(caseId);
        return db.runTransaction(async tx => { const existing = await tx.get(ref); if (existing.exists) return existing.data(); tx.create(ref, record); return record; });
    }
    if (data.action === 'listCases') return { cases: rows(await root.collection('cases').get()) };
    throw new HttpsError('invalid-argument', 'Thao tác nâng cao không hợp lệ.');
};

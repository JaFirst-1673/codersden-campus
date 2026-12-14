import { useEffect, useState } from 'react';
import { doc, getDoc, onSnapshot, runTransaction } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { createScreenPeer, watchMediaCall } from '../services/proctoring/peerScreen';

export default function useExamScreenMonitor(examId, enabled, cameraEnabled = false) {
    const [streams, setStreams] = useState({});
    const [cameraStreams, setCameraStreams] = useState({});
    const [error, setError] = useState('');
    const [health, setHealth] = useState({});
    const [monitorPeerId, setMonitorPeerId] = useState(null);
    useEffect(() => {
        setStreams({}); setCameraStreams({}); setError(''); setHealth({}); setMonitorPeerId(null);
        if (!enabled || !examId) return;
        let disposed = false;
        let peer;
        let unsubscribe;
        let registeredId = null;
        const calls = new Map();
        const cameras = new Map();
        const removeCamera = (sid, entry) => {
            if (cameras.get(sid) !== entry) return;
            cameras.delete(sid);
            entry.unwatch?.();
            entry.unsubscribe?.();
            clearTimeout(entry.timeout);
            entry.call.close();
            if (!disposed) setCameraStreams(prev => { const next = { ...prev }; delete next[sid]; return next; });
        };
        const examRef = doc(db, 'exams', examId);
        const remove = (sid, entry) => {
            if (calls.get(sid) !== entry) return;
            calls.delete(sid);
            clearInterval(entry.statsTimer);
            if (!disposed) setHealth(prev => ({ ...prev, [sid]: { state: 'disconnected', peerId: entry.call.peer, updatedAt: Date.now() } }));
            entry.unwatch?.(); entry.unsubscribe?.(); clearTimeout(entry.timeout);
            entry.call.close();
            if (!disposed) setStreams(prev => { const next = { ...prev }; delete next[sid]; return next; });
        };
        try { peer = createScreenPeer(); }
        catch (e) { setError(e.message); return; }
        peer.on('open', async id => {
            if (disposed) return;
            try {
                if (registeredId === id) { setError(''); return; }
                // Random, per-session ID; the second monitor explicitly replaces the first.
                await runTransaction(db, async tx => {
                    const exam = await tx.get(examRef);
                    if (!exam.exists()) throw new Error('Không tìm thấy bài thi.');
                    if (!disposed) tx.update(examRef, { screenMonitorPeerId: id });
                });
                if (disposed) return;
                setError('');
                setMonitorPeerId(id); registeredId = id;
                unsubscribe?.();
                unsubscribe = onSnapshot(examRef, { includeMetadataChanges: true }, snap => {
                    // Cached/pending snapshots are not evidence of another monitor.
                    // Metadata-only updates must be delivered to verify ownership online.
                    if (disposed || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
                    if (snap.data()?.screenMonitorPeerId !== id) {
                        calls.forEach((entry, sid) => remove(sid, entry));
                        cameras.forEach((entry, sid) => removeCamera(sid, entry));
                        peer.destroy(); setMonitorPeerId(null);
                        setError(snap.data()?.screenMonitorPeerId
                            ? 'Một phiên giám thị khác đã tiếp quản. Chỉ giữ một tab giám sát, rồi đóng và mở lại tại đây.'
                            : 'Phiên giám sát đã bị xóa hoặc kết thúc. Đóng và mở lại giám sát để kết nối lại.');
                    }
                }, () => { if (!disposed) { calls.forEach((entry, sid) => remove(sid, entry)); cameras.forEach((entry, sid) => removeCamera(sid, entry)); peer.destroy(); setMonitorPeerId(null); setError('Không đọc được phiên giám sát.'); } });
            } catch { if (!disposed) { peer.destroy(); setError('Không đăng ký được giám thị. Kiểm tra quyền cập nhật bài thi.'); } }
        });
        peer.on('call', async call => {
            const { studentId, examId: incomingExam, media } = call.metadata || {};
            if (disposed || incomingExam !== examId || typeof studentId !== 'string' || studentId.includes('/') || (media && media !== 'camera')) { call.close(); return; }
            try {
                const resultRef = doc(db, 'examResults', `${examId}_${studentId}`);
                const result = await getDoc(resultRef);
                const data = result.data();
                // Identity is bound to the authenticated student's Firestore registration,
                // not the display name supplied by a caller.
                if (disposed || !data || data.screenPeerId !== call.peer || ['completed','graded'].includes(data.status) ||
                    data.studentId !== studentId || data.examId !== examId) {
                    call.close(); return;
                }
                if (media === 'camera') {
                    const valid = attempt => attempt?.status === 'in_progress' && attempt.submissionState !== 'pending'
                        && attempt.cameraConsentAt && attempt.screenPeerId === call.peer;
                    if (!cameraEnabled || !valid(data) || (!cameras.has(studentId) && cameras.size >= 9)) { call.close(); return; }
                    const previousCamera = cameras.get(studentId);
                    if (previousCamera) removeCamera(studentId, previousCamera);
                    const entry = { call };
                    const close = () => removeCamera(studentId, entry);
                    cameras.set(studentId, entry);
                    const publish = () => {
                        if (!disposed && cameras.get(studentId) === entry && entry.connected && entry.stream) {
                            setCameraStreams(prev => ({ ...prev, [studentId]: entry.stream }));
                        }
                    };
                    call.on('stream', stream => {
                        if (cameras.get(studentId) !== entry) return;
                        entry.stream = stream;
                        stream.getVideoTracks().forEach(track => track.addEventListener('ended', close));
                        publish();
                    });
                    call.answer();
                    entry.timeout = setTimeout(close, 25000);
                    entry.unwatch = watchMediaCall(call, () => { entry.connected = true; clearTimeout(entry.timeout); publish(); }, close);
                    if (cameras.get(studentId) === entry) {
                        entry.unsubscribe = onSnapshot(resultRef, snapshot => { if (!valid(snapshot.data())) close(); }, close);
                    }
                    return;
                }
                if (!calls.has(studentId) && calls.size >= 9) { call.close(); return; }
                const previous = calls.get(studentId);
                if (previous) remove(studentId, previous);
                const entry = { call, lastAdvance: Date.now(), frames: 0, bytes: 0, polling: false };
                const inspect = async () => {
                    if (disposed || calls.get(studentId) !== entry || entry.polling) return;
                    entry.polling = true;
                    try {
                        const stats = await call.peerConnection.getStats();
                        if (disposed || calls.get(studentId) !== entry) return;
                        let frames = 0, bytes = 0;
                        stats.forEach(report => {
                            if (report.type === 'inbound-rtp' && (report.kind === 'video' || report.mediaType === 'video')) {
                                frames += report.framesDecoded || 0; bytes += report.bytesReceived || 0;
                            }
                        });
                        if (frames > entry.frames) entry.lastAdvance = Date.now();
                        entry.frames = frames; entry.bytes = bytes;
                        const state = frames > 0 && Date.now() - entry.lastAdvance < 15000 ? 'receiving' : Date.now() - entry.lastAdvance >= 15000 ? 'stalled' : 'waiting';
                        setHealth(prev => ({ ...prev, [studentId]: { state, peerId: call.peer, updatedAt: Date.now(), frames } }));
                    } catch {
                        if (!disposed && calls.get(studentId) === entry) setHealth(prev => ({ ...prev, [studentId]: { state: 'waiting', peerId: call.peer, updatedAt: Date.now() } }));
                    } finally { entry.polling = false; }
                };
                calls.set(studentId, entry);
                call.on('stream', stream => {
                    if (disposed || calls.get(studentId) !== entry) return;
                    // ontrack/stream may fire before ICE has connected.
                    entry.stream = stream;
                    if (entry.connected) setStreams(prev => ({ ...prev, [studentId]: stream }));
                    stream.getVideoTracks().forEach(track => track.addEventListener('ended', () => remove(studentId, entry)));
                });
                call.answer();
                entry.statsTimer = setInterval(inspect, 3000);
                entry.timeout = setTimeout(() => remove(studentId, entry), 25000);
                entry.unwatch = watchMediaCall(call, () => {
                    if (disposed || calls.get(studentId) !== entry) return;
                    entry.connected = true;
                    clearTimeout(entry.timeout);
                    if (entry.stream) setStreams(prev => ({ ...prev, [studentId]: entry.stream }));
                }, () => remove(studentId, entry));
                entry.unsubscribe = onSnapshot(resultRef, snapshot => {
                    const current = snapshot.data();
                    if (!current || ['completed','graded'].includes(current.status) || current.screenPeerId !== call.peer) remove(studentId, entry);
                }, () => remove(studentId, entry));
            } catch { call.close(); }
        });
        peer.on('error', e => { if (!disposed) setError(`Lỗi kết nối giám sát: ${e.type || 'network'}. Đóng rồi mở lại để thử lại.`); });
        peer.on('disconnected', () => { if (!disposed) setError('Mất kết nối máy chủ báo hiệu. Đang kết nối lại.'); });
        const retry = setInterval(() => { if (peer.disconnected && !peer.destroyed) { try { peer.reconnect(); } catch { if (!disposed) setError('Đang chờ kết nối lại máy chủ báo hiệu.'); } } }, 3000);
        return () => {
            disposed = true;
            clearInterval(retry); unsubscribe?.();
            calls.forEach((entry, sid) => remove(sid, entry));
            cameras.forEach((entry, sid) => removeCamera(sid, entry));
            const id = peer.id;
            peer.destroy();
            if (id) runTransaction(db, async tx => {
                const snap = await tx.get(examRef);
                if (snap.data()?.screenMonitorPeerId === id) tx.update(examRef, { screenMonitorPeerId: null });
            }).catch(() => {});
        };
    }, [examId, enabled, cameraEnabled]);
    return { streams, cameraStreams, error, health, monitorPeerId };
}

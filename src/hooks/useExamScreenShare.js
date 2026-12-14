import { LEARNER_EXAMS } from '../services/firebase/examAccess';
import { useCallback, useEffect, useRef, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { monitoringApi } from '../services/proctoring/monitoringApi';
import { applyScreenQuality, focusedForStudent } from '../services/proctoring/screenQuality';
import { db } from '../firebaseConfig';
import { captureExamScreen, createScreenPeer, watchMediaCall } from '../services/proctoring/peerScreen';

export default function useExamScreenShare(examId, studentId, cameraStream) {
    const [status, setStatus] = useState('idle');
    const [error, setError] = useState('');
    const [peerId, setPeerId] = useState(null);
    const session = useRef(null);
    const cameraStreamRef = useRef(cameraStream);
    cameraStreamRef.current = cameraStream;
    const getStream = useCallback(() => session.current?.stream, []);
    const stop = useCallback(() => {
        const s = session.current;
        session.current = null;
        if (!s) return;
        s.unsubscribe?.();
        clearInterval(s.retry);
        clearTimeout(s.deadline);
        clearTimeout(s.observerExpiry);
        s.unwatch?.();
        s.call?.close();
        s.closeCamera?.();
        s.clearObservers?.();
        s.peer?.destroy();
        s.stream?.getTracks().forEach(t => { t.onended = null; t.stop(); });
    }, []);
    useEffect(() => () => stop(), [stop, examId, studentId]);
    useEffect(() => { session.current?.dialCamera?.(); }, [cameraStream]);

    const start = useCallback(async () => {
        if (session.current?.starting) return false;
        stop();
        const s = { starting: true };
        session.current = s;
        const active = () => session.current === s;
        setStatus('connecting'); setError(''); setPeerId(null);
        try {
            // Must run directly in the click handler, before any network awaits.
            const stream = await captureExamScreen();
            if (!active()) { stream.getTracks().forEach(t => t.stop()); return false; }
            s.stream = stream;
            const reportSource = source => monitoringApi(examId, 'source', { source }).catch(() => {});
            reportSource('monitor');
            const updateQuality = async () => {
                if (!active() || s.qualityBusy) return;
                const focused = focusedForStudent(s.exam, studentId);
                if (s.focused === focused) return;
                s.qualityBusy = true;
                try {
                    await applyScreenQuality(stream.getVideoTracks()[0], focused);
                    s.focused = focused;
                } catch { /* Keep the working stream; retry without interrupting the exam. */ }
                finally { s.qualityBusy = false; }
            };
            stream.getVideoTracks()[0].onended = () => {
                if (!active()) return;
                stop(); setStatus('stopped');
                setPeerId(null);
                setError('Bạn đã dừng chia sẻ màn hình.');
            };
            s.peer = createScreenPeer();
            s.closeCamera = () => {
                const camera = s.camera;
                s.camera = null;
                clearTimeout(camera?.deadline);
                camera?.unwatch?.();
                camera?.call.close();
            };
            s.dialCamera = () => {
                const camera = cameraStreamRef.current;
                if (s.camera && s.camera.stream !== camera) s.closeCamera();
                if (!active() || !camera || !s.registered || !s.peer.open || !s.target || s.camera) return;
                const call = s.peer.call(s.target, camera, { metadata: { examId, studentId, media: 'camera' } });
                if (!call) return;
                const connection = { call, stream: camera };
                s.camera = connection;
                const reset = () => { if (s.camera === connection) s.closeCamera(); };
                connection.deadline = setTimeout(reset, 15000);
                connection.unwatch = watchMediaCall(call, () => clearTimeout(connection.deadline), reset);
            };
            const resetCall = () => {
                clearTimeout(s.deadline);
                s.unwatch?.(); s.unwatch = null;
                const old = s.call; s.call = null; old?.close();
                if (active() && !s.observersLive?.size) setStatus('waiting');
            };
            const dial = () => {
                if (!active() || !s.registered || !s.peer.open || !s.target || s.call) return;
                const call = s.peer.call(s.target, stream, { metadata: { examId, studentId } });
                if (!call) return;
                s.call = call;
                s.deadline = setTimeout(resetCall, 15000);
                s.unwatch = watchMediaCall(call, () => {
                    if (!active() || s.call !== call) return;
                    clearTimeout(s.deadline);
                    setStatus('live'); setError('');
                }, resetCall);
            };
            const observers = new Map();
            s.observersLive = new Set();
            const removeObserver = target => {
                const entry = observers.get(target);
                if (!entry) return;
                observers.delete(target);
                s.observersLive.delete(target);
                clearTimeout(entry.deadline);
                entry.unwatch?.();
                entry.call.close();
                if (active() && !s.call && !s.observersLive.size) setStatus('waiting');
            };
            s.clearObservers = () => [...observers.keys()].forEach(removeObserver);
            let checkingObservers = false;
            const reconnectObservers = async () => {
                if (!active() || !s.registered || !s.peer.open || checkingObservers) return;
                checkingObservers = true;
                try {
                    const result = await monitoringApi(examId, 'observerTargets');
                    if (!active()) return;
                    clearTimeout(s.observerExpiry);
                    s.observerExpiry = setTimeout(s.clearObservers, 12000);
                    const targets = new Set(result?.targets || []);
                    for (const target of observers.keys()) if (!targets.has(target) || target === s.target) removeObserver(target);
                    for (const target of targets) {
                        if (target === s.target || observers.has(target)) continue;
                        const call = s.peer.call(target, stream, { metadata: { examId, studentId } });
                        if (!call) continue;
                        const entry = { call, deadline: setTimeout(() => removeObserver(target), 12000) };
                        observers.set(target, entry);
                        entry.unwatch = watchMediaCall(call, () => {
                            clearTimeout(entry.deadline);
                            if (active() && observers.get(target) === entry) {
                                s.observersLive.add(target);
                                setStatus('live'); setError('');
                            }
                        }, () => removeObserver(target));
                    }
                } catch { s.clearObservers(); }
                finally { checkingObservers = false; }
            };
            const register = async () => {
                if (!active() || !s.peer.open || !s.peerId || s.registered || s.registering) return;
                s.registering = true;
                try {
                    await setDoc(doc(db, 'examResults', `${examId}_${studentId}`), {
                        examId, studentId, screenPeerId: s.peerId,
                    }, { merge: true });
                    if (!active()) return;
                    setPeerId(s.peerId); s.registered = true; setError(''); dial(); s.dialCamera(); reconnectObservers();
                } catch {
                    if (active()) setError('Chưa đăng ký được phiên chia sẻ với giám thị. Đang thử lại.');
                } finally { s.registering = false; }
            };
            s.peer.on('open', id => {
                s.peerId = id;
                return register();
            });
            s.peer.on('error', e => {
                if (!active()) return;
                resetCall();
                s.closeCamera();
                setError(`Chưa kết nối được giám thị (${e.type || 'network'}). Đang thử lại.`);
            });
            s.peer.on('disconnected', () => {
                if (active()) setError('Mất kết nối máy chủ báo hiệu. Đang thử lại.');
            });
            s.unsubscribe = onSnapshot(doc(db, LEARNER_EXAMS, examId), snap => {
                if (!active()) return;
                s.exam = snap.data();
                updateQuality();
                const target = s.exam?.screenMonitorPeerId || null;
                if (target !== s.target) { resetCall(); s.closeCamera(); s.target = target; }
                dial(); s.dialCamera();
            }, () => { if (active()) setError('Chưa đọc được phiên giám thị. Màn hình vẫn đang được chia sẻ trên máy này.'); });
            s.retry = setInterval(() => {
                const track = stream.getVideoTracks()[0];
                const source = track?.getSettings?.().displaySurface;
                if (track?.getSettings && source !== 'monitor') {
                    reportSource(['window', 'browser'].includes(source) ? source : 'unknown');
                    stop(); setStatus('error');
                    setError('Nguồn chia sẻ đã đổi sang tab/cửa sổ. Hãy chia sẻ lại và chọn Toàn bộ màn hình (Entire Screen).');
                    return;
                }
                updateQuality();
                if (s.peer.disconnected && !s.peer.destroyed) s.peer.reconnect();
                register();
                reconnectObservers();
                dial();
                s.dialCamera();
            }, 3000);
            s.starting = false;
            setStatus('waiting');
            return true;
        } catch (e) {
            if (active() && e.screenSource) monitoringApi(examId, 'source', { source: e.screenSource }).catch(() => {});
            if (active()) { stop(); setStatus('error'); setError(e.name === 'NotAllowedError' ? 'Bạn chưa cấp quyền chia sẻ màn hình.' : e.message); }
            return false;
        }
    }, [examId, studentId, stop]);
    return { start, stop, status, error, peerId, getStream };
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { captureEvidence, captureVideoFrame } from '../services/proctoring/captureEvidence';
import { blobBase64, monitoringApi } from '../services/proctoring/monitoringApi';

export default function useExamCamera(examId, enabled, inProgress, screenAccess) {
    const session = useRef(null);
    const queue = useRef(Promise.resolve());
    const scope = useRef(null);
    const active = useRef(inProgress);
    active.current = inProgress;
    const [stream, setStream] = useState(null);
    const [status, setStatus] = useState('idle');
    const [error, setError] = useState('');
    const [evidenceError, setEvidenceError] = useState('');

    const stop = useCallback(() => {
        const current = session.current;
        session.current = null;
        if (!current) return;
        if (current.track) current.track.onended = null;
        current.stream?.getTracks().forEach(track => track.stop());
        if (current.video) {
            current.video.pause();
            current.video.srcObject = null;
        }
    }, []);
    useEffect(() => {
        const scopeId = {};
        scope.current = scopeId;
        queue.current = Promise.resolve();
        setStream(null);
        setStatus('idle');
        setError('');
        setEvidenceError('');
        return () => { scope.current = null; stop(); };
    }, [enabled, examId, stop]);

    const capture = useCallback(reason => {
        if (!enabled || !active.current) return;
        const current = session.current;
        const scopeId = scope.current;
        const time = Date.now();
        const eventId = crypto.randomUUID();
        const frame = current?.track?.readyState === 'live' && !current.track.muted
            && current.video?.readyState >= 2 && !current.video.paused
            ? captureVideoFrame(current.video).catch(() => null) : Promise.resolve(null);
        const screen = screenAccess?.current?.();
        const screenFrame = screen ? captureEvidence(screen).catch(() => null) : Promise.resolve(null);
        queue.current = queue.current.catch(() => {}).then(async () => {
            const [captured, capturedScreen] = await Promise.all([frame, screenFrame]);
            if (scope.current !== scopeId) return;
            const [image, screenImage] = await Promise.all([captured, capturedScreen].map(item => item ? blobBase64(item.blob) : null));
            const payload = {
                eventId, reason, time, capturedAt: captured?.capturedAt || null,
                image, screenImage, screenCapturedAt: capturedScreen?.capturedAt || null,
                captureError: captured ? '' : 'Camera không cung cấp khung hình tại thời điểm này.',
                screenCaptureError: capturedScreen ? '' : 'Màn hình không cung cấp khung hình tại thời điểm này.',
            };
            if (scope.current !== scopeId) return;
            try {
                await monitoringApi(examId, 'cameraEvidence', payload);
            } catch (error) {
                if (!active.current || scope.current !== scopeId || !['functions/resource-exhausted', 'functions/unavailable', 'functions/deadline-exceeded'].includes(error.code)) throw error;
                await new Promise(resolve => setTimeout(resolve, 2200));
                if (!active.current || scope.current !== scopeId) throw error;
                await monitoringApi(examId, 'cameraEvidence', payload);
            }
            if (scope.current === scopeId) setEvidenceError('');
        }).catch(() => { if (active.current && scope.current === scopeId) setEvidenceError('Chưa lưu được ảnh sự kiện. Giữ kết nối mạng và báo giám thị nếu lỗi lặp lại.'); });
    }, [enabled, examId, screenAccess]);

    const start = useCallback(async () => {
        if (!enabled || session.current) return;
        if (!navigator.mediaDevices?.getUserMedia) {
            setError('Trình duyệt không hỗ trợ bật camera ở trang này.');
            return;
        }
        const current = {};
        session.current = current;
        setError('');
        setStatus('connecting');
        try {
            let camera;
            try {
                camera = await navigator.mediaDevices.getUserMedia({
                    video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 8 }, facingMode: 'user' },
                    audio: false,
                });
            } catch (error) {
                if (session.current !== current) return;
                const rejectedConstraints = ['OverconstrainedError', 'ConstraintNotSatisfiedError'].includes(error.name)
                    || /invalid constraints?/i.test(error.message);
                if (!rejectedConstraints) throw error;
                camera = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
            }
            if (session.current !== current) { camera.getTracks().forEach(track => track.stop()); return; }
            current.stream = camera;
            const track = camera.getVideoTracks()[0];
            if (!track) throw new Error('Không tìm thấy camera.');
            current.track = track;
            track.onended = () => {
                if (session.current !== current) return;
                capture('camera_stopped');
                stop();
                setStream(null);
                setStatus('idle');
                setError('Camera đã dừng. Bấm Bật camera để kết nối lại.');
            };
            const video = document.createElement('video');
            current.video = video;
            video.muted = true;
            video.playsInline = true;
            video.srcObject = camera;
            await video.play();
            if (session.current !== current) return;
            await monitoringApi(examId, 'cameraConsent');
            if (session.current !== current) return;
            setStream(camera);
            setStatus('ready');
        } catch (error) {
            if (session.current !== current) return;
            stop();
            setStream(null);
            setStatus('idle');
            setError(error.name === 'NotAllowedError' ? 'Bạn chưa cấp quyền camera. Kiểm tra quyền trình duyệt rồi thử lại.' : error.message);
        }
    }, [enabled, examId, capture, stop]);

    return { stream, status, start, capture, error, evidenceError };
}

import React, { useEffect, useRef, useState } from 'react';
import { Modal } from 'antd';
import { captureEvidence } from '../services/proctoring/captureEvidence';
import { monitoringApi, blobBase64 } from '../services/proctoring/monitoringApi';
import EvidenceFrames from './EvidenceFrames';
export default function ScreenBookmark({ examId, student, stream, screenStream, source = 'screen', onClose, onSaved }) {
    const [capture, setCapture] = useState(null), [note, setNote] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    const paired = source === 'camera';
    const pending = useRef(null), initial = useRef({ stream, screenStream, paired, time: Date.now() });
    useEffect(() => {
        let disposed = false;
        const urls = [];
        const { stream, screenStream, paired } = initial.current;
        const sources = paired ? [['Camera', stream], ['Màn hình', screenStream]] : [['Màn hình', stream]];
        Promise.allSettled(sources.map(([, media]) => captureEvidence(media))).then(results => {
            if (disposed) return;
            setCapture(results.map((result, index) => {
                const [label] = sources[index];
                if (result.status === 'rejected') return { label, error: paired ? `Không lấy được ảnh ${label.toLowerCase()} tại thời điểm đánh dấu.` : result.reason.message };
                const url = URL.createObjectURL(result.value.blob);
                urls.push(url);
                return { label, ...result.value, url };
            }));
        });
        return () => { disposed = true; urls.forEach(url => URL.revokeObjectURL(url)); };
    }, []);
    const save = async () => {
        if (!capture || busy) return;
        if (!pending.current || pending.current.note !== note) pending.current = { id: crypto.randomUUID(), note };
        const attempt = pending.current;
        setBusy(true); setError('');
        try {
            const [primary, screen] = capture;
            const [image, screenImage] = await Promise.all(capture.map(item => item.blob ? blobBase64(item.blob) : null));
            const saved = await monitoringApi(examId, 'saveEvent', { eventId: attempt.id, studentId: student.studentId, name: student.displayName, type: 'MANUAL', count: 1,
                time: initial.current.time, capturedAt: primary.capturedAt ?? null,
                note, captureError: primary.error || '', image,
                ...(paired ? { source, screenImage, screenCapturedAt: screen.capturedAt ?? null, screenCaptureError: screen.error || '' } : {}) });
            onSaved({ ...saved, saveStatus: 'saved', captureStatus: saved.imagePath || saved.screenImagePath ? 'ready' : 'failed' }); onClose();
        } catch (e) { setError(e.message || 'Chưa lưu được. Ảnh và ghi chú vẫn giữ để thử lại.'); }
        finally { setBusy(false); }
    };
    return <Modal open className="proctor-dialog em-panel-dialog" title={`${paired ? 'Chụp màn hình và camera' : 'Xem lại sau'} · ${student.displayName}`} onCancel={busy ? undefined : onClose} closable={!busy} maskClosable={!busy} keyboard={!busy} footer={null} width={paired ? 920 : 520} zIndex={5300}>
        {!capture ? <p role="status">Đang chụp khung hình tại thời điểm đánh dấu…</p> : <>
            {capture.some(item => item.url) && <EvidenceFrames frames={paired ? [capture[1], capture[0]] : capture} />}
            {!capture.some(item => item.url) && <p role="alert">Không chụp được ảnh. Bạn vẫn có thể lưu ghi chú, không có ảnh.</p>}
        </>}
        <label>Ghi chú xem lại<textarea autoFocus disabled={busy} rows={2} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} style={{ width: '100%' }} /></label>
        <p>Xem lại trong Hoạt động → Xem lại sau.</p>
        {error && <p role="alert">{error}</p>}
        <button className="em-button" disabled={busy || !capture} onClick={save}>Lưu để xem lại</button><button className="em-button" disabled={busy} onClick={onClose}>Hủy</button>
    </Modal>;
}

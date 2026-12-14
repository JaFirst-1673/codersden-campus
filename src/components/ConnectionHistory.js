import React, { useEffect, useRef, useState } from 'react';
import { monitoringApi } from '../services/proctoring/monitoringApi';
const LABELS = { receiving: 'Đã nhận hình / kết nối lại', disconnected: 'Ngắt kết nối', stalled: 'Chưa có khung hình mới', waiting: 'Đang chờ hình', completed: 'Đã nộp bài' };
export default function ConnectionHistory({ examId, students, selectedStudentId }) {
    const initialized = useRef(false);
    const [entries, setEntries] = useState([]);
    const [cursor, setCursor] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        let disposed = false, timer;
        initialized.current = false;
        setEntries([]); setCursor(null); setError('');
        const refresh = async () => {
            try {
                const page = await monitoringApi(examId, 'connections');
                if (!disposed) {
                    setEntries(prev => [...new Map([...prev, ...page.entries].map(e => [e.id, e])).values()].sort((a,b) => b.time - a.time));
                    if (!initialized.current) { setCursor(page.cursor); initialized.current = true; }
                    setError('');
                }
            } catch { if (!disposed) setError('Không tải được lịch sử kết nối. Kiểm tra triển khai examMonitoring.'); }
            if (!disposed) timer = setTimeout(refresh, 10000);
        };
        refresh();
        return () => { disposed = true; clearTimeout(timer); };
    }, [examId]);
    const more = async () => {
        setBusy(true);
        try {
            const page = await monitoringApi(examId, 'connections', { cursor });
            setEntries(prev => [...new Map([...prev, ...page.entries].map(e => [e.id, e])).values()].sort((a,b) => b.time - a.time));
            setCursor(page.cursor); setError('');
        } catch { setError('Không tải được lịch sử cũ. Hãy thử lại.'); }
        finally { setBusy(false); }
    };
    const visible = entries.filter(e => !selectedStudentId || e.studentId === selectedStudentId);
    return <section aria-label="Lịch sử kết nối" className="em-connection-history">
        <h3>Lịch sử kết nối{selectedStudentId ? ' · học sinh đang xem' : ''}</h3>
        <p className="em-evidence-status">Thời điểm giám thị ghi nhận, không phải kết luận vi phạm. Khoảng giám thị đóng trang không được tính là học sinh mất mạng.</p>
        {error && <p role="alert">{error}</p>}
        {visible.map(e => <div key={e.id} className="em-connection-entry">
            <strong>{students.find(s => s.studentId === e.studentId)?.displayName || e.studentId}</strong>
            <div>{LABELS[e.state] || e.state}{e.peerChanged && ' · Đổi phiên chia sẻ'}</div>
            <time>{new Date(e.time).toLocaleString('vi-VN')}</time>
            {e.observationRestarted && <small> Bắt đầu/tiếp tục quan sát; không suy luận khoảng trước đó.</small>}
        </div>)}
        {!visible.length && !error && <p>Chưa có lịch sử kết nối được lưu.</p>}
        {cursor && <button className="em-button" disabled={busy} onClick={more}>{busy ? 'Đang tải…' : 'Xem lịch sử cũ hơn'}</button>}
    </section>;
}

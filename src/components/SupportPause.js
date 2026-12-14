import React, { useRef, useState } from 'react';
import { monitoringApi } from '../services/proctoring/monitoringApi';
export default function SupportPause({ examId, desk }) {
    const [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
    const pending = useRef(null);
    const toggle = async () => {
        const paused = !desk.supportPaused;
        if (busy) return;
        if (!pending.current || pending.current.paused !== paused) pending.current = { paused, operationId: crypto.randomUUID() };
        setBusy(true); setNotice('');
        try { await monitoringApi(examId, 'setSupportPaused', pending.current); setNotice('Đã cập nhật. Đang đồng bộ trạng thái…'); desk.refresh(); }
        catch (e) { setNotice(e.message || 'Chưa cập nhật được. Hãy thử lại.'); }
        finally { setBusy(false); }
    };
    return <section className="em-assistance-item"><strong>{desk.supportPaused ? 'Đang tạm dừng nhận yêu cầu thường' : 'Đang nhận yêu cầu hỗ trợ'}</strong><p>Giữ nguyên yêu cầu cũ và cuộc trao đổi đang mở. Sự cố khẩn luôn được tiếp nhận.</p><button className="em-button" disabled={busy || !desk.loaded || !!desk.error} onClick={toggle}>{desk.supportPaused ? 'Mở lại nhận hỗ trợ' : 'Tạm dừng nhận yêu cầu thường'}</button>{notice && <p role="status">{notice}</p>}</section>;
}

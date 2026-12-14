import React, { useState } from 'react';
export default function RecordingNotice({ inbox }) {
    const [busy,setBusy] = useState(false), [error,setError] = useState('');
    const c = inbox.advanced;
    if (!c?.recording) return null;
    const accepted = inbox.recordingConsent?.accepted && inbox.recordingConsent?.revision === c.revision;
    const update = async value => {
        setBusy(true); setError('');
        try { await inbox.setRecordingConsent(value,c.revision); } catch (e) { setError(e.message || 'Chưa cập nhật được xác nhận.'); } finally { setBusy(false); }
    };
    return <section className="proctor-card proctor-recording">
        <strong>{accepted ? 'Đã đồng ý ghi hình theo sự kiện cho phiên chia sẻ này' : 'Thông báo ghi hình màn hình theo sự kiện'}</strong>
        <p>Giám thị đề nghị giữ bộ đệm tối đa {c.preSeconds} giây trước và 10 giây sau sự kiện. Khi có cảnh báo hoặc giáo viên đánh dấu, các đoạn liên quan có thể được lưu để xem lại. Không ghi âm. Đổi phiên chia sẻ cần xác nhận lại.</p>
        <p>{accepted ? 'Bạn có thể dừng cho phép ghi mới bên dưới. Thay đổi cần thời gian đồng bộ; các đoạn đã lưu vẫn thuộc lịch sử ca thi.' : 'Kết nối chia sẻ màn hình rồi chọn đồng ý nếu bạn chấp thuận. Chưa đồng ý sẽ không bắt đầu bộ đệm video.'}</p>
        <button type="button" disabled={busy} onClick={() => update(!accepted)}>{accepted ? 'Dừng cho phép ghi mới' : 'Tôi đồng ý ghi hình theo sự kiện'}</button>
        {error && <p role="alert">{error}</p>}
    </section>;
}

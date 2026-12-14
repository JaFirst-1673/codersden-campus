import React from 'react';
import { pendingReadActions } from '../services/proctoring/actionFollowup';
export default function ReadActionFollowups({ messages, students, onView }) {
    const pending = pendingReadActions(messages);
    return <section className="em-assistance-item"><h3>Đã đọc · chưa xác nhận thực hiện ({pending.length})</h3>
        <p>Theo dõi yêu cầu chia sẻ lại và nộp bài mới nhất. Chỉ hoàn tất khi máy chủ ghi nhận trạng thái tương ứng; thông báo văn bản khác không tự suy đoán.</p>
        {pending.map(m => <div key={m.id} className="em-assistance-item"><strong>{students.find(s => s.studentId === m.studentId)?.displayName || m.studentId}</strong><p>{m.kind === 'reshare' ? 'Chưa xác nhận được luồng toàn màn hình mới' : 'Chưa ghi nhận nộp bài'} · Đã đọc lúc {new Date(m.readAt).toLocaleTimeString('vi-VN')}</p><p>{m.text}</p><button className="em-button" onClick={() => onView(m.studentId)}>Mở màn hình để kiểm tra</button></div>)}
        {!pending.length && <p>Không có yêu cầu đã đọc đang chờ xác nhận thực hiện trong dữ liệu hiện có.</p>}
    </section>;
}

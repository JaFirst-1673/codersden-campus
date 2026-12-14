import SupportPause from './SupportPause';
import ReadActionFollowups from './ReadActionFollowups';
import RequestConversation from './RequestConversation';
import ExamFollowups from './ExamFollowups';
import React, { useRef, useState } from 'react';
import { Modal } from 'antd';
import { monitoringApi } from '../services/proctoring/monitoringApi';
export default function ExamAssistance({ examId, desk, students, onClose, onView, selectedStudentId, initialSection = 'requests' }) {
    const [section, setSection] = useState(initialSection);
    const [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
    const reminderIds = useRef({});
    const withdrawalId = useRef(null);
    const [editing, setEditing] = useState(null), [reason, setReason] = useState(''), [replacement, setReplacement] = useState('');
    const act = async (action, payload) => {
        if (busy) return;
        setBusy(true); setNotice('');
        try {
            const result = await monitoringApi(examId, action, payload);
            if (action === 'withdrawAnnouncement') setEditing(null);
            setNotice(action === 'withdrawAnnouncement' ? 'Đã thu hồi thông báo và gửi cập nhật đến người nhận.' : action === 'remindUnread' ? `Đã nhắc ${result.applied.length} học sinh chưa xác nhận.` : 'Đã cập nhật yêu cầu.');
            if (action === 'remindUnread') delete reminderIds.current[payload.groupId];
            desk.refresh();
        } catch (err) { setNotice(err.message || 'Không thực hiện được. Hãy thử lại.'); }
        finally { setBusy(false); }
    };
    const name = id => students.find(s => s.studentId === id)?.displayName || id;
    const waiting = desk.requests.filter(r => ['pending', 'working'].includes(r.status));
    return <Modal open className="proctor-dialog em-panel-dialog" title="Hỗ trợ trong giờ thi" width={760} zIndex={5200} footer={null} onCancel={onClose}>
        <nav className="proctor-sections" aria-label="Công cụ hỗ trợ">
            {[['requests', 'Yêu cầu học sinh'], ['announcements', 'Thông báo lớp'], ['followup', 'Theo dõi thao tác']].map(([key, label]) => (
                <button key={key} type="button" aria-pressed={section === key} onClick={() => setSection(key)}>
                    {label}{key === 'requests' && waiting.length > 0 && <span>{waiting.length}</span>}
                </button>
            ))}
        </nav>
        {(desk.error || notice) && <p role="status" className="proctor-feedback">{desk.error || notice}</p>}
        <div hidden={section !== 'requests'}>
        <h3>Đang cần xử lý</h3>
        {waiting.sort((a,b) => Number(b.kind === 'urgent') - Number(a.kind === 'urgent') || a.createdAt - b.createdAt).map(r => <section key={r.id} className="em-assistance-item">
            <header className="proctor-item-header"><strong>{name(r.studentId)}</strong><span className="proctor-pill" data-state={r.kind === 'urgent' ? 'urgent' : r.status}>{r.status === 'working' ? 'Đang hỗ trợ' : 'Đang chờ'}</span></header>
            <p className="proctor-message-text"><strong>{r.kind === 'urgent' ? 'Sự cố khẩn' : r.kind === 'help' ? 'Cần hỗ trợ' : `Xin rời trang ${r.minutes} phút`}</strong></p>
            <small>{new Date(r.createdAt).toLocaleString('vi-VN')}</small>
            <button className="em-button" onClick={() => onView(r.studentId)}>Xem màn hình</button>
            <RequestConversation key={r.id} examId={examId} request={r} viewer="teacher" allowAttachments onSent={desk.refresh} />
            <div>{(['help','urgent'].includes(r.kind) ? [['working','Đang hỗ trợ'],['resolved','Đã xử lý']] : [['approved',`Duyệt ${r.minutes} phút`],['rejected','Không duyệt']]).map(([status,label]) => <button className="em-button" key={status} disabled={busy || r.status === status} onClick={() => act('resolveRequest', { requestId: r.id, status })}>{label}</button>)}</div>
        </section>)}
        {!waiting.length && <p className="proctor-empty">Không có yêu cầu đang chờ.</p>}
        <details><summary>Lịch sử hỗ trợ đã đóng</summary>{desk.requests.filter(r => !['pending','working'].includes(r.status)).sort((a,b) => b.createdAt - a.createdAt).map(r => <section className="em-assistance-item" key={r.id}><strong>{name(r.studentId)}</strong><p>{r.status === 'resolved' ? 'Đã xử lý' : r.status === 'approved' ? 'Đã duyệt' : 'Không duyệt'}</p><RequestConversation examId={examId} request={r} viewer="teacher" /></section>)}</details>
        <SupportPause examId={examId} desk={desk} />
        </div>
        <div hidden={section !== 'announcements'}>
        <h3>Thông báo đã gửi cho lớp</h3>
        {!desk.announcements.length && <p className="proctor-empty">Chưa có thông báo lớp.</p>}
        {[...desk.announcements].sort((a,b) => b.createdAt - a.createdAt).map(o => {
            const messages = desk.messages.filter(m => m.operationId === o.id);
            const unread = messages.filter(m => !m.readAt);
            return <section className="em-assistance-item" key={o.id}><p style={o.revokedAt ? { textDecoration: 'line-through' } : undefined}>{o.text}</p>{o.revokedAt && <p>Đã thu hồi lúc {new Date(o.revokedAt).toLocaleString('vi-VN')}: {o.revokeReason}</p>}<small>{o.revokedAt ? 'Đã đọc trước khi thu hồi' : 'Đã đọc bản này'}: {messages.filter(m => o.revokedAt ? m.readAtWhenRevoked : m.readAt).map(m => name(m.studentId)).join(', ') || 'Chưa ai'}</small><small>{messages.length - unread.length}/{messages.length} đã xác nhận · Chưa đọc: {unread.map(m => name(m.studentId)).join(', ') || 'Không còn'}</small>
                <button className="em-button" disabled={busy || !unread.length || !!o.revokedAt} onClick={() => { const operationId = reminderIds.current[o.id] || (reminderIds.current[o.id] = crypto.randomUUID()); act('remindUnread', { groupId: o.id, operationId }); }}>Nhắc người chưa xác nhận</button>
                {!o.revokedAt && <button className="em-button" disabled={busy} onClick={() => { setEditing(o.id); setReason(''); setReplacement(''); }}>Thu hồi / thay thế</button>}
                {editing === o.id && !o.revokedAt && <div className="em-operations">
                    <label>Lý do thu hồi<textarea maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></label>
                    <label>Thông báo thay thế (có thể để trống)<textarea maxLength={2000} value={replacement} onChange={e => setReplacement(e.target.value)} /></label>
                    <p>Bản cũ được đánh dấu thu hồi và giữ nguyên lịch sử đã đọc. Người đã đọc cũng nhận thông báo thu hồi; bản thay thế cần xác nhận mới.</p>
                    <button className="em-button" disabled={busy || !reason.trim()} onClick={() => {
                        const key = JSON.stringify([o.id, reason, replacement]);
                        if (withdrawalId.current?.key !== key) withdrawalId.current = { key, id: crypto.randomUUID() };
                        act('withdrawAnnouncement', { groupId: o.id, operationId: withdrawalId.current.id, reason, replacement });
                    }}>Xác nhận thu hồi{replacement.trim() ? ' và gửi thay thế' : ''}</button>
                    <button className="em-button" disabled={busy} onClick={() => setEditing(null)}>Hủy</button>
                </div>}
            </section>;
        })}
        </div>
        <div hidden={section !== 'followup'}>
            <ReadActionFollowups messages={desk.messages} students={students} onView={onView} />
            <ExamFollowups examId={examId} desk={desk} students={students} initialTarget={selectedStudentId} />
        </div>
    </Modal>;
}

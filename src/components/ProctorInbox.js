import RecordingNotice from './RecordingNotice';
import ClassCountdown from './ClassCountdown';
import React, { useState } from 'react';
import { Button } from 'antd';
import { BellOutlined } from '../theme/outlinedIcons';
import '../styles/proctorWorkspace.css';

const titles = {
    withdrawal: 'Giám thị thu hồi thông báo',
    reshare: 'Yêu cầu chia sẻ lại màn hình',
    announce: 'Thông báo của giám thị',
    question: 'Đính chính câu hỏi',
    submit: 'Yêu cầu nộp bài',
    request: 'Cập nhật yêu cầu hỗ trợ',
    supportReply: 'Giám thị đã trả lời yêu cầu',
    assistantWarning: 'Cảnh báo từ giám thị',
};

export function pendingProctorNotices(inbox) {
    const messages = inbox.messages || [];
    const countdown = messages.filter(item => item.kind === 'countdown' && !item.revokedAt && Number.isFinite(item.endsAt))
        .sort((a, b) => b.sentAt - a.sentAt || b.id.localeCompare(a.id))[0];
    return [
        ...(inbox.presence || []).filter(item => !item.confirmedAt).map(item => ({ ...item, category: 'presence' })),
        ...messages.filter(item => !item.readAt && (item.kind !== 'countdown' || item.id === countdown?.id))
            .map(item => ({ ...item, category: 'message' })),
    ];
}

export default function ProctorInbox({ inbox, onSubmit, onReshare, compact = false, onOpenInbox, onOpenSupport, showHistory = false }) {
    const [confirming, setConfirming] = useState(null);
    const [sharing, setSharing] = useState(false);
    const [shareNotice, setShareNotice] = useState('');
    const notices = pendingProctorNotices(inbox);
    const displayed = compact ? notices.slice(0, 1) : notices;
    const readMessages = showHistory ? (inbox.messages || []).filter(item => item.readAt).slice(0, 10) : [];
    const reshare = async () => {
        if (sharing || !onReshare) return;
        setSharing(true);
        setShareNotice('');
        try {
            const ok = await onReshare();
            setShareNotice(ok ? 'Đã bật chia sẻ màn hình. Hình ảnh được gửi khi giám thị kết nối.' : 'Chưa chia sẻ lại thành công. Kiểm tra kết nối rồi thử lại.');
        } catch {
            setShareNotice('Chưa chia sẻ lại được. Hãy thử lại.');
        } finally {
            setSharing(false);
        }
    };
    const acknowledge = async (key, action) => {
        setConfirming(key);
        try { await action(); } finally { setConfirming(null); }
    };

    return <div className={compact ? 'proctor-inbox proctor-inbox--inline' : 'proctor-inbox'}>
        {compact && <div className="proctor-visually-hidden" role="status" aria-atomic="true">
            {notices.length > 0 ? `Bạn có ${notices.length} thông báo từ giám thị cần đọc.` : ''}
        </div>}
        {!compact && <><RecordingNotice inbox={inbox} /><ClassCountdown inbox={inbox} /></>}
        {shareNotice && <p role="status" className="proctor-feedback">{shareNotice}</p>}
        {displayed.map(item => {
            const key = `${item.category}-${item.id}`;
            const presence = item.category === 'presence';
            if (item.kind === 'countdown' && !compact) return null;
            const title = presence ? 'Giám thị yêu cầu xác nhận đang có mặt'
                : item.revokedAt ? 'Thông báo đã thu hồi — không còn áp dụng'
                    : item.kind === 'countdown' ? 'Mốc nhắc của giám thị' : titles[item.kind] || 'Nhắc nhở từ giám thị';
            return <section className="proctor-notice" key={key} aria-label={title}>
                <span className="proctor-notice-icon" aria-hidden="true"><BellOutlined /></span>
                <div className="proctor-notice-copy">
                    <strong>{title}</strong>
                    {presence ? !compact && <p>Yêu cầu lúc {new Date(item.requestedAt).toLocaleTimeString('vi-VN')}.</p>
                        : <p className={item.revokedAt ? 'proctor-revoked' : undefined}>{item.text}</p>}
                    {!compact && item.revokedAt && item.revokeReason && <small>Lý do thu hồi: {item.revokeReason}</small>}
                    {!compact && !item.revokedAt && item.remindedAt && <small>Nhắc lại lúc {new Date(item.remindedAt).toLocaleTimeString('vi-VN')} · lần {item.reminderCount}</small>}
                    {!compact && !item.revokedAt && item.kind === 'reshare' && <small>{onReshare ? 'Chọn Toàn bộ màn hình khi được hỏi.' : 'Mở tab chia sẻ màn hình để chọn lại nguồn.'}</small>}
                    {!compact && !item.revokedAt && item.kind === 'submit' && !onSubmit && <small>Quay lại tab làm bài để kiểm tra và nộp bài.</small>}
                </div>
                <div className="proctor-notice-actions">
                    {!compact && !item.revokedAt && item.kind === 'reshare' && onReshare && <Button onClick={reshare} disabled={sharing}>{sharing ? 'Đang kết nối…' : 'Chia sẻ lại màn hình'}</Button>}
                    {!compact && !item.revokedAt && item.kind === 'submit' && onSubmit && <Button onClick={onSubmit}>Nộp bài ngay</Button>}
                    {!compact && !item.revokedAt && ['request', 'supportReply'].includes(item.kind) && onOpenSupport &&
                        <Button onClick={() => onOpenSupport(item.requestId)}>Mở cuộc trò chuyện</Button>}
                    {compact && (item.kind === 'supportReply' && onOpenSupport
                        ? <Button onClick={() => onOpenSupport(item.requestId)}>Mở cuộc trò chuyện</Button>
                        : <Button onClick={onOpenInbox}>{notices.length > 1 ? `Xem tất cả (${notices.length})` : 'Mở thông báo'}</Button>)}
                    {(!compact || (!item.revokedAt && !['countdown', 'reshare', 'submit'].includes(item.kind))) && (
                        <Button type="primary" disabled={false} loading={confirming === key}
                            onClick={() => acknowledge(key, () => presence ? inbox.confirmPresence(item.id) : inbox.acknowledge(item.id))}>
                            {presence ? 'Em đang ở máy' : 'Tôi đã đọc'}
                        </Button>
                    )}
                </div>
            </section>;
        })}
        {inbox.error && (!compact || notices.length > 0) && <p role="status" className="proctor-feedback">{inbox.error}</p>}
        {showHistory && !notices.length && !inbox.error && !inbox.advanced?.recording && <p className="proctor-empty">Không có thông báo chưa đọc.</p>}
        {readMessages.length > 0 && <details className="proctor-card proctor-read-history">
            <summary>Thông báo đã đọc ({readMessages.length})</summary>
            {readMessages.map(item => <article key={item.id}>
                <strong>{item.revokedAt ? 'Đã thu hồi' : titles[item.kind] || (item.kind === 'countdown' ? 'Mốc nhắc của giám thị' : 'Nhắc nhở từ giám thị')}</strong>
                <p className={`proctor-message-text${item.revokedAt ? ' proctor-revoked' : ''}`}>{item.text}</p>
                {item.revokedAt && item.revokeReason && <small>Lý do thu hồi: {item.revokeReason}</small>}
            </article>)}
        </details>}
    </div>;
}

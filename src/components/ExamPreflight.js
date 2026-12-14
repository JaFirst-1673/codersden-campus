import React from 'react';
import { Alert, Button } from 'antd';
export function preflightPassed(screen, inbox) {
    return screen.status === 'live' && !!screen.peerId && inbox.health?.peerId === screen.peerId && inbox.health?.state === 'receiving' && Date.now() - inbox.health.updatedAt < 30000;
}
export default function ExamPreflight({ screen, inbox, busy, onCheck }) {
    const supported = !!navigator.mediaDevices?.getDisplayMedia;
    const passed = preflightPassed(screen, inbox);
    return <div style={{ margin: '16px 0', padding: 16, border: '1px solid #dce3ef', borderRadius: 10, textAlign: 'left' }}>
        <strong>Kiểm tra trước giờ thi</strong>
        <ul style={{ paddingLeft: 20, lineHeight: 1.9 }}>
            <li>{supported ? '✓' : '✕'} Trình duyệt hỗ trợ chia sẻ màn hình</li>
            <li>{['waiting', 'live'].includes(screen.status) ? '✓' : '○'} Đã chọn toàn bộ màn hình</li>
            <li>{passed ? '✓' : '○'} Giám thị nhận được khung hình mới (xác nhận trong 30 giây)</li>
        </ul>
        <p>Bạn có thể làm bài trong lúc chờ giám thị kết nối.</p>
        {!['waiting', 'live'].includes(screen.status) && <Button loading={busy || screen.status === 'connecting'} onClick={onCheck}>Kiểm tra chia sẻ màn hình</Button>}
        {passed && <Alert type="success" showIcon message="Giám thị đang nhận hình ảnh" />}
        {(screen.error || inbox.error) && <Alert type="warning" message={screen.error || inbox.error} style={{ marginTop: 10 }} />}
    </div>;
}

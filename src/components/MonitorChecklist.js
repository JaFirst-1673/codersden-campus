import React from 'react';
import { Modal } from 'antd';
import { monitorSummary } from '../services/proctoring/monitorSummary';
export default function MonitorChecklist({ mode, students, streams, health, desk, events, loading, archiveError, pendingClips = 0, onBack, onClose, onView, onSupport, onEvidence }) {
    const summary = monitorSummary({ students, streams, health, desk, events });
    const name = id => students.find(s => s.studentId === id)?.displayName || id;
    const groups = [
        ['Lịch kiểm tra lại còn chờ', summary.reminders, s => `${name(s.studentId)} · ${new Date(s.dueAt).toLocaleTimeString('vi-VN')}`, onView],
        ['Đã đọc, chờ xác nhận thực hiện', summary.readActions, s => `${name(s.studentId)} · ${s.kind === 'reshare' ? 'Chia sẻ lại' : 'Nộp bài'}`, onSupport],
        ['Bài chưa nộp', summary.unfinished, s => name(s.studentId), onView],
        ['Chưa có màn hình / hình bị gián đoạn', summary.missingScreen, s => name(s.studentId), onView],
        ['Kiểm tra lưu bài chưa thành công', summary.saveIssues, s => `${name(s.studentId)} · ${s.status === 'failed' ? 'Lưu thất bại' : 'Đang chờ xác minh'}`, onSupport],
        ['Yêu cầu hỗ trợ / xin phép đang mở', summary.requests, s => `${name(s.studentId)} · ${s.text}`, onSupport],
        ['Việc còn ghim', summary.pins, s => `${name(s.studentId)} · ${s.text}`, onSupport],
        ['Ảnh / sự kiện chưa lưu xong', summary.evidence, s => `${name(s.studentId)} · ${s.saveStatus === 'failed' ? 'Lưu thất bại' : 'Đang chụp/lưu'}`, onEvidence],
        ['Xác nhận có mặt chưa phản hồi', summary.presence, s => `${name(s.studentId)} · ${new Date(s.requestedAt).toLocaleTimeString('vi-VN')}`, onSupport],
    ];
    const incomplete = loading || !desk.loaded || desk.error || archiveError || !desk.fetchedAt || Date.now() - desk.fetchedAt > 30000;
    return <Modal open className="proctor-dialog em-panel-dialog" title={mode === 'close' ? 'Kiểm tra trước khi đóng giám sát' : 'Báo cáo nhanh giữa ca'} footer={null} onCancel={onBack} width={720} zIndex={5400}>
        <p>Dữ liệu của các học sinh đã xuất hiện trong phòng. {desk.fetchedAt ? `Cập nhật hỗ trợ lúc ${new Date(desk.fetchedAt).toLocaleTimeString('vi-VN')}.` : ''}</p>
        {incomplete && <p role="alert">Dữ liệu chưa đầy đủ hoặc chưa cập nhật: {desk.error || archiveError || 'đang tải / mất đồng bộ'}. Chưa thể xác nhận mọi việc đã hoàn tất.</p>}
        <p>{desk.supportPaused ? 'Tiếp nhận yêu cầu thường đang tạm dừng và sẽ giữ trạng thái này khi đóng giám sát.' : ''}</p>
        <p>{pendingClips > 0 ? `Còn ${pendingClips} cửa sổ video chưa lưu đủ. Đóng lúc này sẽ mất phần bộ đệm chưa lưu.` : ''}</p>
        <div className="em-checklist">{groups.map(([title, items, label, action]) => <details key={title} open={items.length > 0}>
            <summary>{title} <strong>{items.length}</strong></summary>
            {items.map((s, i) => <button className="em-checklist-row" key={s.id || s.studentId || i} onClick={() => action(s.studentId)}>{label(s)} <span>Xem →</span></button>)}
        </details>)}</div>
        {mode === 'close' && <p>Lịch nhắc chỉ hiển thị khi phòng giám sát đang mở; mở lại sẽ thấy lịch quá hạn. Đóng giám sát sẽ dừng nhận màn hình và tự chụp sự kiện trên máy này, không tự nộp bài của học sinh. Ảnh chưa lưu xong có thể bị mất khi rời trang.</p>}
        <div className="em-checklist-actions"><button className="em-button" onClick={onBack}>{mode === 'close' ? 'Tiếp tục giám sát' : 'Đóng báo cáo'}</button>{mode === 'close' && <button className="em-button" onClick={onClose}>Xác nhận đóng giám sát</button>}</div>
    </Modal>;
}

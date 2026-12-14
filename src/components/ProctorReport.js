import React, { useState } from 'react';
import { Alert, Button, Modal, Table } from 'antd';
import { loadAllEvents, monitoringApi } from '../services/proctoring/monitoringApi';
import { durationLabel, examProgress } from '../services/proctoring/progress';
export default function ProctorReport({ exam, students, health, onClose }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const load = async () => {
        setBusy(true); setError('');
        try {
            const [report, events] = await Promise.all([monitoringApi(exam.key, 'report'), loadAllEvents(exam.key)]);
            setData({ ...report, events, students: students.map(s => ({ ...s, answers: undefined, progress: examProgress(exam, s) })) });
        } catch (e) { setError(e.message || 'Không tải được báo cáo.'); }
        finally { setBusy(false); }
    };
    const download = () => {
        const blob = new Blob([JSON.stringify({ examId: exam.key, examTitle: exam.title, ...data,
            note: 'Thời gian chỉ tính trong các khoảng giám thị gửi trạng thái; khoảng đóng/mất mạng giám thị không được coi là lỗi học sinh. Ảnh lưu riêng, truy cập trong Hoạt động.' }, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = `tong-ket-${exam.key}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    const rows = (data?.students || students).map(s => {
        const h = data?.health.find(x => x.studentId === s.studentId) || health?.[s.studentId];
        const events = data?.events.filter(e => e.studentId === s.studentId) || [];
        return { ...s, observed: durationLabel(Math.floor(Object.values(h?.totals || {}).reduce((a,b) => a + b, 0) / 1000)),
            lost: durationLabel(Math.floor(((h?.totals?.disconnected || 0) + (h?.totals?.stalled || 0)) / 1000)),
            eventCount: events.length, images: events.filter(e => e.imagePath).length,
            pending: events.filter(e => e.review === 'unreviewed').length,
            messages: data?.messages.filter(m => m.studentId === s.studentId).length || 0,
            reads: data?.messages.filter(m => m.studentId === s.studentId && m.readAt).length || 0 };
    });
    return <Modal open className="proctor-dialog em-panel-dialog" title="Tổng kết giám sát bài thi" width="95vw" zIndex={5200} onCancel={onClose} footer={null}>
        <p>Báo cáo tổng hợp sự kiện, ghi chú, ảnh đã lưu, nhắc nhở và thời gian quan sát theo học sinh. Khoảng giám thị không hoạt động không được tính là thời gian mất chia sẻ của học sinh.</p>
        <Button loading={busy} onClick={load}>Tải / cập nhật tổng kết</Button> <Button disabled={!data} onClick={download}>Tải báo cáo JSON đầy đủ</Button>
        {error && <Alert type="error" message={error} />}
        {data && <><p>Cập nhật: {new Date(data.generatedAt).toLocaleString('vi-VN')}</p><Table rowKey="studentId" dataSource={rows} pagination={false} scroll={{ x: 950 }} columns={[
            { title: 'Học sinh', dataIndex: 'displayName' }, { title: 'Bài làm', render: (_, s) => s.status === 'completed' ? 'Đã nộp' : `${s.progress?.answered || 0}/${s.progress?.total || 0} câu` },
            { title: 'Đã quan sát', dataIndex: 'observed' }, { title: 'Mất/chậm hình đã quan sát', dataIndex: 'lost' },
            { title: 'Sự kiện / ảnh', render: (_, s) => `${s.eventCount} / ${s.images}` }, { title: 'Chưa xem', dataIndex: 'pending' },
            { title: 'Nhắc nhở / đã đọc', render: (_, s) => `${s.messages} / ${s.reads}` },
        ]} /></>}
    </Modal>;
}

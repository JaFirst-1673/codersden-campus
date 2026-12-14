import React, { useState } from 'react';
import { App, Button, Descriptions, Form, Input, Modal, Select, Typography } from 'antd';
import { coordinatorWorkspace } from '../services/firebase/coordinatorWorkspace';
import { isCoordinatorOnly } from '../utils/roles';
import '../styles/coordinatorWorkspace.css';

export default function DelegateAttendanceDialog({ lesson, users, onClose }) {
    const { message, modal } = App.useApp();
    const [assistantId, setAssistantId] = useState(lesson.attendanceDelegateId || undefined);
    const initial = { content: '', materials: '', reminders: '', ...lesson.attendanceHandoverPlan };
    const [plan, setPlan] = useState(initial);
    const report = lesson.attendanceHandoverReport;
    const [busy, setBusy] = useState(false);
    const options = users.filter(user => isCoordinatorOnly(user) && user.status !== 'inactive')
        .map(user => ({ value: user.key, label: user.displayName || user.name || user.email || user.key }))
        .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
    async function save(revoke = false) {
        setBusy(true);
        try {
            await coordinatorWorkspace('assignAttendance', {
                lessonId: lesson.key, expectedAssistantId: lesson.attendanceDelegateId || null,
                assistantId: revoke ? null : assistantId, ...(revoke ? {} : { plan }),
            });
            message.success(revoke ? 'Đã thu hồi phân công dạy thay.'
                : assistantId !== lesson.attendanceDelegateId ? 'Đã phân công buổi dạy thay.' : 'Đã lưu phiếu bàn giao.');
            onClose();
        } catch (error) {
            if (revoke) throw error;
            message.error(error.message);
        }
        finally { setBusy(false); }
    }
    function confirmRevoke() {
        const confirmation = modal.confirm({
            title: 'Thu hồi phân công dạy thay?',
            content: 'Teacher Assistant sẽ mất quyền mở buổi này. Điểm danh và bàn giao đã lưu vẫn được giữ.',
            okText: 'Thu hồi', okButtonProps: { danger: true }, cancelText: 'Hủy',
            async onOk() {
                try { await save(true); }
                catch (error) {
                    message.error(error.message);
                    confirmation.destroy();
                    if (error.code === 'functions/aborted') onClose();
                }
            },
        });
    }
    return <Modal open title="Phân công dạy thay" onCancel={onClose} onOk={() => save()} okText="Lưu phân công" cancelText="Hủy"
        footer={(_, { CancelBtn, OkBtn }) => <>
            {lesson.attendanceDelegateId && <Button danger disabled={busy} onClick={confirmRevoke}>Thu hồi phân công</Button>}
            <CancelBtn /><OkBtn />
        </>}
        confirmLoading={busy} closable={!busy} maskClosable={!busy}
        okButtonProps={{ disabled: busy || !assistantId || (assistantId === lesson.attendanceDelegateId && JSON.stringify(plan) === JSON.stringify(initial)) }}>
        <Typography.Paragraph>{lesson.title || `Buổi ${lesson.buoi}`} · {lesson.date && String(lesson.date).slice(0, 10)}</Typography.Paragraph>
        <Select aria-label="Teacher Assistant dạy thay" showSearch optionFilterProp="label" style={{ width: '100%' }}
            placeholder="Chọn Teacher Assistant" value={assistantId} onChange={setAssistantId} options={options} disabled={busy} />
        <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
            Quyền điểm danh áp dụng cho buổi này trong ngày học theo giờ Việt Nam.
        </Typography.Paragraph>
        <Form layout="vertical" className="cd-handover-form">
            {[
                ['content', 'Nội dung cần dạy', 3000],
                ['materials', 'Tài liệu và liên kết', 2000],
                ['reminders', 'Lưu ý trước buổi học', 2000],
            ].map(([key, label, maxLength]) => <Form.Item key={key} label={label} htmlFor={`handover-${key}`}>
                <Input.TextArea id={`handover-${key}`} maxLength={maxLength} autoSize={{ minRows: 2, maxRows: 5 }}
                    value={plan[key]} disabled={busy} onChange={event => setPlan({ ...plan, [key]: event.target.value })} />
            </Form.Item>)}
        </Form>
        {report && <Descriptions title="Bàn giao sau buổi dạy" column={1} items={[
            { key: 'author', label: 'Người gửi', children: report.authorName || 'Teacher Assistant' },
            { key: 'covered', label: 'Nội dung đã dạy', children: <span className="cd-coordinator-text">{report.covered}</span> },
            { key: 'next', label: 'Việc cần xử lý tiếp', children: <span className="cd-coordinator-text">{report.nextSteps || '—'}</span> },
        ]} />}
    </Modal>;
}

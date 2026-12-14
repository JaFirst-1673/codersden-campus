import React from 'react';
import { Checkbox, DatePicker, Form, Space } from 'antd';
import { hasWorkSchedule, workScheduleStatus } from '../../utils/learnerWorkStatus';

const labels = { unscheduled: 'Đang ẩn', upcoming: 'Chưa mở', open: 'Đang mở', closed: 'Đã đóng' };

export function hasSavedDisabledSchedule(work) {
    return work?.scheduleDisabled === true && hasWorkSchedule({ ...work, scheduleDisabled: false });
}

export function WorkScheduleFields({ exam = false, lockOpen = false, openName = 'opensAt', requireDates = false, showHiddenToggle = false }) {
    return <div className="work-author-schedule">
        <Space wrap align="start" size={12}>
            <Form.Item name={openName} label={exam ? 'Ngày mở đề' : 'Ngày giao'}
                rules={requireDates ? [{ required: true, message: 'Chọn ngày mở đề.' }] : []}>
                <DatePicker showTime format="DD/MM/YYYY HH:mm" disabled={lockOpen} />
            </Form.Item>
            <Form.Item name="closesAt" label="Ngày đóng" dependencies={[openName]}
                rules={[{ required: requireDates, message: 'Chọn ngày đóng.' }, ({ getFieldValue }) => ({
                    validator(_, close) {
                        const open = getFieldValue(openName);
                        return !open || !close || close.isAfter(open)
                            ? Promise.resolve() : Promise.reject(new Error('Ngày đóng phải sau ngày mở.'));
                    },
                })]}>
                <DatePicker showTime format="DD/MM/YYYY HH:mm" />
            </Form.Item>
        </Space>
        {showHiddenToggle && <Form.Item name="scheduleDisabled" valuePropName="checked" preserve={false}>
            <Checkbox>Ẩn đề với học sinh</Checkbox>
        </Form.Item>}
        <p className="work-author-schedule-hint">Học sinh chỉ có thể làm bài khi có đủ hai ngày và đề đang mở.</p>
    </div>;
}

export function scheduleValues(open, close) {
    return { opensAt: open?.toDate() ?? null, closesAt: close?.toDate() ?? null };
}

export function WorkStatus({ work, now }) {
    const status = workScheduleStatus(work, now);
    return <span className="work-catalog-status" data-status={status}>{labels[status]}</span>;
}

export function WorkProgress({ progress, onClick }) {
    if (!progress) return <span>—</span>;
    const { done, total } = progress;
    const percent = total ? Math.floor(done * 100 / total) : 0;
    return <button type="button" className="work-catalog-progress" onClick={onClick}
        data-progress={percent === 100 ? 'complete' : percent > 0 ? 'partial' : 'empty'}
        aria-label={`Xem bảng điểm · ${done}/${total} học sinh đã nộp · ${percent}%`}>
        <span className="work-catalog-progress-label"><span><strong>{done}/{total}</strong> đã nộp</span><strong>{percent}%</strong></span>
        <span className="work-catalog-progress-track" aria-hidden="true">
            <span style={{ width: `${percent}%` }} />
        </span>
    </button>;
}

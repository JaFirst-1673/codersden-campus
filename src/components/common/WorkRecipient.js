import React from 'react';
import { Form, Select } from 'antd';
import { directStudentIds } from '../../utils/workAudience';
import { getRoles } from '../../utils/roles';

export const workRecipientMode = work => work?.recipientIds?.length ? 'group' : work?.recipientId ? 'student' : work?.classId ? 'class' : undefined;

export function workRecipientName(work, classes, users) {
    const ids = directStudentIds(work);
    if (ids.length > 1) return `${ids.length} học sinh`;
    if (ids.length) {
        const student = users.find(user => (user.key || user.uid) === ids[0]);
        return student?.displayName || student?.name || student?.email || 'Học sinh được giao riêng';
    }
    return classes.find(classroom => classroom.key === work.classId)?.className || '—';
}

export default function WorkRecipient({ classes, users, disabled, onChange }) {
    const form = Form.useFormInstance();
    const popupContainer = trigger => trigger.closest('.et-light-pages') || trigger.parentElement;
    const target = Form.useWatch('recipientMode', form);
    const group = target === 'group';
    const personal = group || target === 'student';
    const options = personal
        ? users.filter(user => getRoles(user).includes('student') && (user.key || user.uid))
            .map(user => ({
                value: user.key || user.uid,
                label: [user.displayName || user.name, user.email].filter(Boolean).join(' · ') || user.key || user.uid,
            })).sort((a, b) => a.label.localeCompare(b.label, 'vi'))
        : classes.map(classroom => ({ value: classroom.key, label: classroom.className }));
    return <>
        <Form.Item name="recipientMode" label="Giao cho" rules={[{ required: true, message: 'Chọn đối tượng nhận đề.' }]}>
            <Select placeholder="Chọn đối tượng nhận đề" disabled={disabled} getPopupContainer={popupContainer} options={[
                { value: 'class', label: 'Cả lớp' },
                { value: 'student', label: 'Một học sinh' },
                { value: 'group', label: 'Nhiều học sinh' },
            ]} onChange={() => {
                form.setFieldsValue({ classId: undefined, recipientId: undefined, recipientIds: undefined, hocPhan: undefined });
                onChange?.();
            }} />
        </Form.Item>
        {target && <Form.Item key={target} name={group ? 'recipientIds' : personal ? 'recipientId' : 'classId'}
            label={personal ? 'Học sinh' : 'Lớp học'} preserve={false}
            rules={group ? [{ type: 'array', required: true, min: 2, max: 8, message: 'Chọn từ 2 đến 8 học sinh.' }]
                : [{ required: true, message: personal ? 'Chọn học sinh.' : 'Chọn lớp.' }]}>
            <Select placeholder={personal ? 'Tìm và chọn học sinh' : 'Chọn lớp'} disabled={disabled}
                mode={group ? 'multiple' : undefined} maxCount={group ? 8 : undefined}
                showSearch optionFilterProp="label" options={options} onChange={onChange} getPopupContainer={popupContainer} />
        </Form.Item>}
    </>;
}

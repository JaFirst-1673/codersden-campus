import React, { useState } from 'react';
import { App, Modal, Select } from 'antd';
import { coordinatorWorkspace } from '../services/firebase/coordinatorWorkspace';
import { isCoordinatorOnly } from '../utils/roles';

export function examProctorOptions(users, classId) {
    return users.filter(user => isCoordinatorOnly(user) && user.status !== 'inactive' && user.coordinatorClassIds?.includes(classId))
        .map(user => ({ value: user.key, label: user.displayName || user.name || user.email || user.key }))
        .sort((first, second) => first.label.localeCompare(second.label, 'vi'));
}

export default function ExamProctorsDialog({ exam, users, onClose }) {
    const { message } = App.useApp();
    const options = examProctorOptions(users, exam.classId);
    const [ids, setIds] = useState(() => (exam.proctorIds || []).filter(id => options.some(option => option.value === id)));
    const [busy, setBusy] = useState(false);
    async function save() {
        setBusy(true);
        try {
            await coordinatorWorkspace('setProctors', { examId: exam.key, proctorIds: ids });
            message.success('Đã cập nhật giám thị cho ca thi');
            onClose();
        } catch (error) { message.error(error.message); }
        finally { setBusy(false); }
    }
    return <Modal open title="Giám thị" onCancel={onClose} onOk={save} okText="Lưu phân công"
        cancelText="Hủy" confirmLoading={busy} closable={!busy} maskClosable={!busy} keyboard={!busy}>
        <p>{exam.title}</p>
        <Select mode="multiple" aria-label="Teacher Assistant giám sát ca thi" showSearch optionFilterProp="label"
            maxCount={50} style={{ width: '100%' }} placeholder="Chọn Teacher Assistant được phân công lớp này"
            notFoundContent="Lớp chưa có Teacher Assistant được phân công" options={options} value={ids} onChange={setIds} disabled={busy} />
    </Modal>;
}

import React, { useState } from 'react';
import { Alert, Button, Checkbox, Input, Space } from 'antd';
import { SafetyCertificateOutlined } from '../../theme/outlinedIcons';
import { RequestWorkspace } from '../common/CaseWorkspace';
import CaseJournalEntry from '../common/CaseJournalEntry';
import { PersonLabel } from '../common/PersonAvatar';

const labels = { pending: 'Chờ duyệt', approved: 'Đã cấp', rejected: 'Đã từ chối' };

export function CertificateRequestDetail({ row, photoURL, close, busy, onDecision }) {
    const [confirmed, setConfirmed] = useState(false);
    const [note, setNote] = useState('');
    return <RequestWorkspace title="Yêu cầu cấp chứng chỉ" icon={SafetyCertificateOutlined} onBack={close}
        fields={[[ 'Học viên', <PersonLabel name={row.name} photoURL={photoURL} /> ], ['Lớp học', row.className || '—'], ['Người gửi', row.requestedBy || '—'],
            ['Loại chứng chỉ', row.type === 'course' ? 'Hoàn thành khóa học' : `PCAP · Học phần ${row.module}`], ['Trạng thái', labels[row.status]]]}
        journal={<>
            <CaseJournalEntry plain log={{ createdBy: row.requestedBy, note: row.note || 'Yêu cầu cấp chứng chỉ', createdAt: row.date }} />
            {row.decision && <CaseJournalEntry plain log={{ createdBy: 'Kết quả duyệt', note: row.decision }} />}
            {row.certCode && <Alert type="success" showIcon message={`Đã cấp chứng chỉ ${row.certCode}`} />}
        </>}
        composer={onDecision && row.status === 'pending' && <Space direction="vertical" className="cd-coordinator-stack">
            <label>Lý do từ chối<Input.TextArea maxLength={2000} rows={3} value={note} disabled={busy}
                onChange={event => setNote(event.target.value)} /></label>
            <Checkbox checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}>Tôi đã kiểm tra và xác nhận học viên hoàn thành tốt nội dung học tập được đề nghị.</Checkbox>
            <Space wrap>
                <Button disabled={busy || !note.trim()} onClick={() => onDecision('rejected', note)}>Từ chối</Button>
                <Button type="primary" disabled={!confirmed} loading={busy} onClick={() => onDecision('approved')}>Duyệt và cấp</Button>
            </Space>
        </Space>} />;
}

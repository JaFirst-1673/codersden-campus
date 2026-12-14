import React, { useEffect, useState } from 'react';
import { Button, Input, Select } from 'antd';
export const REVIEW_OPTIONS = [
    { value: 'unreviewed', label: 'Chưa xem' }, { value: 'reviewed', label: 'Đã xem' },
    { value: 'allowed', label: 'Thao tác được cho phép' }, { value: 'check', label: 'Cần kiểm tra' },
];
export default function ProctorEventReview({ event, onSave }) {
    const [review, setReview] = useState(event.review || 'unreviewed');
    const [note, setNote] = useState(event.note || '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => { setReview(event.review || 'unreviewed'); setNote(event.note || ''); }, [event.review, event.note]);
    const save = async () => {
        setBusy(true); setError('');
        try { await onSave(event, review, note); } catch (e) { setError(e.message || 'Không lưu được ghi chú.'); }
        finally { setBusy(false); }
    };
    return <div className="em-review">
        <Select aria-label="Đánh dấu sự kiện" value={review} onChange={setReview} options={REVIEW_OPTIONS} />
        <Input.TextArea aria-label="Ghi chú sự kiện" rows={2} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} placeholder="Lý do / ghi chú của giáo viên" />
        <Button size="small" onClick={save} loading={busy} disabled={event.saveStatus !== 'saved'}>Lưu đánh giá</Button>
        {error && <small role="alert">{error}</small>}
    </div>;
}

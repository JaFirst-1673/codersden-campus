import React, { useEffect, useState } from 'react';
import { Alert, Button, DatePicker, Input, Modal } from 'antd';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { returnAssignmentSubmission } from '../services/firebase/assignmentAccess';
import { submissionFileHref } from '../services/firebase/submissionFiles';
import { workTime } from '../utils/learnerWorkStatus';

const dateLabel = value => {
    const time = workTime(value);
    return Number.isFinite(time) ? new Date(time).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—';
};

export function AssignmentAttempts({ submissionId, attempt, compact = false }) {
    const [open, setOpen] = useState(false);
    const [result, setResult] = useState(null);
    useEffect(() => {
        if (!open || !submissionId) return;
        let active = true;
        getDocs(collection(db, 'submissions', submissionId, 'attempts')).then(snapshot => {
            if (active) setResult({ submissionId, attempt, rows: snapshot.docs.map(doc => ({ ...doc.data(), number: Number(doc.id) })) });
        }, () => { if (active) setResult({ submissionId, attempt, error: true }); });
        return () => { active = false; };
    }, [open, submissionId, attempt]);
    if (!submissionId || !(attempt > 1)) return null;
    const current = result?.submissionId === submissionId && result.attempt === attempt ? result : null;
    return <>
        <Button size="small" type={compact ? 'text' : 'default'} onClick={() => setOpen(true)}>
            {compact ? 'Lịch sử nộp bài' : `Lịch sử nộp bài · Lần ${attempt}`}
        </Button>
        <Modal open={open} title="Lịch sử nộp bài" onCancel={() => setOpen(false)} footer={null}>
            {!current ? <p role="status">Đang tải lịch sử…</p> : current.error ? <Alert type="error" message="Chưa tải được lịch sử nộp bài." />
                : [...current.rows].sort((a, b) => b.number - a.number).map(row => {
                    const file = row.answers?.fileUploadAnswer;
                    return <section key={row.number} style={{ marginBlock: 14 }}>
                        <strong>Lần {row.number} · {dateLabel(row.submittedAt)}</strong>
                        {row.grade != null && <p>Điểm {row.grade}</p>}
                        <p style={{ whiteSpace: 'pre-wrap' }}>{row.returnFeedback}</p>
                        {file?.url && <a href={submissionFileHref(file.url)} target="_blank" rel="noreferrer">{file.fileName || 'Tải tệp'}</a>}
                        {!!row.answers && <details><summary>Xem câu trả lời đã lưu</summary>
                            {['mcAnswers','essayAnswers','codeAnswers','codeFiles'].map((key, part) => Array.isArray(row.answers[key]) &&
                                row.answers[key].length > 0 && <div key={key}><strong>{['Trắc nghiệm','Tự luận','Lập trình','Tệp mã nguồn'][part]}</strong>
                                    <ol>{row.answers[key].map((answer, index) => <li key={index} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                                        {typeof answer === 'string' ? answer : answer != null ? JSON.stringify(answer) : '—'}</li>)}</ol></div>)}
                        </details>}
                    </section>;
                })}
        </Modal>
    </>;
}

export function ReturnAssignmentDialog({ submission, onClosed, onReturned }) {
    const [note, setNote] = useState('');
    const [deadline, setDeadline] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const save = async () => {
        setBusy(true);
        setError('');
        try {
            const stamp = workTime(submission.submittedAt);
            await returnAssignmentSubmission({ submissionId: submission.key, submittedAt: Number.isFinite(stamp) ? stamp : null,
                note: note.trim(), deadline: deadline.valueOf() });
            onReturned();
        } catch (failure) { setError(failure.message || 'Chưa trả được bài.'); }
        finally { setBusy(false); }
    };
    return <Modal open title="Trả bài để nộp lại" okText="Trả bài" cancelText="Hủy" onCancel={onClosed} onOk={save}
        confirmLoading={busy} closable={!busy} keyboard={!busy} maskClosable={!busy}
        cancelButtonProps={{ disabled: busy }} okButtonProps={{ disabled: !note.trim() || !(deadline?.valueOf() > Date.now()) }}>
        <p>Bản nộp và điểm hiện tại sẽ được lưu vào lịch sử. Học viên được gửi lại một lần trước hạn mới.</p>
        {error && <Alert type="error" showIcon message={error} />}
        <label>Nhận xét<Input.TextArea value={note} onChange={event => setNote(event.target.value)} rows={4} maxLength={2000} /></label>
        <label style={{ display: 'block', marginTop: 12 }}>Hạn nộp lại <DatePicker aria-label="Hạn nộp lại" showTime
            value={deadline} onChange={setDeadline} format="DD/MM/YYYY HH:mm" /></label>
    </Modal>;
}

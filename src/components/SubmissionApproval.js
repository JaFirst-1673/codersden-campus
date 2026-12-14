import React, { useState } from 'react';
import { monitoringApi } from '../services/proctoring/monitoringApi';
import { examProgress } from '../services/proctoring/progress';
import PersonAvatar from './common/PersonAvatar';

export default function SubmissionApproval({ examId, exam, students, selectedStudentId, onSelect }) {
    const [busy, setBusy] = useState(null);
    const [error, setError] = useState('');
    const [confirmation, setConfirmation] = useState(null);
    const active = students.filter(student => student.status === 'in_progress' && (!selectedStudentId || student.studentId === selectedStudentId));
    const waiting = active.filter(student => student.submissionState === 'pending' && student.submissionRequestId);
    const drafts = exam?.requireSubmissionApproval ? active
        .filter(student => student.submissionState !== 'pending' && Number.isFinite(student.answersSavedAt))
        .map(student => ({ ...student, progress: examProgress(exam, student) }))
        .filter(student => student.progress.remaining === 0 && (student.progress.answered > 0 || student.answers?.fileLinkAnswer?.trim()))
        : [];

    if (!waiting.length && !drafts.length && (selectedStudentId || !exam?.requireSubmissionApproval)) return null;

    async function approve(student, savedAt) {
        setBusy(student.studentId);
        setError('');
        try {
            if (savedAt != null) {
                await monitoringApi(examId, 'approveSavedSubmission', { studentId: student.studentId, answersSavedAt: savedAt });
            } else {
                await monitoringApi(examId, 'approveSubmission', { studentId: student.studentId, requestId: student.submissionRequestId });
            }
            setConfirmation(null);
        } catch (e) {
            setError(e.message || 'Chưa duyệt được. Hãy thử lại.');
        } finally {
            setBusy(null);
        }
    }

    return <section className="em-approval" aria-label="Duyệt nộp bài" tabIndex={-1}>
        <h3>Chờ duyệt nộp bài ({waiting.length})</h3>
        {!waiting.length && <p>Chưa có yêu cầu nộp bài đang chờ.</p>}
        {waiting.length > 0 && <div className="em-approval-list" tabIndex={waiting.length > 4 ? 0 : undefined} aria-label="Các bài chờ duyệt">
        {waiting.map(student => <div key={student.studentId} className="em-approval-row">
            <button className="em-button em-approval-student" onClick={() => onSelect(student.studentId)}>
                <PersonAvatar name={student.displayName || student.name} photoURL={student.photoURL} size={22} style={{ verticalAlign: 'middle', marginInlineEnd: 6 }} />
                {student.displayName || student.name || student.studentId} · Xem bài
            </button>
            <button className="em-button em-button-primary" disabled={!!busy} onClick={() => approve(student)}>
                {busy === student.studentId ? 'Đang duyệt…' : 'Duyệt hoàn tất'}
            </button>
        </div>)}
        </div>}
        {drafts.length > 0 && <div className="em-approval-drafts">
            <strong>Đã hết giờ, còn bản tự lưu ({drafts.length})</strong>
            <p>Bạn có thể hoàn tất nộp bằng bản đã đồng bộ gần nhất khi học sinh đã thoát.</p>
            {drafts.map(student => {
                const confirming = confirmation?.studentId === student.studentId && confirmation.savedAt === student.answersSavedAt;
                const savedTime = new Date(student.answersSavedAt).toLocaleString('vi-VN');
                return <div key={student.studentId} className="em-approval-row">
                    <div>
                        <button className="em-button em-approval-student" onClick={() => onSelect(student.studentId)}>
                            <PersonAvatar name={student.displayName || student.name} photoURL={student.photoURL} size={22} style={{ verticalAlign: 'middle', marginInlineEnd: 6 }} />
                            {student.displayName || student.name || student.studentId} · Xem bản lưu
                        </button>
                        <small>Lưu lúc {savedTime}</small>
                    </div>
                    {confirming ? <div>
                        <span>Hoàn tất nộp bằng bản lưu này?</span>
                        <button className="em-button" disabled={!!busy} onClick={() => setConfirmation(null)}>Hủy</button>
                        <button className="em-button em-button-primary" disabled={!!busy} onClick={() => approve(student, confirmation.savedAt)}>
                            {busy === student.studentId ? 'Đang duyệt…' : 'Xác nhận hoàn tất'}
                        </button>
                    </div> : <button className="em-button" disabled={!!busy} onClick={() => {
                        setError('');
                        setConfirmation({ studentId: student.studentId, savedAt: student.answersSavedAt });
                    }}>Duyệt bản tự lưu</button>}
                </div>;
            })}
        </div>}
        {error && <p role="alert">{error}</p>}
    </section>;
}

import React from 'react';
import { Alert, Button, Modal } from 'antd';
import { readAssignmentDrafts } from '../utils/assignmentDraftStorage';

export function DraftAnswers({ answers }) {
    const rows = [];
    for (const [field, label] of [['mcAnswers', 'Trắc nghiệm'], ['essayAnswers', 'Tự luận'],
        ['codeAnswers', 'Lập trình'], ['codeFiles', 'Tệp mã nguồn']]) {
        Object.entries(answers?.[field] || {}).forEach(([index, answer]) => {
            if (answer == null) return;
            const value = typeof answer === 'object' ?
                answer.content ?? answer.cpp ?? answer.python ?? JSON.stringify(answer, null, 2) : answer;
            rows.push([label + ' ' + (Number(index) + 1), String(value)]);
        });
    }
    if (answers?.fileLinkAnswer) rows.push(['Liên kết', String(answers.fileLinkAnswer)]);
    if (answers?.fileUploadAnswer) rows.push(['Tệp đính kèm', String(answers.fileUploadAnswer.fileName || answers.fileUploadAnswer.name || 'Đã chọn tệp')]);
    return rows.length ? rows.map(([name, value]) => <section key={name}>
        <strong>{name}</strong><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{value}</pre>
    </section>) : <p>Chưa có câu trả lời được lưu.</p>;
}

export default function ClosedAssignment({ assignment, submission, draftKey, latest, onClose }) {
    const copies = readAssignmentDrafts(draftKey);
    if (latest?.key === draftKey && !copies.some(copy => copy.owner === latest.owner && copy.savedAt >= latest.savedAt)) {
        copies.unshift(latest);
    }
    const remote = submission?.answers;
    const different = remote && !copies.some(copy => JSON.stringify(remote) === JSON.stringify(copy.answers));
    return <Modal open title={assignment.title || 'Bài tập'} onCancel={onClose} width={720}
        footer={<Button type="primary" onClick={onClose}>Về danh sách</Button>}>
        <Alert showIcon type="warning" message="Đã hết hạn nộp bài"
            description="Bạn chỉ có thể xem lại phần đã lưu. Bản nháp không được tính là bài đã nộp." />
        {copies.map((copy, index) => <section key={copy.owner + ':' + copy.savedAt}>
            <h3>Bản nháp {index + 1} · {new Date(copy.savedAt).toLocaleString('vi-VN')}</h3>
            <DraftAnswers answers={copy.answers} />
        </section>)}
        {different && <><h3>Bản lưu trên hệ thống</h3><DraftAnswers answers={remote} /></>}
        {!copies.length && !remote && <p>Không tìm thấy bản nháp đã lưu.</p>}
    </Modal>;
}

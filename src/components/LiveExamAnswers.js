import { submissionFileHref } from '../services/firebase/submissionFiles';
import React from 'react';
const printable = value => value == null || value === '' ? 'Chưa trả lời' : typeof value === 'string' ? value : JSON.stringify(value, null, 2);
export default function LiveExamAnswers({ student }) {
    const answers = student.answers || {};
    const stamp = student.submissionRequestedAt || student.answersSavedAt;
    let link;
    try { const url = new URL(answers.fileLinkAnswer); if (['https:', 'http:'].includes(url.protocol)) link = url.href; } catch {}
    return <aside className="em-live-answers">
        <h3>Bài làm đã đồng bộ</h3>
        <small>{stamp ? `Cập nhật ${new Date(stamp).toLocaleTimeString('vi-VN')}` : 'Chưa nhận bản lưu'} · Tự lưu khoảng 8 giây/lần, có thể trễ khi mất mạng. Nội dung trong ứng dụng ngoài chỉ xem qua màn hình chia sẻ.</small>
        {student.submissionState === 'pending' && <p>Đã gửi chờ duyệt · đáp án được giữ tại lúc gửi.</p>}
        {[['mcAnswers','Trắc nghiệm'],['essayAnswers','Tự luận'],['codeAnswers','Lập trình']].map(([key,label]) => <section key={key}>{(answers[key] || []).map((answer,index) => <details key={index} open><summary>{label} · Câu {index+1}</summary><pre>{printable(answer)}</pre></details>)}</section>)}
        {answers.fileLinkAnswer && <section><h4>Link / file đã tải lên</h4>{link ? <a href={submissionFileHref(link)} target="_blank" rel="noopener noreferrer">Mở bài nộp</a> : <pre>{printable(answers.fileLinkAnswer)}</pre>}</section>}
        {!Object.keys(answers).length && <p>Chưa có đáp án đã lưu.</p>}
    </aside>;
}

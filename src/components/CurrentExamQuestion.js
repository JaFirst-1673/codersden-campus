import { QuestionImageGallery } from './QuestionImages';
import { allowsExternalWork } from '../services/proctoring/examFormats';
import React from 'react';
export function locateQuestion(exam, pointer) {
    const fields = { MC: 'mcQuestions', Essay: 'essayQuestions', Code: 'codeProblems' };
    if (!pointer || !Number.isInteger(pointer.index) || pointer.index < 0) return null;
    if (pointer.type === 'FileLink' && pointer.index === 0 && allowsExternalWork(exam)) return { description: exam.content || 'Bài nộp link/file.' };
    return exam[fields[pointer.type]]?.[pointer.index] || null;
}
export default function CurrentExamQuestion({ exam, student }) {
    const pointer = student.currentQuestion;
    const question = locateQuestion(exam, pointer);
    if (!question) return <aside className="em-question-context"><p>Chưa nhận được câu đang mở. Học sinh cần dùng trang làm bài phiên bản mới.</p></aside>;
    const body = question.questionText || question.prompt || question.description || '';
    const options = pointer.type === 'MC' ? ['A','B','C','D','E'].filter(k => question[`option${k}`]).map(k => `<p><b>${k}.</b> ${question[`option${k}`]}</p>`).join('') : '';
    const notice = exam.questionNotices?.[`${pointer.type}_${pointer.index}`];
    return <aside className="em-question-context">
        <h3>{student.status === 'in_progress' ? 'Đề đang mở' : 'Đề mở lần cuối'} · {({ MC: 'Trắc nghiệm', Essay: 'Tự luận', Code: 'Lập trình', FileLink: 'Nộp bài' })[pointer.type]} {pointer.index + 1}</h3>
        <small>Lần cập nhật: {new Date(pointer.updatedAt).toLocaleTimeString('vi-VN')}. Đây là câu đang hiển thị, không khẳng định học sinh đang nhập đáp án.</small>
        {notice && <p>Đính chính: {notice.text}{notice.excluded ? ' · Không tính điểm' : ''}</p>}
        <QuestionImageGallery images={question.questionImages} />
        {['A','B','C','D','E'].filter(opt => question.optionImages?.[opt]?.length).map(opt => <div key={opt}><strong>Đáp án {opt}</strong><QuestionImageGallery images={question.optionImages[opt]} /></div>)}
        <iframe title="Nội dung câu hỏi đang mở" sandbox="" srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>body{font:14px/1.6 system-ui;color:#26334b;overflow-wrap:anywhere}img{max-width:100%}pre{white-space:pre-wrap}</style></head><body>${body}${options}</body></html>`} />
    </aside>;
}

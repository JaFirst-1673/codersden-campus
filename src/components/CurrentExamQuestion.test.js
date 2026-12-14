import React from 'react';
import { render, screen } from '@testing-library/react';
import CurrentExamQuestion, { locateQuestion } from './CurrentExamQuestion';
test('locates original indices without exposing answer keys in isolated question preview', () => {
    const exam = { mcQuestions: [{ questionText: 'Câu đầu' }, { questionText: '<b>Câu hai</b>', optionA: 'Lựa chọn', correctAnswer: 'SECRET' }] };
    expect(locateQuestion(exam, { type: 'MC', index: -1 })).toBeNull();
    render(<CurrentExamQuestion exam={exam} student={{ currentQuestion: { type: 'MC', index: 1, updatedAt: 100 } }} />);
    const frame = screen.getByTitle('Nội dung câu hỏi đang mở');
    expect(frame).toHaveAttribute('sandbox', '');
    expect(frame.getAttribute('srcdoc')).toContain('Câu hai');
    expect(frame.getAttribute('srcdoc')).not.toContain('SECRET');
});
test('legacy clients show unavailable state instead of guessing a question', () => {
    render(<CurrentExamQuestion exam={{}} student={{}} />);
    expect(screen.getByText(/Chưa nhận được câu/)).toBeInTheDocument();
});

import { settle } from '../testUtils/settle';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import RequestConversation from './RequestConversation';
import { monitoringApi, blobBase64 } from '../services/proctoring/monitoringApi';
jest.mock('../services/proctoring/monitoringApi');
test('keeps the thread and uses the same reply ID when retrying a failure', async () => {
    Object.defineProperty(global, 'crypto', { configurable: true, value: { randomUUID: jest.fn(() => 'r') } });
    monitoringApi.mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({ ok: true });
    render(<RequestConversation examId="exam" request={{ id: 'q', status: 'working', replies: [{ id: 'old', text: 'Em cần giúp', role: 'student', sentAt: 1 }] }} />);
    fireEvent.change(screen.getByLabelText('Trả lời yêu cầu'), { target: { value: 'Thử lại' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' })); await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' })); await settle();
    expect(crypto.randomUUID).toHaveBeenCalledTimes(1);
    expect(monitoringApi).toHaveBeenLastCalledWith('exam', 'replyRequest', { requestId: 'q', replyId: 'r', text: 'Thử lại' });
    expect(screen.getByText(/Em cần giúp/)).toBeInTheDocument();
});

test('teacher can send a file without text and the saved attachment remains in the thread', async () => {
    Object.defineProperty(global, 'crypto', { configurable: true, value: { randomUUID: jest.fn(() => 'file-reply') } });
    blobBase64.mockResolvedValue('aGk=');
    monitoringApi.mockResolvedValue({ attachment: { name: 'guide.txt', mime: 'text/plain', size: 2 } });
    render(<RequestConversation examId="exam" allowAttachments viewer="teacher" request={{ id: 'q', status: 'working' }} />);
    fireEvent.change(screen.getByLabelText(/Đính kèm hướng dẫn/), { target: { files: [new File(['hi'], 'guide.txt', { type: 'text/plain' })] } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' })); await settle();
    expect(monitoringApi).toHaveBeenCalledWith('exam', 'replyRequest', expect.objectContaining({ text: '', attachment: { name: 'guide.txt', mime: 'text/plain', base64: 'aGk=' } }));
    expect(screen.getByRole('button', { name: /Tải tệp: guide.txt/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gửi tin nhắn' })).toBeDisabled();
});


test('Enter sends without submitting the exam and Shift+Enter preserves drafting', async () => {
    Object.defineProperty(global, 'crypto', { configurable: true, value: { randomUUID: jest.fn(() => 'reply-enter') } });
    const examSubmit = jest.fn();
    monitoringApi.mockClear();
    monitoringApi.mockResolvedValue({ ok: true });
    render(<form onKeyDown={examSubmit}><RequestConversation examId="exam" request={{ id: 'r', status: 'pending', text: 'Câu hỏi ban đầu' }} /></form>);
    const text = screen.getByLabelText('Trả lời yêu cầu');
    fireEvent.change(text, { target: { value: 'Gửi vào hội thoại' } });
    fireEvent.keyDown(text, { key: 'Enter', shiftKey: true });
    expect(monitoringApi).not.toHaveBeenCalled();
    examSubmit.mockClear();
    fireEvent.keyDown(text, { key: 'Enter' }); await settle();
    expect(monitoringApi).toHaveBeenCalledWith('exam', 'replyRequest', expect.objectContaining({ text: 'Gửi vào hội thoại' }));
    expect(examSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('log')).toHaveTextContent('Gửi vào hội thoại');
});

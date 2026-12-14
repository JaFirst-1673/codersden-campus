import { getAllMarkup } from '../testUtils/markup';
import { settle } from '../testUtils/settle';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import StudentRequests from './StudentRequests';
import { monitoringApi } from '../services/proctoring/monitoringApi';
jest.mock('../services/proctoring/monitoringApi');
beforeEach(() => { jest.resetAllMocks(); Object.defineProperty(global, 'crypto', { configurable: true, value: { randomUUID: jest.fn(() => 'r1') } }); });
test('request form can sit inside exam form and retries use the same request ID', async () => {
    monitoringApi.mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({ status: 'pending' });
    const { container } = render(<form><StudentRequests examId="exam" /></form>);
    expect(getAllMarkup(container, 'form')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Loại yêu cầu'), { target: { value: 'leave' } });
    fireEvent.change(screen.getByLabelText('Nội dung tin nhắn'), { target: { value: 'Tra tài liệu' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' })); await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' })); await settle();
    expect(monitoringApi).toHaveBeenLastCalledWith('exam', 'requestHelp', { requestId: 'r1', kind: 'leave', text: 'Tra tài liệu', minutes: 2 });
    expect(crypto.randomUUID).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('Hãy chờ giám thị duyệt trước khi rời trang');
});

test('paused support still offers urgent requests and leaves existing conversation available', async () => {
    monitoringApi.mockResolvedValue({});
    render(<StudentRequests examId="exam" supportPaused requests={[{ id: 'existing', kind: 'help', text: 'Yêu cầu cũ', status: 'working' }]} />);
    expect(screen.getByLabelText('Trả lời yêu cầu')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tin mới' }));
    fireEvent.change(screen.getByLabelText('Loại yêu cầu'), { target: { value: 'leave' } });
    fireEvent.change(screen.getByLabelText('Nội dung tin nhắn'), { target: { value: 'Không lưu được bài' } });
    expect(screen.getByRole('button', { name: 'Gửi yêu cầu' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Loại yêu cầu'), { target: { value: 'urgent' } });
    fireEvent.change(screen.getByLabelText('Nội dung tin nhắn'), { target: { value: 'Không lưu được bài' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' })); await settle();
    expect(monitoringApi).toHaveBeenCalledWith('exam', 'requestHelp', expect.objectContaining({ kind: 'urgent' }));
});


test('shows the targeted conversation and acknowledges only replies present in the visible thread', () => {
    const acknowledge = jest.fn();
    const requests = [
        { id: 'one', kind: 'help', text: 'Bài đầu tiên', status: 'working', createdAt: 1,
            replies: [{ id: 'yes', text: 'Phản hồi số một', role: 'teacher', sentAt: 3 }] },
        { id: 'two', kind: 'urgent', text: 'Bài khác', status: 'working', createdAt: 2 },
    ];
    const messages = [
        { id: 'reply_yes', kind: 'supportReply', requestId: 'one' },
        { id: 'reply_notloaded', kind: 'supportReply', requestId: 'one' },
        { id: 'reply_other', kind: 'supportReply', requestId: 'two' },
        { id: 'alert', kind: 'request', requestId: 'one' },
    ];
    const target = { id: 'one' };
    const props = { examId: 'exam', requests, messages, acknowledge, target, expanded: true };
    const { rerender } = render(<StudentRequests {...props} active={false} />);
    expect(acknowledge).not.toHaveBeenCalled();
    rerender(<StudentRequests {...props} active />);
    const transcript = screen.getByRole('log', { name: 'Tin nhắn hỗ trợ' });
    expect(transcript).toHaveTextContent('Bài đầu tiên');
    expect(transcript).toHaveTextContent('Phản hồi số một');
    expect(transcript).not.toHaveTextContent('Bài khác');
    expect(acknowledge).toHaveBeenCalledTimes(1);
    expect(acknowledge).toHaveBeenCalledWith('reply_yes');
});

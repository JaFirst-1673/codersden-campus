import { settle } from '../testUtils/settle';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import ProctorInbox from './ProctorInbox';
jest.mock('antd', () => ({ Alert: ({ message, description }) => <div>{message}{description}</div>, Button: ({ children, onClick }) => <button onClick={onClick}>{children}</button> }));
test('submission request does not submit automatically and receipt is independent of submitting', async () => {
    const acknowledge = jest.fn(), onSubmit = jest.fn();
    render(<ProctorInbox inbox={{ messages: [{ id: 'm', kind: 'submit', text: 'Nộp bài', readAt: null }], acknowledge }} onSubmit={onSubmit} />);
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Tôi đã đọc'));
    await settle();
    expect(acknowledge).toHaveBeenCalledWith('m');
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Nộp bài ngay'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
});

test('reshare requires a click and starts capture before awaiting anything', async () => {
    const onReshare = jest.fn().mockResolvedValue(true), acknowledge = jest.fn();
    render(<ProctorInbox inbox={{ messages: [{ id: 'share', kind: 'reshare', text: 'Chọn lại', readAt: null }], acknowledge }} onReshare={onReshare} />);
    expect(onReshare).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Chia sẻ lại màn hình')); expect(onReshare).toHaveBeenCalledTimes(1); await settle();
    expect(acknowledge).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Đã bật chia sẻ màn hình');
});
test('revoked requests never offer their original action', () => {
    render(<ProctorInbox inbox={{ messages: [{ id: 'old', kind: 'reshare', text: 'Cũ', revokedAt: 100, revokeReason: 'Nhầm' }], acknowledge: jest.fn() }} onReshare={jest.fn()} />);
    expect(screen.getByText('Thông báo đã thu hồi — không còn áp dụng')).toBeInTheDocument();
    expect(screen.queryByText('Chia sẻ lại màn hình')).toBeNull();
});

test('shows the first pending reminder inline without acknowledging until the learner clicks', async () => {
    const acknowledge = jest.fn().mockResolvedValue();
    const open = jest.fn();
    const messages = [{ id: 'first', text: 'Kiểm tra camera' }, { id: 'next', text: 'Tiếp tục làm bài' }];
    const { rerender } = render(<ProctorInbox compact inbox={{ messages, acknowledge }} onOpenInbox={open} />);
    expect(screen.getByText('Kiểm tra camera')).toBeVisible();
    expect(screen.queryByText('Tiếp tục làm bài')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Xem tất cả (2)' }));
    expect(open).toHaveBeenCalledTimes(1);
    expect(acknowledge).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Tôi đã đọc' })); await settle();
    expect(acknowledge).toHaveBeenCalledWith('first');
    rerender(<ProctorInbox compact inbox={{ messages: [{ ...messages[0], readAt: 123 }, messages[1]], acknowledge }} onOpenInbox={open} />);
    expect(screen.getByText('Tiếp tục làm bài')).toBeVisible();
});


test('a reply banner opens its conversation without acknowledging other notices', () => {
    const onOpenSupport = jest.fn();
    const acknowledge = jest.fn();
    render(<ProctorInbox compact inbox={{ messages: [{ id: 'reply', kind: 'supportReply', requestId: 'request-1', text: 'Tin nhắn mới' }], acknowledge }}
        onOpenSupport={onOpenSupport} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mở cuộc trò chuyện' }));
    expect(onOpenSupport).toHaveBeenCalledWith('request-1');
    expect(acknowledge).not.toHaveBeenCalled();
});

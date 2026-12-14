import { settle } from '../testUtils/settle';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import ExamAssistance from './ExamAssistance';
import { monitoringApi } from '../services/proctoring/monitoringApi';
jest.mock('../services/proctoring/monitoringApi');
jest.mock('antd', () => ({ Modal: ({ children }) => <div>{children}</div> }));
test('approval requires a click and unread reminder targets the original announcement', async () => {
    monitoringApi.mockResolvedValue({ applied: ['a'] });
    Object.defineProperty(global, 'crypto', { configurable: true, value: { randomUUID: () => 'remind1' } });
    const desk = { requests: [{ id: 'r1', studentId: 'a', kind: 'leave', minutes: 2, status: 'pending', text: 'Tra cứu', createdAt: 1 }], announcements: [{ id: 'g1', text: 'Còn 5 phút', createdAt: 1 }], messages: [{ operationId: 'g1', studentId: 'a', readAt: null }, { operationId: 'g1', studentId: 'b', readAt: 123 }], refresh: jest.fn() };
    render(<ExamAssistance examId="exam" desk={desk} students={[{ studentId: 'a', displayName: 'An' }, { studentId: 'b', displayName: 'Bình' }]} />);
    expect(monitoringApi).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Duyệt 2 phút')); await settle();
    expect(monitoringApi).toHaveBeenCalledWith('exam', 'resolveRequest', { requestId: 'r1', status: 'approved' });
    fireEvent.click(screen.getByRole('button', { name: 'Thông báo lớp' }));
    expect(screen.getByText(/Chưa đọc: An/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Nhắc người chưa xác nhận')); await settle();
    expect(monitoringApi).toHaveBeenLastCalledWith('exam', 'remindUnread', { groupId: 'g1', operationId: 'remind1' });
    expect(desk.refresh).toHaveBeenCalledTimes(2);
});

test('withdrawal shows a review form and only sends replacement after explicit confirmation', async () => {
    monitoringApi.mockReset(); monitoringApi.mockResolvedValue({ applied: ['a'] });
    Object.defineProperty(global, 'crypto', { configurable: true, value: { randomUUID: () => 'withdraw1' } });
    const desk = { requests: [], announcements: [{ id: 'g1', text: 'Bản cũ', createdAt: 1 }], messages: [{ operationId: 'g1', studentId: 'a', readAt: 123 }], refresh: jest.fn() };
    render(<ExamAssistance examId="exam" desk={desk} students={[{ studentId: 'a', displayName: 'An' }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Thông báo lớp' }));
    fireEvent.click(screen.getByText('Thu hồi / thay thế'));
    expect(monitoringApi).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Lý do thu hồi'), { target: { value: 'Gửi nhầm' } });
    fireEvent.change(screen.getByLabelText('Thông báo thay thế (có thể để trống)'), { target: { value: 'Bản đúng' } });
    fireEvent.click(screen.getByText('Xác nhận thu hồi và gửi thay thế')); await settle();
    expect(monitoringApi).toHaveBeenCalledWith('exam', 'withdrawAnnouncement', { operationId: 'withdraw1', groupId: 'g1', reason: 'Gửi nhầm', replacement: 'Bản đúng' });
});

import { settle } from '../testUtils/settle';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import ExamOperations from './ExamOperations';
import { monitoringApi } from '../services/proctoring/monitoringApi';
jest.mock('../services/proctoring/monitoringApi');
jest.mock('antd', () => ({ Modal: ({ children }) => <div>{children}</div>, Alert: ({ message }) => <div>{message}</div>, Button: ({ children, htmlType, onClick, disabled }) => <button type={htmlType || 'button'} onClick={onClick} disabled={disabled}>{children}</button> }));
beforeEach(() => {
    jest.resetAllMocks();
    Object.defineProperty(global, 'crypto', { configurable: true, value: { randomUUID: jest.fn(() => 'op1') } });
    monitoringApi.mockImplementation(async (_, action) => action === 'operationsState' ? { questionNotices: {} } : { applied: ['a'], skipped: [] });
});
test('extension targets selected student and retries with the same operation ID', async () => {
    render(<ExamOperations exam={{ key: 'exam' }} students={[{ studentId: 'a', displayName: 'An', status: 'in_progress' }]} selectedStudentId="a" />);
    await settle();
    fireEvent.change(screen.getByLabelText('Nội dung / lý do'), { target: { value: 'Mất mạng' } });
    fireEvent.click(screen.getByText('Thực hiện')); await settle();
    expect(monitoringApi).toHaveBeenCalledWith('exam', 'operate', expect.objectContaining({ target: 'a', minutes: 5, kind: 'extend', operationId: 'op1', text: 'Mất mạng' }));
    fireEvent.click(screen.getByText('Thực hiện')); await settle();
    expect(global.crypto.randomUUID).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/An: Chưa nộp/)).toBeInTheDocument();
});
test('essay-only exams select a valid question and send a class-wide correction', async () => {
    render(<ExamOperations exam={{ key: 'exam', essayQuestions: [{}] }} students={[]} />);
    await settle();
    fireEvent.change(screen.getByLabelText('Thao tác'), { target: { value: 'question' } });
    await settle();
    fireEvent.change(screen.getByLabelText('Nội dung / lý do'), { target: { value: 'Đính chính đề' } });
    fireEvent.click(screen.getByLabelText('Không tính điểm câu này'));
    fireEvent.click(screen.getByText('Thực hiện')); await settle();
    expect(monitoringApi).toHaveBeenCalledWith('exam', 'operate', expect.objectContaining({ kind: 'question', target: 'all', questionType: 'Essay', questionIndex: 0, excluded: true }));
});

test('group operation requires recipient preview and reconfirmation after changes', async () => {
    render(<ExamOperations exam={{ key: 'exam' }} selectedIds={['a','b']} students={[{ studentId: 'a', displayName: 'An', status: 'in_progress' },{ studentId: 'b', displayName: 'Bình', status: 'completed' }]} />);
    await settle();
    fireEvent.change(screen.getByLabelText('Nội dung / lý do'), { target: { value: 'Bù giờ' } });
    fireEvent.click(screen.getByText('Xem trước thao tác nhóm')); await settle();
    expect(monitoringApi.mock.calls.filter(c => c[1] === 'operate')).toHaveLength(0);
    expect(screen.getByText(/Bình · Đã nộp — sẽ bỏ qua/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nội dung / lý do'), { target: { value: 'Bù giờ sửa' } });
    expect(screen.queryByText('Xác nhận thực hiện cho nhóm')).toBeNull();
    fireEvent.click(screen.getByText('Xem trước thao tác nhóm')); await settle();
    fireEvent.click(screen.getByText('Xác nhận thực hiện cho nhóm')); await settle();
    expect(monitoringApi).toHaveBeenCalledWith('exam', 'operate', expect.objectContaining({ targets: ['a','b'], kind: 'extend', text: 'Bù giờ sửa' }));
});
test('countdown is sent class-wide and retains the operation ID on retry', async () => {
    render(<ExamOperations exam={{ key: 'exam' }} selectedStudentId="a" students={[{ studentId: 'a', displayName: 'An' }]} />);
    await settle();
    fireEvent.change(screen.getByLabelText('Thao tác'), { target: { value: 'countdown' } });
    fireEvent.change(screen.getByLabelText('Nội dung / lý do'), { target: { value: 'Kiểm tra đáp án' } });
    fireEvent.click(screen.getByText('Thực hiện')); await settle();
    fireEvent.click(screen.getByText('Thực hiện')); await settle();
    expect(monitoringApi).toHaveBeenLastCalledWith('exam', 'operate', expect.objectContaining({ kind: 'countdown', target: 'all', minutes: 5, operationId: 'op1' }));
    expect(crypto.randomUUID).toHaveBeenCalledTimes(1);
});

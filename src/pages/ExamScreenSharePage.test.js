import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { onSnapshot } from 'firebase/firestore';
import useExamScreenShare from '../hooks/useExamScreenShare';
import ExamScreenSharePage from './ExamScreenSharePage';
jest.mock('react-router-dom', () => ({ useParams: () => ({ examId: 'exam1' }) }));
jest.mock('../context/UserContext', () => ({ useAuth: () => ({ userData: { auth: { uid: 'student1' } } }) }));
jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), onSnapshot: jest.fn() }));
jest.mock('../hooks/useExamScreenShare');
jest.mock('../hooks/useProctorInbox', () => () => ({ messages: [], health: null, error: '' }));
jest.mock('../services/proctoring/monitoringApi', () => ({ monitoringApi: jest.fn().mockResolvedValue({ ok: true }) }));
jest.mock('antd', () => ({
    Alert: ({ message }) => <div>{message}</div>,
    Button: ({ children, onClick, loading }) => <button disabled={loading} onClick={onClick}>{children}</button>,
    Card: ({ children }) => <div>{children}</div>,
    Space: ({ children }) => <div>{children}</div>,
    Typography: { Title: ({ children }) => <h1>{children}</h1>, Paragraph: ({ children }) => <p>{children}</p> },
}));
let share;
beforeEach(() => {
    jest.clearAllMocks();
    share = { start: jest.fn().mockResolvedValue(true), stop: jest.fn(), status: 'idle', error: '' };
    useExamScreenShare.mockReturnValue(share);
    onSnapshot.mockReturnValue(jest.fn());
});
const notify = data => act(() => onSnapshot.mock.calls[0][1]({ data: () => data }));
test('companion requires an existing attempt and an explicit share click', async () => {
    render(<ExamScreenSharePage />);
    expect(share.start).not.toHaveBeenCalled();
    notify({ studentId: 'student1', examId: 'exam1', status: 'in_progress' });
    expect(share.start).not.toHaveBeenCalled();
    const button = screen.getByRole('button', { name: 'Chia sẻ toàn bộ màn hình' });
    fireEvent.click(button);
    await waitFor(() => expect(button).not.toBeDisabled());
    expect(share.start).toHaveBeenCalledTimes(1);
});
test('submission in the original tab stops capture in the companion', () => {
    render(<ExamScreenSharePage />);
    notify({ studentId: 'student1', examId: 'exam1', status: 'in_progress' });
    notify({ studentId: 'student1', examId: 'exam1', status: 'completed' });
    expect(share.stop).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Chia sẻ toàn bộ màn hình' })).toBeNull();
});
test('missing or mismatched attempt cannot start capture', () => {
    render(<ExamScreenSharePage />);
    notify({ studentId: 'other', examId: 'exam1', status: 'in_progress' });
    expect(screen.queryByRole('button', { name: 'Chia sẻ toàn bộ màn hình' })).toBeNull();
    expect(share.start).not.toHaveBeenCalled();
});
test('pending approval keeps sharing and exposes no application stop action', () => {
    share.status = 'live';
    render(<ExamScreenSharePage />);
    notify({studentId:'student1',examId:'exam1',status:'in_progress',submissionState:'pending'});
    expect(share.stop).not.toHaveBeenCalled();
    expect(screen.getByText(/Đang chờ giáo viên duyệt nộp bài/)).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Dừng chia sẻ'})).toBeNull();
    notify({studentId:'student1',examId:'exam1',status:'completed',submissionState:'approved'});
    expect(share.stop).toHaveBeenCalledTimes(1);
});

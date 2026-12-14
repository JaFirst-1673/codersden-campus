import { settle } from '../testUtils/settle';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import ExamMonitorModal from './ExamMonitorModal';
import { subscribeToExamResultsRaw } from '../services/firebase/examService';
import { monitoringApi, loadAllEvents, blobBase64 } from '../services/proctoring/monitoringApi';
import { captureEvidence } from '../services/proctoring/captureEvidence';
import useExamScreenMonitor from '../hooks/useExamScreenMonitor';
jest.mock('../services/firebase/examService', () => ({ subscribeToExamResultsRaw: jest.fn() }));
jest.mock('../hooks/useExamScreenMonitor');
jest.mock('../hooks/useAdvancedMonitor', () => () => ({ alerts: [], content: {}, notice: '', pendingClips: 0, simulate: () => [], saveWindow: jest.fn(), retryClips: jest.fn() }));
jest.mock('../hooks/useExamDesk', () => () => ({ requests: [], announcements: [], messages: [], error: '', refresh: jest.fn() }));
jest.mock('../services/proctoring/captureEvidence');
jest.mock('../services/proctoring/monitoringApi');
jest.mock('./ConnectionHistory', () => () => <span>Lịch sử kết nối</span>);
jest.mock('./ProctorEventReview', () => () => <span>Đánh giá</span>);
jest.mock('./ExamScreenVideo', () => ({ name, onExpand }) => <button onClick={onExpand}>Video {name}</button>);
jest.mock('antd', () => ({
    Modal: ({ open, children }) => open ? <div role="dialog">{children}</div> : null,
    Avatar: ({ src, className, children }) => src ? <img src={src} alt="" className={className} /> : <span className={className}>{children}</span>,
    Input: Object.assign(({ onChange, value, ...props }) => <input aria-label={props['aria-label']} value={value} onChange={onChange} />, { TextArea: props => <textarea {...props} /> }),
    Select: ({ onChange, options, value, ...props }) => <select aria-label={props['aria-label']} value={value} onChange={e => onChange(e.target.value)}>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>,
    Alert: ({ message }) => <p>{message}</p>, Spin: () => <span>Loading</span>,
    Typography: { Paragraph: ({ children }) => <p>{children}</p> },
}));
const students = [
    { studentId: 'a', displayName: 'An', status: 'in_progress', tabViolations: 1 },
    { studentId: 'b', displayName: 'Bình', status: 'in_progress', tabViolations: 0 },
];
const streams = { a: {}, b: {} };
beforeEach(() => {
    jest.clearAllMocks();
    loadAllEvents.mockResolvedValue([]);
    blobBase64.mockResolvedValue('jpeg');
    monitoringApi.mockImplementation(async (_, action, data) => action === 'report' ? { messages: [] } : { id: data?.eventId, imagePath: 'saved.jpg' });
    captureEvidence.mockRejectedValue(new Error('Không có hình'));
    URL.createObjectURL = jest.fn(() => 'blob:evidence');
    URL.revokeObjectURL = jest.fn();
    useExamScreenMonitor.mockReturnValue({ streams, error: '' });
    subscribeToExamResultsRaw.mockReturnValue(jest.fn());
});
async function setup(examSettings = {}) {
    const onCancel = jest.fn();
    render(<ExamMonitorModal open onCancel={onCancel} exam={{ key: 'exam1', title: 'Bài kiểm tra', ...examSettings }} allUsers={[]} />);
    act(() => subscribeToExamResultsRaw.mock.calls[0][1]({ docChanges: () => [], docs: students.map(s => ({ id: s.studentId, data: () => s })) }));
    await settle();
    return onCancel;
}
test('clicking the video enlarges the student; switches students and returns to grid without resubscribing', async () => {
    await setup();
    const subscriptionCount = subscribeToExamResultsRaw.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Video An' }));
    expect(screen.getByRole('region', { name: 'Xem lớn: An' })).toBeInTheDocument();
    expect(screen.getByText('Bài làm đã đồng bộ')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Chuyển học sinh' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Bình.*Chờ màn hình|Bình.*Đang kiểm tra khung hình/ }));
    expect(screen.getByRole('region', { name: 'Xem lớn: Bình' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Về tổng quan/ }));
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(screen.queryByText('Bài làm đã đồng bộ')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Video An' })).toBeInTheDocument();
    expect(subscribeToExamResultsRaw).toHaveBeenCalledTimes(subscriptionCount);
});
test('search uses result displayName when allUsers is empty; title opens focused view', async () => {
    await setup();
    fireEvent.change(screen.getByRole('textbox', { name: 'Tìm tên học sinh' }), { target: { value: 'Bình' } });
    expect(screen.queryByRole('button', { name: 'Video An' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xem lớn màn hình Bình' }));
    expect(screen.getByRole('region', { name: 'Xem lớn: Bình' })).toBeInTheDocument();
});
test('close exits monitoring and sharing link is hidden until requested', async () => {
    const close = await setup();
    expect(screen.queryByText(/\/exam-screen-share\//)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Link chia sẻ/ }));
    expect(screen.getByText(/\/exam-screen-share\/exam1/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng giám sát' }));
    expect(close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục giám sát' }));
    expect(close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng giám sát' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đóng giám sát' }));
    expect(close).toHaveBeenCalledTimes(1);
});


test('captures only a new violation, attaches screenshot and provides download', async () => {
    captureEvidence.mockResolvedValue({ blob: new Blob(['image']), capturedAt: 1234 });
    await setup();
    expect(captureEvidence).not.toHaveBeenCalled();
    const changed = { ...students[0], tabViolations: 2 };
    await act(async () => subscribeToExamResultsRaw.mock.calls[0][1]({
        docChanges: () => [{ type: 'modified', doc: { data: () => changed } }],
        docs: [{ id: 'a', data: () => changed }, { id: 'b', data: () => students[1] }],
    }));
    expect(captureEvidence).toHaveBeenCalledWith(streams.a);
    fireEvent.click(screen.getByRole('button', { name: /Hoạt động/ }));
    expect(screen.getByRole('button', { name: 'Xem ảnh sự kiện của An' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Tải ảnh/ })).toHaveAttribute('href', 'blob:evidence');
});

test('shows the selected camera and filters its archived evidence by student', async () => {
    useExamScreenMonitor.mockReturnValue({ streams, cameraStreams: { a: {} }, error: '' });
    loadAllEvents.mockResolvedValue([
        { id: 'an-camera', studentId: 'a', name: 'An', type: 'CAMERA', source: 'camera', reason: 'fullscreen_exit', imagePath: 'an.jpg', time: 1 },
        { id: 'binh-camera', studentId: 'b', name: 'Bình', type: 'CAMERA', source: 'camera', reason: 'tab_hidden', imagePath: 'binh.jpg', time: 2 },
    ]);
    await setup({ requireCamera: true });
    fireEvent.click(screen.getByRole('button', { name: 'Xem lớn màn hình An' }));
    expect(screen.getByRole('region', { name: 'Camera giám sát' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chụp ảnh nghi ngờ' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Xem ảnh camera' })); await settle();
    expect(screen.getByText(/Camera · Thoát toàn màn hình/)).toBeInTheDocument();
    expect(screen.queryByText(/Camera · Rời màn hình/)).not.toBeInTheDocument();
});

test('requests sharper capture for only the focused student and resets on grid', async () => {
    useExamScreenMonitor.mockReturnValue({ streams, health: {}, monitorPeerId: 'monitor' });
    await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Video An' })); await settle();
    expect(monitoringApi).toHaveBeenCalledWith('exam1', 'focus', { monitorPeerId: 'monitor', focusStudentId: 'a' });
    fireEvent.click(screen.getByRole('button', { name: /Về tổng quan/ })); await settle();
    expect(monitoringApi.mock.calls.filter(c => c[1] === 'focus').at(-1)[2].focusStudentId).toBeNull();
});

test('submitted students leave the grid but remain available in the collapsed roster', async () => {
    await setup();
    act(() => subscribeToExamResultsRaw.mock.calls[0][1]({ docChanges: () => [], docs: students.map((s,i) => ({ id: s.studentId, data: () => ({ ...s, status: i === 0 ? 'graded' : 'in_progress' }) })) }));
    expect(screen.queryByRole('button', { name: 'Video An' })).not.toBeInTheDocument();
    expect(screen.getByText('Đã nộp bài (1)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Thu gọn học sinh đã nộp' }));
    expect(screen.getByRole('button', { name: 'Video An' })).toBeInTheDocument();
});

test('completed student shows archive actions without live controls or quality request for that student',async()=>{
 useExamScreenMonitor.mockReturnValue({streams:{},health:{},monitorPeerId:'monitor'});
 await setup();
 await act(async()=>subscribeToExamResultsRaw.mock.calls[0][1]({docChanges:()=>[],docs:[{id:'a',data:()=>({...students[0],status:'completed'})}]}));
 fireEvent.click(screen.getByText('Đã nộp bài (1)'));
 fireEvent.click(screen.getByText('An · Đã nộp'));
 expect(screen.getByText('Đã kết thúc chia sẻ')).toBeInTheDocument();expect(screen.queryByText('Gửi nhắc nhở riêng')).toBeNull();
 expect(monitoringApi.mock.calls.filter(c=>c[1]==='focus').every(c=>c[2].focusStudentId!== 'a')).toBe(true);
});

test('renders the approval action from Firestore while the student is offline', async () => {
    useExamScreenMonitor.mockReturnValue({ streams: {}, error: '' });
    await setup({ requireSubmissionApproval: true });
    const pending = { ...students[0], submissionState: 'pending', submissionRequestId: 'request-1',
        submissionRequestedAt: Date.now(), answers: { essayAnswers: ['Bản đã gửi'] } };
    act(() => subscribeToExamResultsRaw.mock.calls[0][1]({
        docChanges: () => [],
        docs: [{ id: 'a', data: () => pending }],
    }));
    expect(screen.getByText('Chờ duyệt nộp bài (1)')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'An · Xem bài' }));
    expect(screen.getByText('Bản đã gửi')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt hoàn tất' })); await settle();
    expect(monitoringApi).toHaveBeenCalledWith('exam1', 'approveSubmission', { studentId: 'a', requestId: 'request-1' });
});

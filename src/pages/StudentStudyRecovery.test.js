import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import StudentReportsPage from './StudentReportsPage';
import StudentAssignmentsPage from './StudentAssignmentsPage';
import { useLearnerLessons, useLearnerWork } from '../hooks/useLearnerStudy';

jest.mock('../components/ClassClosureNotice', () => () => null);
jest.mock('../hooks/useLearnerReports', () => () => ({ reports: [] }));
jest.mock('../hooks/useLearnerStudy', () => ({
    useLearnerIdentity: () => ({
        studentId: 'test', allClasses: ['A', 'B'].map(key => ({ key, studentIds: ['test'] })),
    }),
    useLearnerLessons: jest.fn(),
    useLearnerWork: jest.fn(),
}));

beforeEach(() => {
    useLearnerWork.mockReturnValue({
        items: [['A', 8], ['B', 2], ['A', 2]].map(([classId, hocPhan]) => ({
            key: classId + hocPhan, title: classId + hocPhan, classId, hocPhan,
            opensAt: 1, dueDate: Date.now() + 30000, closesAt: Date.now() + 60000,
        })), results: new Map(),
    });
});

test('unavailable report link can be dismissed', () => {
    useLearnerLessons.mockReturnValue({ items: [] });
    render(<MemoryRouter initialEntries={['/reports?reportLessonId=missing']}><StudentReportsPage /></MemoryRouter>);
    const action = screen.getByRole('button', { name: 'Về danh sách' });
    fireEvent.click(action);
    expect(screen.queryByText(/Không thể mở báo cáo/)).toBeNull();
});

test('each class shows its own module and falls back to all work on lesson error', () => {
    useLearnerLessons.mockReturnValue({ items: [
        { classId: 'A', hocPhan: 8, status: 'completed' },
        { classId: 'B', hocPhan: 2, status: 'completed' },
    ] });
    const page = () => <MemoryRouter><StudentAssignmentsPage /></MemoryRouter>;
    const { rerender } = render(page());
    for (const name of ['A8', 'B2']) expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    expect(screen.queryByText('A2')).toBeNull();
    useLearnerLessons.mockReturnValue({ items: [], error: true });
    rerender(page());
    expect(screen.getByText(/Chưa tải được lịch học/)).toBeTruthy();
    expect(screen.getAllByText('A2').length).toBeGreaterThan(0);
});
jest.mock('react-router-dom',()=>{global.TextEncoder=require('util').TextEncoder;return jest.requireActual('react-router')});

jest.mock('../components/StudentSubmitModal', () => () => <div>Phiếu làm bài</div>);

test('shows a warning for a missing assignment', () => {
    useLearnerLessons.mockReturnValue({ items: [] });
    render(<MemoryRouter initialEntries={['/assignments?assignmentId=missing']}><StudentAssignmentsPage /></MemoryRouter>);
    expect(screen.getByText(/Không thể mở bài tập/)).toBeInTheDocument();
});

test('a returned assignment remains actionable across modules, then becomes read-only', async () => {
    jest.useFakeTimers();
    try {
        const now = Date.now();
        useLearnerLessons.mockReturnValue({ items: [{ classId: 'A', hocPhan: 8, status: 'completed' }] });
        useLearnerWork.mockReturnValue({ items: [{ key: 'prev', classId: 'A', title: 'Bài cũ', hocPhan: 7,
            opensAt: now - 5000, closesAt: now - 1000, dueDate: now - 1000 }],
            results: new Map([['prev', { status: 'returned', resubmitBy: now + 1000, answers: { essayAnswers: ['Câu trả lời'] } }]]) });
        render(<MemoryRouter><StudentAssignmentsPage /></MemoryRouter>);
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Nộp lại/ })); });
        expect(await screen.findByText('Phiếu làm bài')).toBeInTheDocument();
        act(() => jest.advanceTimersByTime(1001));
        expect(screen.queryByText('Phiếu làm bài')).toBeNull();
        expect(screen.getByText('Đã hết hạn nộp bài')).toBeInTheDocument();
        expect(screen.getByText('Câu trả lời')).toBeInTheDocument();
    } finally { jest.useRealTimers(); }
});

test('a synced resubmission draft remains readable after the extended deadline', async () => {
    const now = Date.now();
    useLearnerLessons.mockReturnValue({ items: [] });
    useLearnerWork.mockReturnValue({ items: [{ key: 'job', title: 'Bài cũ', opensAt: now - 5000,
        dueDate: now - 3000, closesAt: now - 3000 }],
        results: new Map([['job', { status: 'returned', attempt: 2, lastSavedAt: new Date(now - 1500).toISOString(),
            resubmitBy: now - 1000, answers: { essayAnswers: ['Phần làm lại'] } }]]) });
    render(<MemoryRouter><StudentAssignmentsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Xem bản nháp' }));
    expect(await screen.findByText('Phần làm lại')).toBeInTheDocument();
    expect(screen.queryByText('Phiếu làm bài')).toBeNull();
});

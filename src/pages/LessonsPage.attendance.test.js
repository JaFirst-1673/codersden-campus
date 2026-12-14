import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { onSnapshot } from 'firebase/firestore';
import LessonsPage from './LessonsPage';

jest.mock('react-router-dom', () => {
    global.TextEncoder = require('util').TextEncoder;
    return jest.requireActual('react-router');
});
jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
    collection: (_, name) => name,
    onSnapshot: jest.fn(),
}));
jest.mock('../context/UserContext', () => {
    const auth = { userData: { auth: { uid: 'teacher' } }, allUsers: [], hasRole: () => true };
    return { useAuth: () => auth };
});
jest.mock('../components/AttendanceGridTab', () => ({ lessons, classData }) =>
    <output aria-label="Bảng điểm danh">{classData.key} / {lessons.map(lesson => lesson.key).join(', ')}</output>
);

beforeEach(() => {
    window.matchMedia = query => ({ matches: false, media: query, addListener: jest.fn(), removeListener: jest.fn() });
    const lesson = (classId, hocPhan) => ({ classId, hocPhan, buoi: 1, status: 'completed', date: '2026-11-30', subjectId: 'subject' });
    const data = {
        classes: { first: { className: 'Lớp A', studentIds: ['student'] }, second: { className: 'Lớp B' } },
        subjects: { subject: { subjectName: 'Lập trình' } },
        lessons: { a8: lesson('first', 8), b8: lesson('second', 8), b8Next: { ...lesson('second', 8), buoi: 2 }, b9: lesson('second', 9) },
    };
    onSnapshot.mockImplementation((name, next) => {
        next({ docs: Object.entries(data[name]).map(([id, row]) => ({ id, data: () => row })) });
        return () => {};
    });
});

function PageLocation() {
    const { pathname, search } = useLocation();
    return <output aria-label="Đường dẫn">{pathname}{search}</output>;
}

function openPage(path) {
    return render(<MemoryRouter initialEntries={[path]}><LessonsPage /><PageLocation /></MemoryRouter>);
}

test('restores the exact class and module on a fresh mount', async () => {
    openPage('/lessons?classId=second&attHp=8');
    expect(await screen.findByLabelText('Bảng điểm danh')).toHaveTextContent('second / b8');

    fireEvent.click(screen.getByRole('button', { name: /Quay lại/ }));
    expect(screen.getByLabelText('Đường dẫn')).toHaveTextContent('/lessons?classId=second');
    fireEvent.click(screen.getAllByRole('button', { name: /Điểm danh/ }).at(-1));
    expect(screen.getByLabelText('Bảng điểm danh')).toHaveTextContent('second / b9');
    expect(screen.getByLabelText('Đường dẫn')).toHaveTextContent('/lessons?classId=second&attHp=9');
});

test('keeps ambiguous legacy links from opening another class', async () => {
    openPage('/lessons?attHp=8');
    expect(await screen.findByText(/Đường dẫn cũ thiếu lớp/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Bảng điểm danh')).not.toBeInTheDocument();
});

test('distinguishes missing attendance from completion for a past lesson', async () => {
    openPage('/lessons?classId=first');
    expect(await screen.findByText('1 buổi quá hạn điểm danh')).toBeVisible();
    expect(screen.getAllByText('Quá hạn điểm danh')).toHaveLength(2);
    expect(screen.getByText('100% · 1/1 buổi')).toBeVisible();
});

test('opens only the session selected in the calendar', async () => {
    openPage('/lessons?classId=second&attHp=8&attendanceLesson=b8Next');
    expect(await screen.findByLabelText('Bảng điểm danh')).toHaveTextContent(/^second \/ b8Next$/);
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(screen.getByText(/HP 8 · Buổi 2/)).toBeVisible();
    expect(screen.getByRole('button', { name: /Phân công dạy thay/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Tải mẫu Excel/ })).toBeDisabled();
});

import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { deleteField, updateDoc } from 'firebase/firestore';
import AttendanceGridTab from './AttendanceGridTab';

jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({ doc: (_db, ...path) => path.join('/'), updateDoc: jest.fn(), deleteField: jest.fn(() => 'firestore-delete') }));
jest.mock('./EducationMail', () => ({ EducationMailButton: () => null }));
jest.mock('../utils/aiProvider', () => ({ callClaude: jest.fn() }));

test('one click marks present, a second pending click marks absent, and the menu selects an exception', async () => {
    const complete = [];
    deleteField.mockReturnValue('firestore-delete');
    updateDoc.mockImplementation(() => new Promise(resolve => complete.push(resolve)));
    render(<AttendanceGridTab
        lessons={[
            { key: 'past', buoi: 1, hocPhan: 1, date: '2000-01-02' },
            { key: 'future', buoi: 2, hocPhan: 1, date: '2999-01-02' },
        ]}
        members={{ students: [{ key: 'an', displayName: 'An' }, { key: 'binh', displayName: 'Bình' }] }}
        classData={{ studentIds: ['an', 'binh'], studentStatuses: {
            binh: { status: 'paused', leave: { date: '2000-01-02', hocPhan: 1, buoi: 1 } },
        } }}
    />);
    const cell = screen.getAllByRole('cell').find(td => within(td).queryByRole('button', { name: /An · Buổi 1 · Chưa điểm danh/ }));
    fireEvent.click(within(cell).getByRole('button', { name: /Ghi có mặt/ }));
    fireEvent.click(within(cell).getByRole('button', { name: /Ghi vắng/ }));
    expect(within(cell).getByRole('button', { name: /An · Buổi 1 · Vắng/ })).toBeTruthy();
    fireEvent.click(within(cell).getByLabelText('Tùy chọn điểm danh'));
    fireEvent.click(within(cell).getByRole('button', { name: 'Có phép' }));
    expect(updateDoc.mock.calls.map(([path, fields]) => [path, fields['studentAttendance.an']])).toEqual([
        ['lessons/past', 'present'], ['lessons/past', 'absent'], ['lessons/past', 'with_permission'],
    ]);
    fireEvent.click(within(cell).getByLabelText('Tùy chọn điểm danh'));
    fireEvent.click(within(cell).getByRole('button', { name: 'Xóa điểm danh' }));
    expect(deleteField).toHaveBeenCalled();
    expect(updateDoc).toHaveBeenLastCalledWith('lessons/past', { 'studentAttendance.an': 'firestore-delete' });
    expect(within(cell).getByRole('button', { name: /An · Buổi 1 · Chưa điểm danh/ })).toBeTruthy();
    expect(updateDoc.mock.calls.every(([, fields]) => Object.keys(fields).length === 1)).toBe(true);
    expect(screen.queryByRole('button', { name: /An · Buổi 2|Bình · Buổi/ })).toBeNull();
    const leaveLabels = screen.getAllByTitle('Miễn điểm danh trong thời gian bảo lưu');
    expect(leaveLabels).toHaveLength(2);
    leaveLabels.forEach(label => {
        expect(label).toHaveTextContent('Bảo lưu');
        expect(label).toHaveClass('atg-lock-label--leave');
    });
    await act(async () => complete.forEach(resolve => resolve()));
});

test('only opens the hover menu after two uninterrupted seconds in the cell', () => {
    jest.useFakeTimers();
    try {
        render(<AttendanceGridTab lessons={[{ key: 'past', buoi: 1, hocPhan: 1, date: '2000-01-02' }]}
            members={{ students: [{ key: 'an', displayName: 'An' }] }} classData={{ studentIds: ['an'] }} />);
        const mark = screen.getByRole('button', { name: /An · Buổi 1 · Chưa điểm danh/ });
        const cell = within(screen.getAllByRole('cell').find(td => within(td).queryByRole('button', { name: /An · Buổi 1 · Chưa điểm danh/ })));
        const advance = ms => act(() => jest.advanceTimersByTime(ms));

        fireEvent.pointerOver(mark);
        advance(1999);
        expect(cell.queryByRole('button', { name: 'Có phép' })).toBeNull();
        fireEvent.pointerOut(mark, { relatedTarget: document.body });
        advance(2000);
        expect(cell.queryByRole('button', { name: 'Có phép' })).toBeNull();
        fireEvent.pointerOver(mark);
        advance(2000);
        expect(cell.getByRole('button', { name: 'Có phép' })).toBeTruthy();
    } finally {
        jest.useRealTimers();
    }
});

test('locks attendance during class closure while preserving attendance before the closure', () => {
    const lessons = [
        { key: 'before', buoi: 1, hocPhan: 1, date: '2000-01-01', studentAttendance: { an: 'present' } },
        { key: 'closed', buoi: 2, hocPhan: 1, date: '2000-01-02' },
        { key: 'after', buoi: 3, hocPhan: 1, date: '2000-01-04' },
    ];
    const members = { students: [{ key: 'an', displayName: 'An' }] };
    const openClosure = { from: '2000-01-01T17:00:00Z' };
    const { rerender } = render(<AttendanceGridTab lessons={lessons} members={members}
        classData={{ studentIds: ['an'], attendancePause: openClosure }} />);
    expect(screen.getByText(/Điểm danh và cảnh báo vắng học đã tạm dừng/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /An · Buổi/ })).toBeNull();
    rerender(<AttendanceGridTab lessons={lessons} members={members}
        classData={{ studentIds: ['an'], attendancePauseHistory: [{ ...openClosure, until: '2000-01-03T00:00:00Z' }] }} />);
    expect(screen.getByRole('button', { name: /An · Buổi 1 · Có mặt/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /An · Buổi 2/ })).toBeNull();
    expect(screen.getByRole('button', { name: /An · Buổi 3 · Chưa điểm danh/ })).toBeTruthy();
});

test('shows a newly added student as not yet enrolled only on earlier sessions', () => {
    render(<AttendanceGridTab lessons={[
        { key: 'earlier', buoi: 1, hocPhan: 1, date: '2000-01-01' },
        { key: 'first', buoi: 2, hocPhan: 1, date: '2000-01-02' },
    ]} members={{ students: [{ key: 'an', displayName: 'An' }] }}
        classData={{ studentIds: ['an'], studentEnrollmentDates: { an: '2000-01-02' } }} />);

    expect(screen.getByText('Chưa vào lớp')).toBeVisible();
    expect(screen.queryByRole('button', { name: /An · Buổi 1/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /An · Buổi 2 · Chưa điểm danh/ })).toBeEnabled();
});

test('does not list later enrollees in an earlier module', () => {
    render(<AttendanceGridTab lessons={[{key:'early',hocPhan:7,buoi:12,date:'2026-09-13'}]}
        members={{students:[{key:'a',displayName:'An'},{key:'b',displayName:'Lâm'}]}}
        classData={{studentIds:['a','b'],studentEnrollmentDates:{b:'2026-10-04'}}} />);
    expect(screen.getByText('An')).toBeVisible();
    expect(screen.queryByText('Lâm')).not.toBeInTheDocument();
});

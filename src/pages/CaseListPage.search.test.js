import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { onSnapshot } from 'firebase/firestore';
import CaseListPage from './CaseListPage';

jest.mock('react-router-dom', () => {
    global.TextEncoder = require('util').TextEncoder;
    return jest.requireActual('react-router');
});
jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({ collection: jest.fn(), query: jest.fn(), orderBy: jest.fn(), onSnapshot: jest.fn() }));
jest.mock('../context/UserContext', () => {
    const context = { hasRole: () => true, allUsers: [], allClasses: [] };
    return { useAuth: () => context };
});

function LocationControls() {
    const { search } = useLocation();
    const navigate = useNavigate();
    return <>
        <output aria-label="Tham số URL">{search}</output>
        <button onClick={() => navigate(-1)}>Quay lại</button>
    </>;
}

test('keeps the current text and results stable during Vietnamese composition, then replaces the URL', () => {
    jest.useFakeTimers();
    try {
        window.matchMedia = query => ({ matches: false, media: query, addListener: jest.fn(), removeListener: jest.fn() });
        onSnapshot.mockImplementation((_, onData) => {
            const students = ['Nguyễn Văn An', 'Phạm Minh Bình'];
            onData({ docs: students.map((studentName, i) => ({
                id: `case-${i}`,
                data: () => ({ caseId: `CB-${i}`, studentName, status: 'new_request', caseType: 'student_request', createdAt: '2026-01-01' }),
            })) });
            return () => {};
        });
        render(<MemoryRouter initialEntries={['/interventions?q=Bình', '/interventions?owner=student']}>
            <CaseListPage /><LocationControls />
        </MemoryRouter>);
        const input = screen.getByRole('textbox', { name: /Tìm học viên/ });
        const location = screen.getByLabelText('Tham số URL');
        input.focus();
        fireEvent.compositionStart(input);
        fireEvent.change(input, { target: { value: 'Nguye' } });
        act(() => { jest.advanceTimersByTime(500); });
        expect(input).toHaveValue('Nguye');
        expect(location).toHaveTextContent(/^\?owner=student$/);
        expect(screen.getByText('Phạm Minh Bình')).toBeVisible();

        const finalText = 'Nguyễn'.normalize('NFD');
        fireEvent.change(input, { target: { value: finalText } });
        fireEvent.compositionEnd(input);
        act(() => { jest.advanceTimersByTime(250); });
        expect(input).toHaveValue(finalText);
        expect(input).toHaveFocus();
        expect(location).toHaveTextContent('?owner=student&q=');
        expect(screen.getByText('Nguyễn Văn An')).toBeVisible();
        expect(screen.queryByText('Phạm Minh Bình')).toBeNull();

        fireEvent.change(input, { target: { value: 'CB-0' } });
        fireEvent.click(screen.getByRole('button', { name: 'Xóa lọc' }));
        act(() => { jest.advanceTimersByTime(250); });
        expect(input).toHaveValue('');
        expect(location).toBeEmptyDOMElement();
        expect(screen.getByText('Phạm Minh Bình')).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
        expect(input).toHaveValue(finalText);
        fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
        expect(input).toHaveValue('Bình');
        expect(screen.queryByText('Nguyễn Văn An')).toBeNull();
    } finally { jest.useRealTimers(); }
});

import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NotificationCenter from './NotificationCenter';

jest.mock('react-router-dom', () => {
    global.TextEncoder = require('util').TextEncoder;
    return jest.requireActual('react-router');
});
jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({}));
jest.mock('../services/firebase/assignmentAccess', () => ({}));
jest.mock('../services/firebase/examAccess', () => ({}));
jest.mock('../services/firebase/profileAvatar', () => ({}));
jest.mock('./common/PersonAvatar', () => ({ PersonLabel: () => null }));
jest.mock('../context/UserContext', () => {
    const context = { allClasses: [], allUsers: [], userData: {}, hasRole: () => false };
    return { useAuth: () => context };
});
jest.mock('../hooks/useLearnerStudy', () => {
    const snapshot = { items: [{ key: 'exam-42', title: 'Django', opensAt: Date.now() + 60000,
        closesAt: Date.now() + 120000 }], results: new Map() };
    return { useLearnerIdentity: () => ({ studentId: 'test' }), useLearnerWork: () => snapshot };
});

test('bell links to the exam and marks a browser reminder read without a database write', async () => {
    localStorage.clear();
    window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
    render(<MemoryRouter><NotificationCenter learner items={[]} banners={[]} dismiss={() => {}} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Thông báo' }));
    expect(await screen.findByText('Bài thi sắp mở')).toBeVisible();
    expect(screen.getByRole('link', {name:/Xem bài thi/})).toHaveAttribute('href','/exams?work=exam-42');
    fireEvent.click(screen.getByText('Đánh dấu tất cả đã đọc'));
    expect(await screen.findByText(/0 chưa đọc/)).toBeVisible();
});

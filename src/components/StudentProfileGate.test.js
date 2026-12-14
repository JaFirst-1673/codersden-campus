import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import StudentProfileGate from './StudentProfileGate';
import { saveStudentPersonalProfile, useStudentPersonalProfile } from '../services/firebase/studentPersonalProfile';

jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
    doc: jest.fn(),
    onSnapshot: (_ref, callback) => {
        callback({ data: () => ({ reason: 'Ảnh bị che mặt' }) });
        return () => {};
    },
}));
jest.mock('../services/firebase/profileAvatar', () => ({
    hasSubmittedStudentPhoto: () => false,
    visibleProfilePhoto: () => undefined,
}));
jest.mock('../services/firebase/studentPersonalProfile', () => ({
    ...jest.requireActual('../services/firebase/studentPersonalProfile'),
    readStudentAccountDetails: async () => ['Lớp thử nghiệm'],
    useStudentPersonalProfile: jest.fn(),
    saveStudentPersonalProfile: jest.fn(),
}));

beforeEach(() => {
    window.matchMedia = jest.fn(() => ({ matches: false, addListener: jest.fn(), removeListener: jest.fn() }));
    saveStudentPersonalProfile.mockResolvedValue({});
    useStudentPersonalProfile.mockReturnValue({ data: {
        birthDate: '2010-11-24', schoolName: 'Trường mẫu', phoneNumber: '0912345678',
    } });
});

test('requests a notification email only when the learner has no saved address', async () => {
    render(<StudentProfileGate user={{ uid: 'student', email: 'login@example.com' }}
        profile={{ displayName: 'Học viên mẫu', studentProfileComplete: true,
            studentPhoto: { status: 'pending' } }} />);

    expect(screen.getByRole('region', { name: 'Thông tin cơ bản' })).toHaveTextContent('Ngày sinh');
    expect(screen.getByRole('region', { name: 'Thông tin liên hệ' })).toHaveTextContent('Email nhận thông báo');
    expect(screen.getByLabelText('Họ và tên hiển thị')).toHaveValue('Học viên mẫu');
    expect(screen.getByLabelText('Số điện thoại')).toHaveValue('0912345678');
    expect(screen.getByLabelText('Email nhận thông báo')).toHaveValue('');
    const proceed = screen.getByRole('button', { name: 'Xác nhận và tiếp tục' });
    fireEvent.click(proceed);
    expect(await screen.findByText('Vui lòng nhập email nhận thông báo.')).toBeVisible();
    expect(saveStudentPersonalProfile).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Email nhận thông báo'), { target: { value: 'contact@example.com' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Mình xác nhận/ }));
    fireEvent.click(proceed);
    await waitFor(() => expect(saveStudentPersonalProfile).toHaveBeenCalledWith({
        displayName: 'Học viên mẫu', birthDate: '2010-11-24', schoolName: 'Trường mẫu',
        phoneNumber: '0912345678', contactEmail: 'contact@example.com', confirmed: true,
    }));
});

test.each([
    ['system@example.com', 'system@example.com'],
    [undefined, 'saved@example.com'],
])('prefills a saved address without resubmitting the email (%s)', async (personalEmail, expected) => {
    useStudentPersonalProfile.mockReturnValue({ data: {
        birthDate: '2010-11-24', schoolName: 'Trường mẫu', phoneNumber: '0912345678', contactEmail: 'saved@example.com',
    } });
    render(<StudentProfileGate user={{ uid: 'student', email: 'login@example.com' }}
        profile={{ displayName: 'Học viên mẫu', personalEmail, studentPhoto: { status: 'pending' } }} />);

    const email = screen.getByLabelText('Email nhận thông báo');
    expect(email).toHaveValue(expected);
    expect(email).toHaveAttribute('readonly');
    fireEvent.click(screen.getByRole('checkbox', { name: /Mình xác nhận/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận và tiếp tục' }));
    await waitFor(() => expect(saveStudentPersonalProfile).toHaveBeenCalledWith({
        displayName: 'Học viên mẫu', birthDate: '2010-11-24', schoolName: 'Trường mẫu',
        phoneNumber: '0912345678', confirmed: true,
    }));
});

test('shows both photo examples when a learner must replace a rejected portrait', async () => {
    render(<StudentProfileGate user={{ uid: 'student' }}
        profile={{ studentProfileComplete: true, studentProfileVersion: 2, studentPhoto: { status: 'rejected' } }} />);

    expect(await screen.findByText('Lớp thử nghiệm')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('Ảnh bị che mặt');
    const examples = within(screen.getByRole('region', { name: 'Ví dụ ảnh đại diện' }));
    expect(examples.getByText('Nên dùng')).toBeVisible();
    expect(examples.getByText('Không được dùng')).toBeVisible();
    expect(examples.getAllByRole('img').map(img => img.getAttribute('src'))).toEqual([
        '/brand/avatar-guide/clear-portrait.jpg', '/brand/avatar-guide/covered-face.jpg',
    ]);
    expect(screen.getByRole('button', { name: /Chọn ảnh từ máy/ })).toBeEnabled();
});

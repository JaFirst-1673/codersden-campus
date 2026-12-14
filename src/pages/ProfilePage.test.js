import { getMarkup, getAllMarkup, queryMarkup } from '../testUtils/markup';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { updateProfile } from 'firebase/auth';
import { updateDoc } from 'firebase/firestore';
import ProfilePage from './ProfilePage';
import { useAuth } from '../context/UserContext';
import { auth } from '../firebaseConfig';
import { changeOwnPassword } from '../services/firebase/password';
import { prepareAvatarFile, submitStudentAvatar, uploadStudentAvatar } from '../services/firebase/profileAvatar';
import { saveStudentPersonalProfile, useStudentPersonalProfile, useStudentProfileOverview } from '../services/firebase/studentPersonalProfile';

jest.mock('../context/UserContext', () => ({ useAuth: jest.fn() }));
jest.mock('../firebaseConfig', () => ({ db: {}, auth: { signOut: jest.fn(), currentUser: { uid: 'student-1' } } }));
jest.mock('react-router-dom', () => ({ useNavigate: () => jest.fn() }));
jest.mock('firebase/firestore', () => ({
    onSnapshot: jest.fn(() => () => {}),
    doc: (_db, collection, id) => `${collection}/${id}`,
    updateDoc: jest.fn(async () => {}),
}));
jest.mock('firebase/auth', () => ({ updateProfile: jest.fn() }));
jest.mock('../services/firebase/password', () => ({
    ...jest.requireActual('../services/firebase/password'),
    changeOwnPassword: jest.fn(),
}));
jest.mock('../services/firebase/profileAvatar', () => ({
    ...jest.requireActual('../services/firebase/profileAvatar'),
    prepareAvatarFile: jest.fn(),
    uploadStudentAvatar: jest.fn(),
    submitStudentAvatar: jest.fn(),
}));
jest.mock('../services/firebase/studentPersonalProfile', () => ({
    ...jest.requireActual('../services/firebase/studentPersonalProfile'),
    useStudentPersonalProfile: jest.fn(),
    useStudentProfileOverview: jest.fn(),
    saveStudentPersonalProfile: jest.fn(),
}));

function renderProfile(fields = {}) {
    useAuth.mockReturnValue({
        loading: false,
        userData: {
            auth: { uid: 'student-1' },
            firestore: { role: 'student', displayName: 'Học viên mẫu', email: 'student@example.com', ...fields },
        },
    });
    return render(<ProfilePage />);
}

function startEditing() {
    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa thông tin' }));
}

function saveProfile() {
    fireEvent.click(screen.getByRole('button', { name: 'Lưu hồ sơ' }));
}

function enterPassword() {
    fireEvent.click(screen.getByRole('checkbox', { name: 'Cập nhật mật khẩu cùng hồ sơ' }));
    fireEvent.change(screen.getByLabelText('Mật khẩu hiện tại'), { target: { value: 'OldPass1' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu mới', { exact: true }), { target: { value: 'NewPassword2' } });
    fireEvent.change(screen.getByLabelText('Xác nhận mật khẩu mới'), { target: { value: 'NewPassword2' } });
}

beforeEach(() => {
    jest.clearAllMocks();
    window.matchMedia = jest.fn(() => ({ matches: false, addListener: jest.fn(), removeListener: jest.fn() }));
    URL.createObjectURL = jest.fn(() => 'blob:preview');
    URL.revokeObjectURL = jest.fn();
    updateProfile.mockResolvedValue(undefined);
    changeOwnPassword.mockResolvedValue(undefined);
    prepareAvatarFile.mockImplementation(async file => file);
    uploadStudentAvatar.mockResolvedValue('staged-portrait.jpg');
    submitStudentAvatar.mockResolvedValue({});
    saveStudentPersonalProfile.mockResolvedValue({});
    useStudentPersonalProfile.mockReturnValue({
        data: { birthDate: '2012-01-01', phoneNumber: '0912345678', schoolName: 'Trường mẫu', contactEmail: 'contact@example.com',
            officeDetails: { relationship: 'Mẹ', enrolledOn: '2026-09-05' } },
    });
    useStudentProfileOverview.mockReturnValue({ data: {
        guardian: { name: 'Phụ huynh mẫu', email: 'parent@example.com' },
        classes: [{ id: 'class-1', name: 'Lớp mẫu', course: 'Python', teachers: ['Giáo viên mẫu'], status: 'active' }],
    } });
});

test('uses linked guardian details and displays manual values for missing fields', () => {
    useStudentPersonalProfile.mockReturnValue({
        data: { officeDetails: { guardianName: 'Tên lưu trước đây', phone: '0912345670', email: 'old@example.com', relationship: 'Mẹ' } },
    });
    renderProfile();
    const guardian = screen.getByRole('region', { name: 'Phụ huynh hoặc người giám hộ' });
    expect(guardian).toHaveTextContent('Phụ huynh mẫu');
    expect(guardian).toHaveTextContent('parent@example.com');
    expect(guardian).toHaveTextContent('0912345670');
    expect(guardian).toHaveTextContent('Mẹ');
    expect(guardian).not.toHaveTextContent('Tên lưu trước đây');
    expect(guardian).not.toHaveTextContent('old@example.com');
});

test('opens as a read-only profile and shows one form only after editing', () => {
    const { container } = renderProfile();
    expect(screen.getByText('Trường mẫu')).toBeVisible();
    expect(screen.getByText('01/01/2012')).toBeVisible();
    expect(screen.getByRole('region', { name: 'Thông tin liên hệ' })).toHaveTextContent('contact@example.com');
    expect(screen.getByRole('region', { name: 'Phụ huynh hoặc người giám hộ' })).toHaveTextContent('Phụ huynh mẫu');
    expect(screen.getByRole('region', { name: 'Thông tin học vụ' })).toHaveTextContent('Giáo viên mẫu');
    expect(screen.getByText('05/09/2026')).toBeVisible();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(queryMarkup(container, 'form')).toBeNull();

    startEditing();
    expect(screen.getByLabelText('Họ và tên hiển thị')).toHaveValue('Học viên mẫu');
    expect(screen.getByLabelText('Trường đang học')).toHaveValue('Trường mẫu');
    expect(screen.getByLabelText('Email nhận thông báo')).toHaveValue('contact@example.com');
    expect(screen.queryByLabelText('Quan hệ với học sinh')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Ngày nhập học')).not.toBeInTheDocument();
    expect(screen.getByText('Nên dùng')).toBeVisible();
    expect(screen.getByText('Không được dùng')).toBeVisible();
    expect(screen.queryByLabelText('Mật khẩu hiện tại')).not.toBeInTheDocument();
    expect(getAllMarkup(container, 'form')).toHaveLength(1);
    expect(getAllMarkup(container, 'button[type="submit"]')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Lưu hồ sơ' })).toBeVisible();

    fireEvent.change(screen.getByLabelText('Họ và tên hiển thị'), { target: { value: 'Thay đổi chưa lưu' } });
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    startEditing();
    expect(screen.getByLabelText('Họ và tên hiển thị')).toHaveValue('Học viên mẫu');
    expect(updateDoc).not.toHaveBeenCalled();
});

test('one save updates the edited account, school, photo and optional password', async () => {
    const { container } = renderProfile();
    startEditing();
    fireEvent.change(screen.getByLabelText('Họ và tên hiển thị'), { target: { value: 'Tên mới' } });
    fireEvent.change(screen.getByLabelText('Trường đang học'), { target: { value: 'Trường mới' } });
    fireEvent.change(screen.getByLabelText('Email nhận thông báo'), { target: { value: 'new-contact@example.com' } });
    const file = new File(['image'], 'portrait.jpg', { type: 'image/jpeg' });
    fireEvent.change(getMarkup(container, 'input[type="file"]'), { target: { files: [file] } });
    fireEvent.click(await screen.findByRole('checkbox', { name: /Tôi xác nhận/ }));
    enterPassword();
    expect(submitStudentAvatar).not.toHaveBeenCalled();
    saveProfile();

    await waitFor(() => expect(changeOwnPassword).toHaveBeenCalled());
    await waitFor(() => expect(auth.signOut).toHaveBeenCalled());
    await screen.findByRole('button', { name: 'Chỉnh sửa thông tin' });
    expect(updateDoc).toHaveBeenCalledWith('users/student-1', { displayName: 'Tên mới' });
    expect(saveStudentPersonalProfile).toHaveBeenCalledWith({
        birthDate: '2012-01-01', phoneNumber: '0912345678', schoolName: 'Trường mới', contactEmail: 'new-contact@example.com',
    });
    expect(uploadStudentAvatar).toHaveBeenCalledWith({ uid: 'student-1' }, file);
    expect(submitStudentAvatar).toHaveBeenCalledWith('staged-portrait.jpg', true);
    expect(changeOwnPassword).toHaveBeenCalledWith({ uid: 'student-1' }, 'OldPass1', 'NewPassword2');
});

test('both profile views display the account email when it is configured', async () => {
    renderProfile({ personalEmail: ' account@example.com ' });
    const contact = screen.getByRole('region', { name: 'Thông tin liên hệ' });
    expect(contact).toHaveTextContent('account@example.com');
    expect(contact).not.toHaveTextContent('contact@example.com');
    startEditing();
    const email = screen.getByLabelText('Email nhận thông báo');
    expect(email).toHaveValue('account@example.com');
    expect(email).toHaveAttribute('readonly');
    fireEvent.change(screen.getByLabelText('Trường đang học'), { target: { value: 'Trường mới' } });
    saveProfile();
    await waitFor(() => expect(saveStudentPersonalProfile).toHaveBeenCalledWith({
        birthDate: '2012-01-01', phoneNumber: '0912345678', schoolName: 'Trường mới',
    }));
});

test('retries the same photo submission without saving the account again', async () => {
    submitStudentAvatar.mockRejectedValueOnce({ code: 'functions/unavailable', message: 'Hãy thử gửi ảnh lại.' });
    const { container } = renderProfile();
    startEditing();
    fireEvent.change(screen.getByLabelText('Họ và tên hiển thị'), { target: { value: 'Tên mới' } });
    fireEvent.change(getMarkup(container, 'input[type="file"]'), {
        target: { files: [new File(['image'], 'portrait.jpg', { type: 'image/jpeg' })] },
    });
    fireEvent.click(await screen.findByRole('checkbox', { name: /Tôi xác nhận/ }));
    saveProfile();
    expect(await screen.findByRole('alert')).toHaveTextContent('Đã lưu thông tin tài khoản');
    saveProfile();

    await waitFor(() => expect(submitStudentAvatar).toHaveBeenCalledTimes(2));
    await screen.findByRole('button', { name: 'Chỉnh sửa thông tin' });
    expect(updateDoc).toHaveBeenCalledTimes(1);
    expect(saveStudentPersonalProfile).not.toHaveBeenCalled();
    expect(uploadStudentAvatar).toHaveBeenCalledTimes(1);
    expect(submitStudentAvatar.mock.calls).toEqual(Array(2).fill(['staged-portrait.jpg', true]));
    expect(changeOwnPassword).not.toHaveBeenCalled();
});

test('requires confirmation before saving a selected photo', async () => {
    const { container } = renderProfile();
    startEditing();
    fireEvent.change(getMarkup(container, 'input[type="file"]'), {
        target: { files: [new File(['image'], 'portrait.jpg', { type: 'image/jpeg' })] },
    });
    await screen.findByRole('checkbox', { name: /Tôi xác nhận/ });
    saveProfile();
    expect(await screen.findByText('Hãy xác nhận đây là ảnh của bạn.')).toBeVisible();
    expect(uploadStudentAvatar).not.toHaveBeenCalled();
});

test('keeps pending-photo status and hides the upload control while awaiting review', () => {
    renderProfile({ studentPhoto: { status: 'pending' } });
    expect(screen.getByText('Ảnh đang chờ duyệt')).toBeVisible();
    startEditing();
    const photo = screen.getByRole('region', { name: 'Ảnh đại diện' });
    expect(within(photo).getByRole('alert')).toHaveTextContent('Ảnh đang chờ duyệt');
    expect(within(photo).queryByRole('button', { name: /Chọn ảnh/ })).not.toBeInTheDocument();
});

test('staff can edit their contact fields, and turning off password changes clears the draft', async () => {
    renderProfile({ roles: ['teacher', 'student'], phoneNumber: '0912345678' });
    startEditing();
    expect(screen.queryByRole('region', { name: 'Thông tin học sinh' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Số điện thoại liên hệ')).toHaveValue('0912345678');
    expect(screen.getByRole('button', { name: /Chọn ảnh từ máy/ })).toBeVisible();

    enterPassword();
    const passwordToggle = screen.getByRole('checkbox', { name: 'Cập nhật mật khẩu cùng hồ sơ' });
    fireEvent.click(passwordToggle);
    fireEvent.click(passwordToggle);
    await waitFor(() => expect(screen.getByLabelText('Mật khẩu hiện tại')).toHaveValue(''));
    fireEvent.click(passwordToggle);
    fireEvent.change(screen.getByLabelText('Số điện thoại liên hệ'), { target: { value: '0913377556' } });
    saveProfile();

    await screen.findByRole('button', { name: 'Chỉnh sửa thông tin' });
    expect(updateDoc).toHaveBeenCalledWith('users/student-1', { phoneNumber: '0913377556' });
    expect(changeOwnPassword).not.toHaveBeenCalled();
});

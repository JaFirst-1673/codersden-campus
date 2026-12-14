import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { onSnapshot } from 'firebase/firestore';
import StudentSupportPage from './StudentSupportPage';

jest.mock('react-router-dom', () => {
    global.TextEncoder = require('util').TextEncoder;
    return jest.requireActual('react-router');
});
jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
    collection: jest.fn(), query: jest.fn(), where: jest.fn(), onSnapshot: jest.fn(),
}));
jest.mock('../services/firebase/scopedSubscription', () => ({ subscribeIn: () => () => {} }));
jest.mock('../hooks/useClassTeacherAvatars', () => () => ({}));
jest.mock('../services/firebase/supportResponse', () => ({
    countSupportWords: value => value.trim() ? value.trim().split(/\s+/).length : 0,
    MIN_SUPPORT_RESPONSE_WORDS: 10,
    sendSupportResponse: jest.fn(),
}));
jest.mock('../context/UserContext', () => {
    const allClasses = [{ key: 'room', className: 'Python', studentIds: ['student'] }];
    const userData = { auth: { uid: 'student' }, firestore: { displayName: 'Học viên mẫu' } };
    return { useAuth: () => ({ allClasses, userData, hasRole: role => [role].flat().includes('student') }) };
});

test('uses the same detail sections as staff with a read-only status and a learner reply', async () => {
    window.matchMedia = query => ({ matches: false, media: query, addListener: jest.fn(), removeListener: jest.fn() });
    onSnapshot.mockImplementation((_, next) => {
        next({ docs: [{ id: 'demo', data: () => ({
            caseId: 'CB-DEMO', studentId: 'student', caseType: 'academic_warning', status: 'new_request',
            responsibleName: 'Giáo viên mẫu', createdAt: new Date(),
            caseData: { topic: 'Bài tập Python', className: 'Python' },
            progressLogs: [{ id: 'reply', authorId: 'student', createdBy: 'Học viên mẫu',
                note: 'Em đã đọc phản hồi.', createdAt: new Date(), isStudentResponse: true }],
        }) }] });
        return () => {};
    });
    render(<MemoryRouter initialEntries={['/student-care?view=detail&caseId=demo']}><StudentSupportPage /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: /Cảnh báo học tập/ })).toBeVisible();
    const information = within(screen.getByRole('region', { name: 'Thông tin' }));
    expect(information.getByText('Giáo viên mẫu')).toBeVisible();
    expect(information.getByText('Bài tập Python')).toBeVisible();
    const journal = within(screen.getByRole('region', { name: /Nhật ký hỗ trợ/ }));
    expect(journal.getByText('Bạn')).toBeVisible();
    expect(journal.getByRole('textbox', { name: 'Phản hồi của bạn' })).toBeVisible();
    expect(screen.queryByRole('combobox', { name: /đổi trạng thái/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Danh sách' }));
    expect(screen.getByRole('button', { name: /Bài tập Python/ })).toBeVisible();
});

test('shows an error until the support list can be read again', async () => {
    window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
    onSnapshot.mockImplementationOnce((_, next, fail) => { fail(new Error('offline')); return () => {}; })
        .mockImplementationOnce((_, next) => { next({ docs: [] }); return () => {}; });
    render(<MemoryRouter initialEntries={['/student-care']}><StudentSupportPage /></MemoryRouter>);
    expect(await screen.findByText('Chưa tải được yêu cầu hỗ trợ')).toBeVisible();
    expect(screen.queryByText('Chưa có yêu cầu hỗ trợ')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Thử lại'));
    expect(await screen.findByText('Chưa có yêu cầu hỗ trợ')).toBeVisible();
});

import { fireEvent, render, screen, within } from '@testing-library/react';
import { onSnapshot } from 'firebase/firestore';
import CaseDetailPage from './CaseDetailPage';

jest.mock('react-router-dom', () => ({ useParams: () => ({ caseId: 'demo' }), useNavigate: () => jest.fn() }));
jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), onSnapshot: jest.fn() }));
jest.mock('../services/firebase/caseAssignment', () => ({ assignSupportCase: jest.fn(), CASE_STAFF_ROLES: ['admin'] }));
jest.mock('../context/UserContext', () => ({
    useAuth: () => ({
        hasRole: () => true,
        userData: { auth: { uid: 'teacher' } },
        allUsers: [
            { key: 'student', displayName: 'Học viên mẫu', personalEmail: 'student@example.com' },
            { key: 'teacher', displayName: 'Giáo viên mẫu' },
            { key: 'parent', role: 'parent', studentId: 'student', displayName: 'Phụ huynh mẫu' },
        ],
    }),
}));

test('keeps student details and reassignment in the information column next to the journal', async () => {
    onSnapshot.mockImplementation((_reference, next) => {
        next({ exists: () => true, id: 'demo', data: () => ({
            caseId: 'CB-DEMO', caseType: 'academic_warning', status: 'new_request',
            studentId: 'student', responsibleId: 'teacher',
            caseData: { topic: 'Chưa nộp bài thi' },
        }) });
        return jest.fn();
    });
    render(<CaseDetailPage />);

    const info = within(await screen.findByRole('region', { name: 'Thông tin' }));
    ['Học viên mẫu', 'student@example.com', 'Phụ huynh mẫu', 'Giáo viên mẫu (bạn)', 'Chưa nộp bài thi']
        .forEach(text => expect(info.getByText(text)).toBeInTheDocument());
    const journal = within(screen.getByRole('region', { name: /Nhật ký hỗ trợ/ }));
    expect(journal.getByRole('textbox', { name: /Thêm ghi chú/ })).toBeInTheDocument();
    fireEvent.click(info.getByRole('button', { name: /Chuyển giao/ }));
    expect(await screen.findByRole('dialog', { name: 'Chuyển giao hồ sơ' })).toBeInTheDocument();
});

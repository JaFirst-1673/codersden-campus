import { fireEvent, render, screen, within } from '@testing-library/react';
import { getDocs, onSnapshot } from 'firebase/firestore';
import RiskAnalysisPage from './RiskAnalysisPage';

jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
    collection: (_db, name) => name, getDocs: jest.fn(), query: jest.fn(), where: jest.fn(), onSnapshot: jest.fn(),
}));
jest.mock('react-router-dom', () => ({
    Link: ({ to, children }) => <a href={to}>{children}</a>, useNavigate: () => jest.fn(),
}));
jest.mock('../context/UserContext', () => {
    const allUsers = [
        { key: 'an', displayName: 'Học viên An', role: 'student' },
        { key: 'binh', displayName: 'Học viên Bình', role: 'student' },
    ];
    const allClasses = [{ key: 'class-a', className: 'Lớp A', studentIds: ['an', 'binh'] }];
    return { useAuth: () => ({ hasRole: () => true, allUsers, allClasses }) };
});
jest.mock('../components/EducationMail', () => ({
    EducationMailDialog: ({ kind, resourceId, initialStudentId }) => (
        <div role="dialog" data-kind={kind} data-resource={resourceId}>{initialStudentId}</div>
    ),
}));

beforeAll(() => {
    window.matchMedia = query => ({
        matches: false, media: query, addListener: jest.fn(), removeListener: jest.fn(),
    });
});

test('severity tabs filter students and the row action opens the warning for that student', async () => {
    getDocs.mockImplementation(async collection => ({ docs: collection === 'lessons' ? [{
        id: 'lesson',
        data: () => ({
            classId: 'class-a', date: '2000-01-01',
            studentAttendance: { an: 'absent', binh: 'present' }, studentScores: { an: 5, binh: 8 },
        }),
    }] : [] }));
    onSnapshot.mockImplementation((_query, next) => { next({ docs: [] }); return jest.fn(); });
    render(<RiskAnalysisPage />);
    const table = await screen.findByRole('table');
    expect(await within(table).findByText('Học viên An')).toBeInTheDocument();
    expect(within(table).getByText('Học viên Bình')).toBeInTheDocument();
    const tabs = within(screen.getByRole('group', { name: 'Mức độ cần hỗ trợ' }));
    const highRisk = tabs.getByRole('button', { name: /Nguy cơ cao/ });
    fireEvent.click(highRisk);
    expect(highRisk).toHaveAttribute('aria-pressed', 'true');
    expect(within(table).queryByText('Học viên Bình')).not.toBeInTheDocument();
    fireEvent.click(within(table).getByRole('button', { name: 'Gửi email cảnh báo cho Học viên An' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('data-kind', 'riskWarning');
    expect(dialog).toHaveAttribute('data-resource', 'an');
    expect(dialog).toHaveTextContent('an');
});

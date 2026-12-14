import { render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { useAuth } from './context/UserContext';
import App from './App';

// CRA's Jest resolver cannot load the router's "react-router/dom" export.
jest.mock('react-router-dom', () => {
  global.TextEncoder = require('util').TextEncoder;
  return jest.requireActual('react-router');
});
jest.mock('./context/UserContext', () => ({ useAuth: jest.fn() }));
jest.mock('./context/ClassContext', () => ({ ClassProvider: ({ children }) => children }));
jest.mock('./context/ExamContext', () => ({ ExamProvider: ({ children }) => children }));
jest.mock('./layouts/MainLayout', () => {
  const { Outlet } = require('react-router-dom');
  return () => <Outlet />;
});
jest.mock('./pages/GradebookPage', () => () => <h1>Sổ điểm</h1>);
jest.mock('./firebaseAuth', () => ({ auth: {} }));

beforeEach(() => {
  window.matchMedia = query => ({
    matches: false,
    media: query,
    addListener: jest.fn(),
    removeListener: jest.fn(),
  });
});

function CurrentLocation() {
  const { pathname, state } = useLocation();
  return <output aria-label="Đường dẫn hiện tại">{pathname} {state?.from}</output>;
}

test('shows the branded sign-in form and retains a protected deep link', async () => {
  useAuth.mockReturnValue({ loading: false, userData: null });
  render(
    <MemoryRouter initialEntries={['/exams?view=grid']}>
      <App />
      <CurrentLocation />
    </MemoryRouter>
  );

  expect(await screen.findByRole('heading', { name: 'Learn · Build · Innovate' })).toBeVisible();
  expect(screen.getByRole('link', { name: /Đến phần đăng nhập/ })).toHaveAttribute('href', '#login-card');
  expect(screen.getByRole('textbox', { name: 'Email đăng nhập' })).toBeVisible();
  expect(screen.getByLabelText('Đường dẫn hiện tại')).toHaveTextContent('/login /exams?view=grid');
});

jest.mock('./pages/PrivacyPage', () => ({ required }) => (
  <h1>{required ? 'Phải xác nhận quyền riêng tư' : 'Quyền riêng tư'}</h1>
));

test('gates a protected deep link for existing accounts missing the current consent', async () => {
  useAuth.mockReturnValue({ loading: false, userData: { auth: { uid: 'existing' } }, privacyAccepted: false });
  render(<MemoryRouter initialEntries={['/exams?view=grid']}><App /><CurrentLocation /></MemoryRouter>);
  expect(await screen.findByRole('heading', { name: 'Phải xác nhận quyền riêng tư' })).toBeVisible();
  expect(screen.getByLabelText('Đường dẫn hiện tại')).toHaveTextContent('/exams');
});

test('restores an authenticated teacher route after session loading', async () => {
  const session = {
    loading: false, userData: { auth: { uid: 'teacher-test' }, firestore: { role: 'teacher' } },
    privacyAccepted: true, currentRoles: ['teacher'], allClasses: [],
  };
  useAuth.mockReturnValue({ loading: true });
  const view = () => <MemoryRouter initialEntries={['/gradebook']}><App /><CurrentLocation /></MemoryRouter>;
  const { rerender } = render(view());
  expect(screen.getByText(/Đang khôi phục phiên/)).toBeVisible();
  useAuth.mockReturnValue(session);
  rerender(view());
  expect(await screen.findByRole('heading', { name: 'Sổ điểm' })).toBeVisible();
  expect(screen.getByLabelText('Đường dẫn hiện tại')).toHaveTextContent('/gradebook');
});

test.each(['/login', '/gradebook'])('offers recovery in place at %s when session restoration fails', async path => {
  const retrySession = jest.fn();
  useAuth.mockReturnValue({ loading: false, userData: null, sessionError: 'timeout', retrySession });
  render(<MemoryRouter initialEntries={[path]}><App /><CurrentLocation /></MemoryRouter>);
  const retry = await screen.findByRole('button', { name: 'Thử lại' });
  expect(screen.getByLabelText('Đường dẫn hiện tại')).toHaveTextContent(path);
  expect(screen.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
  retry.click();
  expect(retrySession).toHaveBeenCalledTimes(1);
});

jest.mock('./components/SupportResponseGate', () => ({ children }) => children);
jest.mock('./pages/StudentDashboard', () => () => <h1>Student dashboard</h1>);
jest.mock('./pages/PCAPPracticePage', () => () => <h1>Practice</h1>);

test.each([true, false])('keeps the practice URL until confirmed classes arrive (eligible=%s)', async eligible => {
  const session = {
    userData: { auth: { uid: 'a' }, firestore: {
      role: 'student', studentProfileComplete: true, studentProfileVersion: 2, studentPhoto: { status: 'pending' },
    } },
    privacyAccepted: true, currentRoles: ['student'], loading: false, allClasses: [],
    learnerClassesLoading: true, retryClasses: jest.fn(),
  };
  const view = () => <MemoryRouter initialEntries={['/pcap-practice']}><App /><CurrentLocation /></MemoryRouter>;
  useAuth.mockReturnValue(session);
  const { rerender } = render(view());
  expect(await screen.findByText('Đang tải...')).toBeVisible();
  useAuth.mockReturnValue({ ...session, classLoadError: true });
  rerender(view());
  (await screen.findByRole('button', { name: 'Thử lại' })).click();
  expect(session.retryClasses).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Đường dẫn hiện tại')).toHaveTextContent('/pcap-practice');
  useAuth.mockReturnValue({ ...session, learnerClassesLoading: false, allClasses: eligible ? [{ type: 'pathway' }] : [] });
  rerender(view());
  expect(await screen.findByText(eligible ? 'Practice' : 'Student dashboard')).toBeVisible();
  expect(screen.getByLabelText('Đường dẫn hiện tại')).toHaveTextContent(eligible ? '/pcap-practice' : '/student-dashboard');
});

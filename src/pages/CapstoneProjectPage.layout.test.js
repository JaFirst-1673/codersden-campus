import { getMarkup, queryMarkup } from '../testUtils/markup';
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { getDoc, onSnapshot, updateDoc, where } from 'firebase/firestore';
import CapstoneProjectPage from './CapstoneProjectPage';
import { useAuth } from '../context/UserContext';

// Full Ant Design workflows can exceed the default 5 s on a busy build host.
jest.setTimeout(15000);

jest.mock('react-router-dom', () => {
  global.TextEncoder = require('util').TextEncoder;
  return jest.requireActual('react-router');
});
jest.mock('../firebaseConfig', () => ({ db: {}, storage: {} }));
jest.mock('firebase/functions', () => ({
  getFunctions: jest.fn(),
  httpsCallable: (_, name) => async () => {
    if (name === 'readCapstoneTeamProfiles') return { data: [] };
    if (name === 'weeklyProgress') return { data: { reports: [] } };
    throw new Error('Unexpected callable ' + name);
  },
}));
jest.mock('../utils/aiProvider', () => ({ callClaude: jest.fn() }));
jest.mock('../components/ProtectedPdf/ProtectedPdfViewer', () => () => null);
jest.mock('../components/ProtectedPdf/PdfPromptField', () => () => null);
jest.mock('@react-pdf/renderer', () => ({ PDFDownloadLink: () => null, StyleSheet: { create: value => value } }));
jest.mock('../components/WeeklyProgressPDFDocument', () => () => null);
jest.mock('firebase/firestore', () => ({
  collection: (_, name) => name, query: name => name, where: jest.fn(),
  doc: (_, name, id) => `${name}/${id}`, getDoc: jest.fn(), onSnapshot: jest.fn(), updateDoc: jest.fn(),
}));
jest.mock('../context/UserContext', () => {
  const auth = {
    userData: { auth: { uid: 'teacher' } },
    allUsers: [{ key: 'an', displayName: 'An' }, { key: 'binh', displayName: 'Bình' }],
    allClasses: [{ key: 'class', className: 'Lớp Django', teacherId: 'teacher', studentIds: ['an', 'binh'] }],
    hasRole: roles => (Array.isArray(roles) ? roles : [roles]).includes('teacher'),
  };
  return { useAuth: () => auth };
});

beforeEach(() => {
  localStorage.clear();
  updateDoc.mockReset().mockResolvedValue();
  window.matchMedia = query => ({ matches: false, media: query, addListener: jest.fn(), removeListener: jest.fn() });
  getDoc.mockResolvedValue({ exists: () => true, data: () => ({ studentIds: ['an', 'binh'] }) });
  const project = { classId: 'class', hocPhan: 2, title: 'Đồ án mẫu', description: `<!doctype html>
    <html><head><style>body { margin-top: 300px; }</style></head>
    <body>

      <h2>I. Tổng quan đồ án</h2>
      <p>Viết ứng dụng Django</p>
      <table><tbody><tr><th scope="row">Quy mô nhóm</th><td>2 thành viên</td></tr></tbody></table>
      <ol><li>Lập kế hoạch</li></ol>
    </body></html>`,
    type: 'GROUP', groups: [{ name: 'Nhóm Web', leaderId: 'an', memberIds: ['an', 'binh'] }],
    gradingModes: ['teacher'], requiresWeeklyProgress: true, weeklyProgressCount: 2,
    deadline: '2026-12-06T10:00:00.000Z', assignedTopics: { an: { title: 'API Django', description: 'Làm API' } } };
  onSnapshot.mockImplementation((name, next) => {
    const rows = name === 'capstone_projects' ? [['project', project], ['other-module', { ...project, hocPhan: 3, title: 'Đồ án học phần 3', status: 'completed' }]]
      : name === 'capstone_projects/other-module' ? null
      : name === 'capstone_submissions' ? [['work', { projectName: 'Web', memberIds: ['an', 'binh'], teacherScoreTotal: 0 }]]
        : [];
    if (!rows) next({ id: 'other-module', data: () => ({ ...project, hocPhan: 3, title: 'Đồ án học phần 3', status: 'completed' }) });
    else next({ docs: rows.map(([id, data]) => ({ id, data: () => data })) });
    return jest.fn();
  });
});

function openProject() {
  return render(<MemoryRouter initialEntries={['/projects?classId=class&hocPhan=2']}><CapstoneProjectPage /></MemoryRouter>);
}

test('opens grading first and lets a teacher jump to weekly progress and group configuration', async () => {
  openProject();
  const submissions = await screen.findByRole('region', { name: 'Bài nộp và chấm điểm' });
  expect(within(submissions).getByText('Nhóm Web')).toBeVisible();
  expect(within(submissions).getByText('0.00')).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Tiến độ tuần' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Tiến độ tuần' }));
  expect(await screen.findByRole('region', { name: 'Tiến độ tuần' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Tuần 1 · Nhóm Web' })).toBeDisabled();
  fireEvent.click(screen.getByRole('tab', { name: 'Đề bài & phân nhóm' }));
  expect(await screen.findByText('Viết ứng dụng Django')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /Sửa phân nhóm/ }));
  expect(await screen.findByRole('tab', { name: /Quản lý Nhóm/, selected: true })).toBeVisible();
});

test('editing only the brief leaves saved groups and topics intact even if their tabs were not opened', async () => {
  openProject();
  fireEvent.click(await screen.findByRole('button', { name: /Cấu hình/ }));
  expect(await screen.findByText('Viết ứng dụng Django')).toBeVisible();
  fireEvent.change(screen.getByRole('textbox', { name: 'Tên đồ án' }), { target: { value: 'Đề mới' } });
  fireEvent.click(screen.getByRole('button', { name: /Lưu thiết lập/ }));
  await waitFor(() => expect(updateDoc).toHaveBeenCalledTimes(1));
  const [, patch] = updateDoc.mock.calls[0];
  expect(patch).toMatchObject({ title: 'Đề mới', gradingModes: ['teacher'], deadline: '2026-12-06T10:00:00.000Z' });
  expect(patch).not.toHaveProperty('groups');
  expect(patch).not.toHaveProperty('assignedTopics');
});

test('renders saved HTML briefs with the same formatting in the project and in preview', async () => {
  openProject();
  fireEvent.click(await screen.findByRole('tab', { name: 'Đề bài & phân nhóm' }));
  const title = await screen.findByRole('heading', { name: 'I. Tổng quan đồ án' });
  const brief = getMarkup(document, '.cp-brief-document');
  expect(brief).toContainElement(title);
  expect(within(brief).getByRole('rowheader', { name: 'Quy mô nhóm' })).toBeVisible();
  expect(within(brief).getByRole('listitem')).toHaveTextContent('Lập kế hoạch');
  expect(queryMarkup(brief, 'style')).toBeNull();
  const published = brief.innerHTML;
  fireEvent.click(screen.getByRole('button', { name: /Sửa đề/ }));
  fireEvent.click(await screen.findByRole('radio', { name: 'Xem trước' }));
  const previewTitle = await screen.findByRole('heading', { name: 'I. Tổng quan đồ án' });
  const preview = getMarkup(document, '.cp-brief-document');
  expect(preview).toContainElement(previewTitle);
  expect(preview.innerHTML).toBe(published);
});

test('saves edits across tabs in one request and preserves deliberate removal of all groups', async () => {
  openProject();
  fireEvent.click(await screen.findByRole('button', { name: /Cấu hình/ }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Tên đồ án' }), { target: { value: 'Đề và nhóm mới' } });
  fireEvent.click(screen.getByRole('tab', { name: 'Quản lý Nhóm' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Xóa nhóm 1' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Đề tài riêng' }));
  fireEvent.change(await screen.findByRole('textbox', { name: 'Tên đề tài' }), { target: { value: 'API mới' } });
  expect(updateDoc).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: /Lưu thiết lập/ }));
  await waitFor(() => expect(updateDoc).toHaveBeenCalledTimes(1));
  expect(updateDoc).toHaveBeenCalledWith('capstone_projects/project', expect.objectContaining({
    title: 'Đề và nhóm mới', groups: [], assignedTopics: { an: { title: 'API mới', description: 'Làm API' } },
  }));
}, 20000);

test.each(['teacher', 'student'])('lists projects across modules for a %s before choosing a module', async role => {
  const auth = useAuth();
  const original = { ...auth };
  if (role === 'student') {
    auth.userData = { auth: { uid: 'an' } };
    auth.hasRole = roles => (Array.isArray(roles) ? roles : [roles]).includes('student');
  }
  try {
    const { unmount: pageUnmount } = render(<MemoryRouter initialEntries={['/projects?classId=class']}><CapstoneProjectPage /></MemoryRouter>);
    const list = await screen.findByRole('table', { name: 'Danh sách đồ án' });
    expect(within(list).getByText('Đồ án mẫu')).toBeVisible();
    expect(within(list).getByText('Đồ án học phần 3')).toBeVisible();
    expect(where).toHaveBeenCalledWith('classId', '==', 'class');
    expect(Boolean(screen.queryByRole('button', { name: 'Tạo đồ án' }))).toBe(role === 'teacher');
    fireEvent.change(screen.getByRole('combobox', { name: 'Học phần' }), { target: { value: '3' } });
    expect(within(list).queryByText('Đồ án mẫu')).not.toBeInTheDocument();
    fireEvent.click(within(list).getByRole('link', { name: 'Xem đồ án Đồ án học phần 3' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Danh sách đồ án' }));
    expect(await screen.findByText('Đồ án học phần 3')).toBeVisible();
    expect(screen.queryByText('Đồ án mẫu')).not.toBeInTheDocument();
    pageUnmount();
    const { unmount: reopenedUnmount } = render(<MemoryRouter initialEntries={['/projects']}><CapstoneProjectPage /></MemoryRouter>);
    const remembered = await screen.findByRole('table', { name: 'Danh sách đồ án' });
    expect(within(remembered).getByText('Đồ án học phần 3')).toBeVisible();
    expect(within(remembered).queryByText('Đồ án mẫu')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
    expect(within(remembered).getByText('Đồ án mẫu')).toBeVisible();
    reopenedUnmount();
    render(<MemoryRouter initialEntries={['/projects']}><CapstoneProjectPage /></MemoryRouter>);
    expect(await screen.findByText('Đồ án mẫu')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Xóa bộ lọc' })).not.toBeInTheDocument();
  } finally {
    Object.assign(auth, original);
  }
});

test('teacher can allow all members to update without rewriting the groups', async () => {
  openProject();
  fireEvent.click(await screen.findByRole('button', { name: /Cấu hình/ }));
  fireEvent.click(await screen.findByRole('tab', { name: /Nộp bài & chấm điểm/ }));
  expect(await screen.findByRole('radio', {name:/Ai cũng có thể nộp lần đầu/})).toBeChecked();
  fireEvent.click(screen.getByRole('radio', {name:/Mọi thành viên được nộp và cập nhật/}));
  fireEvent.click(screen.getByRole('button', { name: /Lưu thiết lập/ }));
  await waitFor(() => expect(updateDoc).toHaveBeenCalledTimes(1));
  const [, patch] = updateDoc.mock.calls[0];
  expect(patch.groupSubmissionPolicy).toBe('all');
  expect(patch).not.toHaveProperty('groups');
});

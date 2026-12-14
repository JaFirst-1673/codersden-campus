import { fireEvent, render, screen, within } from '@testing-library/react';
import { Link, MemoryRouter, useLocation } from 'react-router-dom';
import AdminSidebar from './AdminSidebar';
import { adminGroupFor, adminGroups, adminPages } from './adminNavigation';

jest.mock('react-router-dom', () => {
    global.TextEncoder = require('util').TextEncoder;
    return jest.requireActual('react-router');
});

test('all workspace pages appear once in the admin navigation', () => {
  const menuPaths = ['/dashboard', ...adminGroups.flatMap(group => group.paths)];
  expect(new Set(menuPaths).size).toBe(menuPaths.length);
  expect([...menuPaths].sort()).toEqual(Object.keys(adminPages).sort());
  expect(adminGroupFor('/dashboard')).toBeUndefined();
  expect(adminGroupFor('/class-follow-up')?.id).toBe('support');
});

test('related links point to distinct admin pages', () => {
  for (const [path, page] of Object.entries(adminPages)) {
    expect(new Set(page.related).size).toBe(page.related.length);
    for (const relatedPath of page.related) {
      expect(relatedPath).not.toBe(path);
      expect(adminPages[relatedPath]).toBeDefined();
    }
  }
});

test('keeps each admin menu group in place across routes, filters and remounts', () => {
    window.sessionStorage.clear();
    function Workspace() {
        const { pathname } = useLocation();
        return <>
            <AdminSidebar route={pathname} icons={{}} />
            <Link to="/users?role=student">Lọc tài khoản</Link>
            <Link to="/exams">Mở bài thi</Link>
        </>;
    }
    function openWorkspace(path) {
        return render(<MemoryRouter initialEntries={[path]}><Workspace /></MemoryRouter>);
    }
    const group = name => within(screen.getByRole('navigation', { name: 'Điều hướng quản trị' }))
        .getByRole('button', { name });
    const { unmount } = openWorkspace('/users');
    expect(screen.getByRole('link', { name: 'Trang chủ' })).toHaveAttribute('href', '/dashboard');
    expect(group('Hệ thống')).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(group('Giảng dạy'));
    fireEvent.click(screen.getByRole('link', { name: 'Buổi học' }));
    expect(group('Giảng dạy')).toHaveAttribute('aria-expanded', 'true');
    expect(group('Hệ thống')).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(group('Hệ thống'));
    fireEvent.click(screen.getByRole('link', { name: 'Lọc tài khoản' }));
    expect(group('Hệ thống')).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByRole('link', { name: 'Mở bài thi' }));
    expect(group('Kiểm tra và đánh giá')).toHaveAttribute('aria-expanded', 'true');
    expect(group('Giảng dạy')).toHaveAttribute('aria-expanded', 'true');

    unmount();
    openWorkspace('/users?role=student');
    expect(group('Hệ thống')).toHaveAttribute('aria-expanded', 'false');
    expect(group('Giảng dạy')).toHaveAttribute('aria-expanded', 'true');
    expect(group('Kiểm tra và đánh giá')).toHaveAttribute('aria-expanded', 'true');
});

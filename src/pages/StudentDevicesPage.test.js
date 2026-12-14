import React from 'react';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { App } from 'antd';
import { onSnapshot } from 'firebase/firestore';
import { decideDevice } from '../services/firebase/studentDevices';
import StudentDevicesPage from './StudentDevicesPage';
jest.mock('react-router-dom', () => ({ Navigate: () => null }));

jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({ collection: jest.fn(), onSnapshot: jest.fn() }));
jest.mock('../services/firebase/studentDevices', () => ({ decideDevice: jest.fn() }));
jest.mock('../context/UserContext', () => ({
    useAuth: () => ({ hasRole: () => true, allUsers: [
        { key: 'student', role: 'student', displayName: 'Học sinh A' },
        { key: 'teacher', role: 'teacher', displayName: 'Giáo viên B' },
    ] }),
}));

test('admin checks a device code and confirms the exact pending request', async () => {
    window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
    const device = { id: 'abcd1234ff', label: 'Chrome · Windows', status: 'pending', requestId: 'req' };
    const record = { active: 'initial', devices: [device] };
    onSnapshot.mockImplementation((ref, options, notify) => {
        notify({ metadata: {}, docs: [{ id: 'student', data: () => record }] });
        return jest.fn();
    });
    render(<App><StudentDevicesPage /></App>);
    expect(screen.queryByText('Giáo viên B')).toBeNull();
    expect(screen.getByText('ABCD1234')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Chuyển máy'));
    expect(decideDevice).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByText('Duyệt đổi máy'));
    await waitFor(() => expect(decideDevice).toHaveBeenCalledWith('approve',
        expect.objectContaining({ uid: 'student', active: 'initial' }), device));
});

function mountDevices(cache = false) {
    window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
    const devices = [
        { id: 'dcba4321', label: 'Chrome', status: 'pending', requestId: 'new' },
        { id: 'bbbb1234', label: 'Firefox', status: 'replaced' },
    ];
    let emit;
    onSnapshot.mockImplementation((ref, options, notify) => {
        emit = (fromCache, active = 'old') => notify({ metadata: { fromCache },
            docs: [{ id: 'student', data: () => ({ active, devices }) }] });
        emit(cache);
        return jest.fn();
    });
    render(<App><StudentDevicesPage /></App>);
    return (...args) => act(() => emit(...args));
}

test('changing the active browser invalidates the open confirmation', async () => {
    const emit = mountDevices();
    fireEvent.click(screen.getByText('Chuyển máy'));
    await screen.findByText('Duyệt đổi máy');
    emit(false, 'different');
    expect(screen.queryByText('Duyệt đổi máy')).toBeNull();
    expect(decideDevice).not.toHaveBeenCalled();
});

test('stale data disables decisions until a confirmed snapshot arrives', () => {
    const emit = mountDevices();
    const action = label => screen.getByText(label).closest('button');
    emit(true);
    expect(action('Chuyển máy')).toBeDisabled();
    expect(action('Từ chối')).toBeDisabled();
    emit(false);
    expect(action('Chuyển máy')).toBeEnabled();
    fireEvent(window, new Event('offline'));
    expect(action('Chuyển máy')).toBeDisabled();
});

test('cache-only startup times out and retry recovers with live data', () => {
    jest.useFakeTimers();
    try {
        const emit = mountDevices(true);
        act(() => { jest.advanceTimersByTime(10000); });
        fireEvent.click(screen.getByText('Thử lại'));
        expect(onSnapshot).toHaveBeenCalledTimes(2);
        emit(false);
        expect(screen.getByText('DCBA4321')).toBeInTheDocument();
    } finally {
        jest.useRealTimers();
    }
});

test('a code search reveals the replaced device without expanding history', () => {
    mountDevices();
    expect(screen.queryByText('BBBB1234')).toBeNull();
    fireEvent.change(screen.getByLabelText('Tìm học sinh'), { target: { value: 'bbbb1234' } });
    expect(screen.getByText('BBBB1234')).toBeInTheDocument();
    expect(screen.getByText('Đã thay thế')).toBeInTheDocument();
});

test('expired requests disappear from decisions, live work blocks approval and history remains readable', () => {
    window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
    const record = { active: 'a', devices: [
        { id: 'a', status: 'approved', label: 'Chrome' },
        { id: 'b', status: 'pending', label: 'Edge', expiresAt: Date.now() - 1 },
        { id: 'c', status: 'pending', label: 'Safari', expiresAt: Date.now() + 100000 },
    ], activity: [{ at: Date.now(), mode: 'exam' }],
    events: [{ at: Date.now(), type: 'linked', label: 'Chrome', code: 'a' }] };
    onSnapshot.mockImplementation((ref, options, notify) => {
        notify({ metadata: {}, docs: [{ id: 'student', data: () => record }] });
        return jest.fn();
    });
    render(<App><StudentDevicesPage /></App>);
    expect(screen.getByText('Chuyển máy').closest('button')).toBeDisabled();
    expect(screen.getByText('Từ chối').closest('button')).toBeEnabled();
    fireEvent.click(screen.getByLabelText(/Lịch sử thiết bị/));
    expect(screen.getByText('Hết hạn')).toBeInTheDocument();
    expect(screen.getByText(/Liên kết lần đầu/)).toBeInTheDocument();
});

test('adding a browser requires explicit confirmation and keeps the original browser', async () => {
    mountDevices();
    fireEvent.click(screen.getByText('Duyệt thêm trình duyệt'));
    expect(await screen.findByText(/Web không xác minh/)).toBeInTheDocument();
    expect(decideDevice).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Xác nhận thêm'));
    await waitFor(() => expect(decideDevice).toHaveBeenCalledWith('addBrowser',
        expect.objectContaining({ uid: 'student' }), expect.objectContaining({requestId:'new'})));
});

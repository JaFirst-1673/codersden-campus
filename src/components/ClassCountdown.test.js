import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import ClassCountdown from './ClassCountdown';
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
test('countdown uses deadline, reading does not reset or hide active timer; expiry does not submit', () => {
    const ack = jest.fn(), now = Date.now();
    const m = { id: 'c', kind: 'countdown', sentAt: now, endsAt: now + 60000, text: 'Kiểm tra đáp án' };
    const { rerender, unmount } = render(<ClassCountdown inbox={{ messages: [m], acknowledge: ack }} />);
    expect(screen.getByText(/1:00/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Tôi đã đọc')); expect(ack).toHaveBeenCalledWith('c');
    rerender(<ClassCountdown inbox={{ messages: [{ ...m, readAt: now }], acknowledge: ack }} />);
    act(() => jest.advanceTimersByTime(30000)); expect(screen.getByText(/0:30/)).toBeInTheDocument();
    act(() => jest.advanceTimersByTime(30000)); expect(screen.queryByText(/Kiểm tra đáp án/)).toBeNull();
    expect(ack).toHaveBeenCalledTimes(1);
    unmount(); expect(jest.getTimerCount()).toBe(0);
});
test('latest announcement replaces the older timer and server clock offset handles client skew', () => {
    const now = Date.now();
    render(<ClassCountdown inbox={{ serverNow: now - 100000, fetchedAt: now, messages: [
        { id: 'old', kind: 'countdown', sentAt: 1, endsAt: now + 10000, text: 'Cũ' },
        { id: 'new', kind: 'countdown', sentAt: 2, endsAt: now - 40000, text: 'Mới', readAt: 1 },
    ] }} />);
    expect(screen.getByText(/1:00.*Mới/)).toBeInTheDocument(); expect(screen.queryByText(/Cũ/)).toBeNull();
});

import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import AutoScan from './AutoScan';
function Harness({ suspended = false, ids = ['a','b'] }) {
    const [current, setCurrent] = useState(null), [running, setRunning] = useState(false);
    return <><span data-testid="current">{current}</span><AutoScan ids={ids} currentId={current} running={running} setRunning={setRunning} onSelect={setCurrent} suspended={suspended} /></>;
}
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
test('scan starts immediately, rotates at selected interval, pauses for dialogs and stops without changing current screen', () => {
    const { rerender, unmount } = render(<Harness />);
    fireEvent.change(screen.getByLabelText('Thời gian mỗi màn hình'), { target: { value: '10' } });
    fireEvent.click(screen.getByText('Bắt đầu quét')); expect(screen.getByTestId('current')).toHaveTextContent('a');
    act(() => jest.advanceTimersByTime(10000)); expect(screen.getByTestId('current')).toHaveTextContent('b');
    rerender(<Harness suspended />);
    act(() => jest.advanceTimersByTime(30000)); expect(screen.getByTestId('current')).toHaveTextContent('b');
    rerender(<Harness />);
    act(() => jest.advanceTimersByTime(10000)); expect(screen.getByTestId('current')).toHaveTextContent('a');
    fireEvent.click(screen.getByText('Dừng tại học sinh này'));
    act(() => jest.advanceTimersByTime(30000)); expect(screen.getByTestId('current')).toHaveTextContent('a');
    unmount(); expect(jest.getTimerCount()).toBe(0);
});
test('empty filtered list stops scanning safely', () => {
    const { rerender } = render(<Harness />);
    fireEvent.click(screen.getByText('Bắt đầu quét'));
    rerender(<Harness ids={[]} />);
    expect(screen.getByText('Bắt đầu quét')).toBeDisabled();
});

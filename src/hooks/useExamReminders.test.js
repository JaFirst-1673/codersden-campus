import { act, renderHook } from '@testing-library/react';
import useExamReminders from './useExamReminders';
import { useLearnerWork, useLearnerIdentity } from './useLearnerStudy';
import useLessonTime from './useLessonTime';

jest.mock('./useLearnerStudy', () => ({ useLearnerWork: jest.fn(), useLearnerIdentity: jest.fn() }));

beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(10000);
    localStorage.clear();
    useLearnerIdentity.mockReturnValue({ studentId: 'A' });
    useLearnerWork.mockReturnValue({ items: [{ key: 'math', opensAt: 86411000, closesAt: 86511000 }], results: new Map() });
});
afterEach(() => { jest.useRealTimers(); localStorage.clear(); });

test('enters the reminder window without reloading, persists read state, expires at opening', () => {
    const { result, rerender } = renderHook(useExamReminders);
    expect(result.current.visible).toHaveLength(0);
    act(() => jest.advanceTimersByTime(1000));
    expect(result.current.visible).toHaveLength(1);
    act(() => result.current.mark(result.current.visible[0], 'read'));
    expect(result.current.visible[0].isRead).toBe(true);
    useLearnerIdentity.mockReturnValue({ studentId: 'B' });
    rerender();
    expect(result.current.visible[0].isRead).toBe(false);
    act(() => jest.advanceTimersByTime(86400000));
    expect(result.current.visible).toHaveLength(0);
});
test('deleted reminders stay hidden and rescheduling creates one new reminder', () => {
    jest.setSystemTime(12000);
    const { result, unmount } = renderHook(useExamReminders);
    act(() => result.current.mark(result.current.visible[0], 'hidden'));
    unmount();
    const next = renderHook(useExamReminders);
    expect(next.result.current.visible).toHaveLength(0);
    useLearnerWork.mockReturnValue({ items: [{ key: 'math', opensAt: 80000000, closesAt: 86511000 }], results: new Map() });
    next.rerender();
    expect(next.result.current.visible).toHaveLength(1);
});
test('lesson time refreshes at the next minute and on focus', () => {
    const { result } = renderHook(useLessonTime);
    act(() => jest.advanceTimersByTime(50000));
    expect(result.current).toBe(60000);
    jest.setSystemTime(92100);
    act(() => window.dispatchEvent(new Event('focus')));
    expect(result.current).toBe(92100);
});

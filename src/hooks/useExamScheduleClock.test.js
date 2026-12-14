import { act, renderHook } from '@testing-library/react';
import useExamScheduleClock from './useExamScheduleClock';
import { assignmentStatus, examStatus } from '../utils/learnerWorkStatus';

test('expires a returned assignment immediately after its updated personal deadline', () => {
    jest.useFakeTimers();
    try {
        const now = Date.now();
        const work = [{ key: 'a', opensAt: now - 5000, closesAt: now - 1000 }];
        const resultAt = ms => new Map([['a', { status: 'returned', resubmitBy: now + ms }]]);
        const { result, rerender } = renderHook(submissions => {
            const time = useExamScheduleClock(work, submissions);
            return assignmentStatus(work[0], submissions.get('a'), time);
        }, { initialProps: resultAt(2000) });
        rerender(resultAt(3000));
        act(() => jest.advanceTimersByTime(3000));
        expect(result.current).toBe('returned');
        act(() => jest.advanceTimersByTime(1));
        expect(result.current).toBe('returnExpired');
    } finally {
        jest.useRealTimers();
    }
});

test('updates practice exams at opening and closing without a data refresh', () => {
    jest.useFakeTimers();
    try {
        const now = Date.now();
        const work = [{ key: 'exam', opensAt: now + 1000, closesAt: now + 3000 }];
        const { result } = renderHook(() => examStatus(work[0], undefined, false, useExamScheduleClock(work)));
        expect(result.current).toBe('upcoming');
        act(() => jest.advanceTimersByTime(1000));
        expect(result.current).toBe('ready');
        act(() => jest.advanceTimersByTime(2000));
        expect(result.current).toBe('closed');
    } finally {
        jest.useRealTimers();
    }
});

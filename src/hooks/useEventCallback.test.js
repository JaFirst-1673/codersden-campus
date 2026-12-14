import { renderHook } from '@testing-library/react';
import useEventCallback from './useEventCallback';

test('a scheduled handler reads the latest answers without replacing the timer callback', () => {
  const { result, rerender } = renderHook(
    answers => useEventCallback(reason => ({ answers, reason })),
    { initialProps: ['A'] }
  );
  const onDeadline = result.current;
  rerender(['B', 'C']);
  expect(result.current).toBe(onDeadline);
  expect(onDeadline('timeout')).toEqual({ answers: ['B', 'C'], reason: 'timeout' });
});

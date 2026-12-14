import { useCallback, useLayoutEffect, useRef } from 'react';

// Timers and subscriptions should invoke the latest committed handler without
// restarting when a form field, answer or countdown changes.
export default function useEventCallback(handler) {
  const latest = useRef(handler);
  useLayoutEffect(() => { latest.current = handler; }, [handler]);
  return useCallback((...args) => latest.current(...args), []);
}

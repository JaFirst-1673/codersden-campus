import { act, renderHook } from '@testing-library/react';
import { onSnapshot } from 'firebase/firestore';
import { useFirestoreQuery } from './useFirestore';

jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  collection: (_, collectionName) => collectionName,
  query: (collectionName, ...filters) => ({ collectionName, filters }),
  queryEqual: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  onSnapshot: jest.fn(),
}));

test('equivalent filters reuse a listener and switching classes clears the previous results', () => {
  const stopFirst = jest.fn();
  const stopSecond = jest.fn();
  onSnapshot.mockReturnValueOnce(stopFirst).mockReturnValueOnce(stopSecond);
  const { result, rerender, unmount } = renderHook(
    classId => useFirestoreQuery('lessons', { classId }),
    { initialProps: 'A' }
  );
  act(() => onSnapshot.mock.calls[0][1]({ docs: [{ id: 'lesson', data: () => ({ classId: 'A' }) }] }));
  rerender('A');
  expect(result.current.data).toEqual([{ key: 'lesson', classId: 'A' }]);
  expect(onSnapshot).toHaveBeenCalledTimes(1);
  rerender('B');
  expect(stopFirst).toHaveBeenCalledTimes(1);
  expect(result.current.data).toEqual([]);
  expect(result.current.loading).toBe(true);
  expect(onSnapshot).toHaveBeenCalledTimes(2);
  unmount();
  expect(stopSecond).toHaveBeenCalledTimes(1);
});

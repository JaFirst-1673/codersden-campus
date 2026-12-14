import { act, renderHook, waitFor } from '@testing-library/react';
import { addDoc, setDoc, updateDoc } from 'firebase/firestore';
import usePageTracking from './usePageTracking';

jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => {
    let next = 0;
    return {
        collection: (_, name) => name,
        doc: (...args) => ({ id: args[2] || `${args[0]}-${++next}` }),
        setDoc: jest.fn(),
        addDoc: jest.fn(),
        updateDoc: jest.fn(),
        serverTimestamp: () => 'SERVER_TIMESTAMP',
    };
});

beforeEach(() => {
    let nextView = 0;
    setDoc.mockResolvedValue(undefined);
    addDoc.mockImplementation(() => Promise.resolve({ id: `view-${++nextView}` }));
    updateDoc.mockResolvedValue(undefined);
});

test('records nothing for a user without analytics permission', () => {
    jest.clearAllMocks();
    renderHook(() => usePageTracking({ pathname: '/assignments' }));
    expect(setDoc).not.toHaveBeenCalled();
    expect(addDoc).not.toHaveBeenCalled();
});

test('closing and restoring a cached page opens one fresh session and records the restored view', async () => {
    jest.clearAllMocks();
    const { rerender, unmount } = renderHook(pathname =>
        usePageTracking({ userId: 'student', role: 'student', pathname }), { initialProps: '/assignments' });
    await waitFor(() => expect(addDoc).toHaveBeenCalledTimes(1));
    const sessionId = setDoc.mock.calls[0][0].id;
    expect(addDoc.mock.calls[0][1]).toMatchObject({ sessionId, path: '/assignments' });

    rerender('/exams');
    await waitFor(() => expect(addDoc).toHaveBeenCalledTimes(2));
    expect(addDoc.mock.calls[1][1]).toMatchObject({ sessionId, path: '/exams' });

    await act(async () => {
        window.dispatchEvent(new Event('pagehide'));
        window.dispatchEvent(new Event('pagehide'));
    });
    expect(updateDoc.mock.calls.filter(([ref]) => ref.id === sessionId)).toHaveLength(1);

    await act(async () => {
        const restored = new Event('pageshow');
        Object.defineProperty(restored, 'persisted', { value: true });
        window.dispatchEvent(restored);
        window.dispatchEvent(restored);
    });
    expect(setDoc).toHaveBeenCalledTimes(2);
    expect(addDoc).toHaveBeenCalledTimes(3);
    expect(addDoc.mock.calls[2][1]).toMatchObject({ sessionId: setDoc.mock.calls[1][0].id, path: '/exams' });
    unmount();
});

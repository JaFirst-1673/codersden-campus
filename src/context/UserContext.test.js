import { act, renderHook } from '@testing-library/react';
import { onAuthStateChanged } from 'firebase/auth';
import { UserProvider, useAuth } from './UserContext';

jest.mock('firebase/auth', () => ({ onAuthStateChanged: jest.fn() }));
jest.mock('../firebaseAuth', () => ({ auth: {} }));
jest.mock('../services/firebase/sessionStore', () => ({
    db: {}, collection: jest.fn(), subscribeToClasses: () => () => {}, doc: jest.fn(), onSnapshot: jest.fn(() => jest.fn()),
    fetchFirestoreDoc: jest.fn(async () => ({ role: 'teacher' })),
    getDocFromServer: jest.fn(async () => ({ exists: () => false, data: () => ({}) })),
}));

test('a signed-out visitor skips the directory and an old session cannot restore a logged-out profile', async () => {
    let notify;
    onAuthStateChanged.mockImplementation((_, next) => { notify = next; return jest.fn(); });
    const { result } = renderHook(() => useAuth(), { wrapper: UserProvider });
    await act(async () => { await notify(null); });
    const store = await import('../services/firebase/sessionStore');
    expect(store.fetchFirestoreDoc).not.toHaveBeenCalled();
    await act(async () => { await notify({ uid: 'first' }); });
    expect(result.current.userData.auth.uid).toBe('first');
    expect(store.fetchFirestoreDoc).toHaveBeenCalledWith('users', 'first');
    await act(async () => { await Promise.all([notify({ uid: 'second' }), notify(null)]); });
    expect(result.current.userData).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(store.fetchFirestoreDoc).toHaveBeenCalledTimes(1);
});

describe('session recovery', () => {
    let notify, store;
    beforeEach(async () => {
        jest.useFakeTimers();
        store = await import('../services/firebase/sessionStore');
        onAuthStateChanged.mockImplementation((_, next) => { notify = next; return jest.fn(); });
        store.fetchFirestoreDoc.mockResolvedValue({ role: 'teacher' });
        store.doc.mockImplementation((_, name) => name);
        store.getDocFromServer.mockResolvedValue({ exists: () => false, data: () => ({}) });
        store.onSnapshot.mockReturnValue(() => {});
    });
    afterEach(() => jest.useRealTimers());

    test('times out without an auth callback and restarts on retry', async () => {
        const { result } = renderHook(() => useAuth(), { wrapper: UserProvider });
        act(() => jest.advanceTimersByTime(15000));
        expect(result.current.sessionError).toBe('timeout');
        act(() => result.current.retrySession());
        await act(async () => { await notify({ uid: 'current' }); });
        expect(result.current.userData.auth.uid).toBe('current');
        expect(result.current.sessionError).toBeNull();
    });

    test('late profile cannot replace a new session after timeout', async () => {
        let finish;
        store.fetchFirestoreDoc.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
        const { result } = renderHook(() => useAuth(), { wrapper: UserProvider });
        await act(async () => { void notify({ uid: 'old' }); });
        act(() => jest.advanceTimersByTime(15001));
        expect(result.current.loading).toBe(false);
        expect(result.current.sessionError).toBe('timeout');
        act(() => result.current.retrySession());
        await act(async () => { await notify({ uid: 'new' }); });
        await act(async () => { finish({ role: 'teacher' }); });
        expect(result.current.userData.auth.uid).toBe('new');
    });

    test.each(['missing', 'unavailable'])('shows recovery when profile is %s', async reason => {
        if (reason === 'missing') store.fetchFirestoreDoc.mockResolvedValueOnce(null);
        else store.fetchFirestoreDoc.mockRejectedValueOnce(new Error('unavailable'));
        const { result } = renderHook(() => useAuth(), { wrapper: UserProvider });
        await act(async () => { await notify({ uid: 'abc' }); });
        expect(result.current.sessionError).toBe(reason);
        expect(result.current.userData).toBeNull();
        expect(result.current.loading).toBe(false);
    });

    test.each(['slow', 'offline', 'consent-error'])('separates consent and preferences when %s', async mode => {
        store.getDocFromServer.mockImplementation(name => {
            if (name === 'privacyConsents' && mode !== 'consent-error') return Promise.resolve({ exists: () => true });
            if (mode === 'slow') return new Promise(() => {});
            return Promise.reject(new Error('unavailable'));
        });
        const { result } = renderHook(() => useAuth(), { wrapper: UserProvider });
        await act(async () => { await notify({ uid: 'abc' }); });
        expect(result.current.privacyAccepted).toBe(mode !== 'consent-error');
        expect(result.current.privacyLoadError).toBe(mode === 'consent-error');
        expect(result.current.analyticsAllowed).toBe(false);
        expect(result.current.loading).toBe(false);
    });
});

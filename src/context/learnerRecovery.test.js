import { act, renderHook } from '@testing-library/react';
import { onAuthStateChanged } from 'firebase/auth';
import { UserProvider, useAuth } from './UserContext';

jest.mock('firebase/auth', () => ({ onAuthStateChanged: jest.fn() }));
jest.mock('../firebaseAuth', () => ({ auth: {} }));
jest.mock('../services/firebase/sessionStore', () => ({
    db: {}, query: () => 'classes', where: () => '', collection: () => '',
    doc: (_, name, id) => name + id, onSnapshot: jest.fn(),
    fetchFirestoreDoc: async () => ({
        role: 'student', studentPhoto: { status: 'pending' }, studentProfileComplete: true, studentProfileVersion: 2,
    }),
    getDocFromServer: jest.fn(), checkStudentDevice: jest.fn(),
}));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
const confirmed = { fromCache: false, hasPendingWrites: false };
const row = { id: 'a-class', data: () => ({ type: 'pathway' }) };

async function setup(prefs) {
    let notify;
    onAuthStateChanged.mockImplementation((_, next) => { notify = next; return jest.fn(); });
    const store = await import('../services/firebase/sessionStore');
    store.checkStudentDevice.mockResolvedValue({ status: 'approved', revision: 'first' });
    store.getDocFromServer.mockImplementation(path => path.startsWith('privacyPreferences') && prefs
        ? prefs() : Promise.resolve({ exists: () => true, data: () => ({}) }));
    const listeners = {};
    store.onSnapshot.mockImplementation((key, options, emit, error) => {
        expect(options.includeMetadataChanges).toBe(true);
        const stop = jest.fn();
        listeners[key] = { emit, error, stop };
        return stop;
    });
    const { result } = renderHook(() => useAuth(), { wrapper: UserProvider });
    await act(async () => { await notify({ uid: 'a' }); });
    return { listeners, notify, result };
}

test('a cache-only class list stays unconfirmed and late server data clears the timeout', async () => {
    const { result, listeners } = await setup();
    act(() => {
        listeners.classes.emit({ metadata: { fromCache: true }, docs: [] });
        jest.advanceTimersByTime(15000);
    });
    expect(result.current.classLoadError).toBe(true);
    expect(result.current.learnerClassesLoading).toBe(true);
    act(() => listeners.classes.emit({ metadata: confirmed, docs: [row] }));
    expect(result.current.learnerClassesLoading).toBe(false);
    expect(result.current.classLoadError).toBe(false);
    expect(result.current.allClasses[0].key).toBe(row.id);
});

test('retry replaces the failed stream, ignores obsolete data and accepts a confirmed empty list', async () => {
    const { result, listeners } = await setup();
    const first = listeners.classes;
    act(() => first.error());
    expect(result.current.classLoadError).toBe(true);
    expect(result.current.learnerClassesLoading).toBe(true);
    act(() => result.current.retryClasses());
    expect(first.stop).toHaveBeenCalled();
    act(() => first.emit({ metadata: confirmed, docs: [row] }));
    expect(result.current.learnerClassesLoading).toBe(true);
    act(() => listeners.classes.emit({ metadata: confirmed, docs: [] }));
    expect(result.current.learnerClassesLoading).toBe(false);
    expect(result.current.allClasses).toEqual([]);
});

test('keeps confirmed rows on a transient error, clears them on account change', async () => {
    let finish, count = 0;
    const { result, listeners, notify } = await setup(() => ++count === 1
        ? new Promise(resolve => { finish = resolve; }) : Promise.resolve({ data: () => ({ analytics: false }) }));
    const old = listeners.usersa;
    act(() => listeners.classes.emit({ metadata: confirmed, docs: [row] }));
    act(() => listeners.classes.error());
    act(() => result.current.retryClasses());
    expect(result.current.allClasses[0].key).toBe(row.id);
    await act(async () => { await notify({ uid: 'b' }); });
    await act(async () => {
        old.emit({ exists: () => false, metadata: confirmed });
        finish({ data: () => ({ analytics: true }) });
    });
    expect(result.current.userData.auth.uid).toBe('b');
    expect(result.current.allClasses).toEqual([]);
    expect(result.current.analyticsAllowed).toBe(false);
});

test('only server-confirmed profile removal clears the session', async () => {
    const { result, listeners } = await setup();
    const missing = metadata => act(() => listeners.usersa.emit({ exists: () => false, metadata }));
    missing({ fromCache: true });
    missing({ fromCache: false, hasPendingWrites: true });
    expect(result.current.userData.auth.uid).toBe('a');
    missing(confirmed);
    expect(result.current.userData).toBeNull();
    expect(result.current.sessionError).toBe('missing');
    expect(result.current.privacyAccepted).toBe(false);
    expect(listeners.classes.stop).toHaveBeenCalled();
});

test('a pending device sees the warning and cannot load classes', async () => {
    const store = await import('../services/firebase/sessionStore');
    store.checkStudentDevice.mockResolvedValueOnce({ status: 'pending', code: 'abc12345' });
    const { result, listeners } = await setup();
    expect(result.current.userData).toBeNull();
    expect(result.current.sessionError).toEqual({ status: 'pending', code: 'abc12345' });
    expect(listeners.classes).toBeUndefined();
});

test('approval on a new device ends the previous session', async () => {
    const { result, listeners } = await setup();
    act(() => listeners.usersa.emit({ metadata: confirmed, exists: () => true,
        data: () => ({ role: 'student', deviceRevision: 'second' }) }));
    expect(result.current.userData).toBeNull();
    expect(result.current.sessionError.status).toBe('replaced');
    expect(listeners.classes.stop).toHaveBeenCalled();
});

test('password changes end the session without claiming that the device was replaced', async () => {
    const { result, listeners } = await setup();
    act(() => listeners.usersa.emit({ metadata: confirmed, exists: () => true,
        data: () => ({ role: 'student', deviceRevision: 'second', passwordChangedAtSeconds: 123 }) }));
    expect(result.current.userData).toBeNull();
    expect(result.current.sessionError.status).toBe('passwordChanged');
    expect(listeners.classes.stop).toHaveBeenCalled();
});

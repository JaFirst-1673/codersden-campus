import { act, renderHook } from '@testing-library/react';
import useExamScreenShare from './useExamScreenShare';
import { captureExamScreen, createScreenPeer, watchMediaCall } from '../services/proctoring/peerScreen';
import { monitoringApi } from '../services/proctoring/monitoringApi';
import { onSnapshot, setDoc } from 'firebase/firestore';
jest.mock('../services/proctoring/monitoringApi', () => ({ monitoringApi: jest.fn().mockResolvedValue({ ok: true }) }));
jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), onSnapshot: jest.fn(), setDoc: jest.fn() }));
jest.mock('../services/proctoring/peerScreen');

let track, stream, events, peer, call, unsubscribe;
beforeEach(() => {
    jest.useFakeTimers(); jest.clearAllMocks();
    monitoringApi.mockResolvedValue({ ok: true });
    track = { stop: jest.fn() };
    stream = { getTracks: () => [track], getVideoTracks: () => [track] };
    events = {}; call = { close: jest.fn() };
    peer = { open: true, on: (e, cb) => { events[e] = cb; }, call: jest.fn(() => call), destroy: jest.fn() };
    captureExamScreen.mockResolvedValue(stream); createScreenPeer.mockReturnValue(peer);
    watchMediaCall.mockReturnValue(jest.fn());
    setDoc.mockResolvedValue(); unsubscribe = jest.fn(); onSnapshot.mockReturnValue(unsubscribe);
});
afterEach(() => { jest.useRealTimers(); });

test('connects an already shared screen to a late monitor and retries on disconnect', async () => {
    const { result, unmount } = renderHook(() => useExamScreenShare('exam1', 'student1'));
    let starting;
    await act(async () => { starting = result.current.start(); });
    expect(result.current.status).toBe('waiting');
    await act(async () => { await events.open('student-peer'); });
    act(() => onSnapshot.mock.calls[0][1]({ data: () => ({ screenMonitorPeerId: 'teacher-peer' }) }));
    expect(peer.call).toHaveBeenCalledWith('teacher-peer', stream, expect.any(Object));
    await act(async () => { watchMediaCall.mock.calls[0][1](); await starting; });
    await expect(starting).resolves.toBe(true);
    expect(result.current.status).toBe('live');
    act(() => watchMediaCall.mock.calls[0][2]());
    expect(result.current.status).toBe('waiting');
    act(() => jest.advanceTimersByTime(3000));
    expect(peer.call).toHaveBeenCalledTimes(2);
    unmount();
    expect(track.stop).toHaveBeenCalled(); expect(unsubscribe).toHaveBeenCalled(); expect(peer.destroy).toHaveBeenCalled();
});

test('camera uses a separate call and can stop without closing screen sharing', async () => {
    const camera = {};
    const webcamCall = { close: jest.fn() };
    peer.call.mockImplementation((_, source) => source === camera ? webcamCall : call);
    const { result, rerender } = renderHook(({ cameraStream }) => useExamScreenShare('exam1', 'student1', cameraStream),
        { initialProps: { cameraStream: null } });
    await act(async () => result.current.start());
    await act(async () => events.open('student-peer'));
    act(() => onSnapshot.mock.calls[0][1]({ data: () => ({ screenMonitorPeerId: 'teacher-peer' }) }));
    expect(peer.call).toHaveBeenCalledTimes(1);
    rerender({ cameraStream: camera });
    expect(peer.call).toHaveBeenLastCalledWith('teacher-peer', camera, { metadata: { examId: 'exam1', studentId: 'student1', media: 'camera' } });
    rerender({ cameraStream: null });
    expect(webcamCall.close).toHaveBeenCalledTimes(1);
    expect(call.close).not.toHaveBeenCalled();
    expect(track.stop).not.toHaveBeenCalled();
});

test('keeps capture available after the old monitor timeout with no monitor online', async () => {
    const { result, unmount } = renderHook(() => useExamScreenShare('exam1', 'student1'));
    let starting;
    await act(async () => { starting = result.current.start(); });
    await act(async () => { await events.open('student-peer'); });
    act(() => jest.advanceTimersByTime(90000));
    await expect(starting).resolves.toBe(true);
    expect(result.current.status).toBe('waiting');
    expect(track.stop).not.toHaveBeenCalled();
    expect(peer.call).not.toHaveBeenCalled();
    act(() => onSnapshot.mock.calls[0][1]({ data: () => ({ screenMonitorPeerId: 'late-monitor' }) }));
    expect(peer.call).toHaveBeenCalledWith('late-monitor', stream, expect.any(Object));
    unmount();
});

test('unmount while picker is open stops late capture without creating a peer', async () => {
    let resolve;
    captureExamScreen.mockReturnValue(new Promise(r => { resolve = r; }));
    const { result, unmount } = renderHook(() => useExamScreenShare('exam1', 'student1'));
    let starting;
    act(() => { starting = result.current.start(); });
    unmount();
    await act(async () => { resolve(stream); await starting; });
    expect(track.stop).toHaveBeenCalled(); expect(createScreenPeer).not.toHaveBeenCalled();
});

test('keeps local sharing active if monitor registration initially fails', async () => {
    setDoc.mockRejectedValueOnce(new Error('offline'));
    const { result, unmount } = renderHook(() => useExamScreenShare('exam1', 'student1'));
    await act(async () => { await result.current.start(); });
    await act(async () => { await events.open('student-peer'); });
    expect(result.current.status).toBe('waiting');
    expect(track.stop).not.toHaveBeenCalled();
    act(() => onSnapshot.mock.calls[0][1]({ data: () => ({ screenMonitorPeerId: 'teacher-peer' }) }));
    expect(peer.call).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(3000); });
    expect(peer.call).toHaveBeenCalledWith('teacher-peer', stream, expect.any(Object));
    unmount();
});

test('browser stop-sharing releases the connection', async () => {
    const { result, unmount } = renderHook(() => useExamScreenShare('exam1', 'student1'));
    let starting;
    await act(async () => { starting = result.current.start(); });
    await act(async () => { track.onended(); await starting; });
    expect(result.current.status).toBe('stopped');
    expect(peer.destroy).toHaveBeenCalled(); expect(track.stop).toHaveBeenCalled();
    await expect(starting).resolves.toBe(true);
    unmount();
});


test('reports wrong capture source and never places a media call', async () => {
    captureExamScreen.mockRejectedValue(Object.assign(new Error('Chọn Toàn bộ màn hình'), { screenSource: 'browser' }));
    const { result, unmount } = renderHook(() => useExamScreenShare('exam1', 'student1'));
    await act(async () => { await result.current.start(); });
    expect(result.current.error).toContain('Toàn bộ màn hình');
    expect(monitoringApi).toHaveBeenCalledWith('exam1', 'source', { source: 'browser' });
    expect(createScreenPeer).not.toHaveBeenCalled();
    unmount();
});

test('focus expiry restores grid resolution without stopping the stream', async () => {
    track.applyConstraints = jest.fn().mockResolvedValue();
    const { result, unmount } = renderHook(() => useExamScreenShare('exam1', 'student1'));
    await act(async () => { result.current.start(); });
    await act(async () => { await events.open('peer'); });
    await act(async () => { onSnapshot.mock.calls[0][1]({ data: () => ({ screenMonitorPeerId: 'm', screenFocus: { studentId: 'student1', monitorPeerId: 'm', expiresAt: Date.now() + 1000 } }) }); });
    expect(track.applyConstraints.mock.calls.at(-1)[0].width.max).toBe(1920);
    await act(async () => { jest.advanceTimersByTime(3000); });
    expect(track.applyConstraints.mock.calls.at(-1)[0].width.max).toBe(1280);
    expect(track.stop).not.toHaveBeenCalled();
    unmount();
});

test('stops a revoked assistant stream without interrupting the teacher or sharing the camera', async () => {
    let targets = ['assistant-peer'];
    const assistantCall = { close: jest.fn() };
    const camera = {};
    monitoringApi.mockImplementation(async (_, action) => action === 'observerTargets' ? { targets } : { ok: true });
    peer.call.mockImplementation(target => target === 'assistant-peer' ? assistantCall : call);
    const { result, unmount } = renderHook(() => useExamScreenShare('exam1', 'student1', camera));

    await act(async () => result.current.start());
    await act(async () => events.open('student-peer'));
    expect(peer.call).toHaveBeenCalledWith('assistant-peer', stream, { metadata: { examId: 'exam1', studentId: 'student1' } });
    act(() => onSnapshot.mock.calls[0][1]({ data: () => ({ screenMonitorPeerId: 'teacher-peer' }) }));
    expect(peer.call).toHaveBeenCalledWith('teacher-peer', camera,
        { metadata: { examId: 'exam1', studentId: 'student1', media: 'camera' } });
    expect(peer.call.mock.calls.some(([target, source]) => target === 'assistant-peer' && source === camera)).toBe(false);

    targets = [];
    await act(async () => { jest.advanceTimersByTime(3000); });
    expect(assistantCall.close).toHaveBeenCalledTimes(1);
    expect(call.close).not.toHaveBeenCalled();
    expect(track.stop).not.toHaveBeenCalled();
    unmount();
});

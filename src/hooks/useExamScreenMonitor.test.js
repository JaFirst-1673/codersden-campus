import { act, renderHook } from '@testing-library/react';
import useExamScreenMonitor from './useExamScreenMonitor';
import { createScreenPeer, watchMediaCall } from '../services/proctoring/peerScreen';
import { getDoc, onSnapshot } from 'firebase/firestore';
jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
    doc: jest.fn(), getDoc: jest.fn(), onSnapshot: jest.fn(),
    runTransaction: jest.fn().mockResolvedValue(),
}));
jest.mock('../services/proctoring/peerScreen');
let events, peer;
const makeCall = (studentId = 'student1') => ({
    peer: `peer-${studentId}`, metadata: { studentId, examId: 'exam1' },
    answer: jest.fn(), close: jest.fn(), handlers: {},
    on(event, cb) { this.handlers[event] = cb; },
});
beforeEach(() => {
    jest.useFakeTimers(); jest.clearAllMocks();
    events = {}; peer = { on: (e, cb) => { events[e] = cb; }, destroy: jest.fn() };
    createScreenPeer.mockReturnValue(peer); watchMediaCall.mockReturnValue(jest.fn());
    onSnapshot.mockReturnValue(jest.fn());
    getDoc.mockResolvedValue({ data: () => ({ studentId: 'student1', examId: 'exam1', screenPeerId: 'peer-student1' }) });
});
afterEach(() => jest.useRealTimers());

test('accepts registered student, removes stream when result is completed', async () => {
    const { result, unmount } = renderHook(() => useExamScreenMonitor('exam1', true));
    const call = makeCall();
    await act(async () => { await events.call(call); });
    expect(call.answer).toHaveBeenCalledTimes(1);
    const stream = { getVideoTracks: () => [] };
    act(() => call.handlers.stream(stream));
    expect(result.current.streams.student1).toBeUndefined();
    act(() => watchMediaCall.mock.calls[0][1]());
    expect(result.current.streams.student1).toBe(stream);
    act(() => onSnapshot.mock.calls[0][1]({ data: () => ({ status: 'completed' }) }));
    expect(result.current.streams).toEqual({}); expect(call.close).toHaveBeenCalled();
    unmount();
});

test('rejects unregistered peer and calls from a different exam', async () => {
    const { unmount } = renderHook(() => useExamScreenMonitor('exam1', true));
    const spoof = makeCall(); spoof.peer = 'unregistered';
    const wrongRoom = makeCall(); wrongRoom.metadata.examId = 'exam2';
    await act(async () => { await events.call(spoof); await events.call(wrongRoom); });
    expect(spoof.answer).not.toHaveBeenCalled(); expect(spoof.close).toHaveBeenCalled();
    expect(wrongRoom.answer).not.toHaveBeenCalled(); expect(wrongRoom.close).toHaveBeenCalled();
    unmount();
});

test('accepts camera only for a consented active exam and closes it when the attempt is submitted', async () => {
    const { result } = renderHook(() => useExamScreenMonitor('exam1', true, true));
    const attempt = { examId: 'exam1', studentId: 'student1', screenPeerId: 'peer-student1', status: 'in_progress' };
    const rejected = makeCall();
    rejected.metadata.media = 'camera';
    getDoc.mockResolvedValue({ data: () => attempt });
    await act(async () => events.call(rejected));
    expect(rejected.close).toHaveBeenCalledTimes(1);

    const offered = makeCall();
    offered.metadata.media = 'camera';
    const consented = { ...attempt, cameraConsentAt: 123 };
    getDoc.mockResolvedValue({ data: () => consented });
    await act(async () => events.call(offered));
    const stream = { getVideoTracks: () => [] };
    act(() => offered.handlers.stream(stream));
    expect(result.current.cameraStreams).toEqual({});
    act(() => watchMediaCall.mock.calls[0][1]());
    expect(result.current.cameraStreams.student1).toBe(stream);
    expect(result.current.streams).toEqual({});
    act(() => onSnapshot.mock.calls[0][1]({ data: () => ({ ...consented, submissionState: 'pending' }) }));
    expect(result.current.cameraStreams).toEqual({});
    expect(offered.close).toHaveBeenCalledTimes(1);
});

test('caps active connections at nine', async () => {
    const { unmount } = renderHook(() => useExamScreenMonitor('exam1', true));
    const receiveCall = events.call;
    for (let i = 0; i < 10; i++) {
        const sid = `student${i}`;
        getDoc.mockResolvedValue({ data: () => ({ studentId: sid, examId: 'exam1', screenPeerId: `peer-${sid}` }) });
        const call = makeCall(sid);
        await act(async () => { await receiveCall(call); });
        expect(call.answer).toHaveBeenCalledTimes(i < 9 ? 1 : 0);
        expect(call.close).toHaveBeenCalledTimes(i === 9 ? 1 : 0);
    }
    unmount();
});

test('ignores stale cache and pending ownership, then responds to server takeover', async () => {
    const { result, unmount } = renderHook(() => useExamScreenMonitor('exam1', true));
    await act(async () => { await events.open('my-monitor'); });
    expect(onSnapshot.mock.calls[0][1]).toEqual({ includeMetadataChanges: true });
    const notify = onSnapshot.mock.calls[0][2];
    act(() => notify({ metadata: { fromCache: true, hasPendingWrites: false }, data: () => ({}) }));
    act(() => notify({ metadata: { fromCache: false, hasPendingWrites: true }, data: () => ({ screenMonitorPeerId: 'old' }) }));
    expect(peer.destroy).not.toHaveBeenCalled();
    expect(result.current.error).toBe('');
    act(() => notify({ metadata: { fromCache: false, hasPendingWrites: false }, data: () => ({ screenMonitorPeerId: 'my-monitor' }) }));
    expect(peer.destroy).not.toHaveBeenCalled();
    act(() => notify({ metadata: { fromCache: false, hasPendingWrites: false }, data: () => ({ screenMonitorPeerId: 'another-monitor' }) }));
    expect(peer.destroy).toHaveBeenCalledTimes(1);
    expect(result.current.error).toContain('Một phiên giám thị khác');
    unmount();
});

test('ignores callbacks delivered after monitor unmount', async () => {
    const { unmount } = renderHook(() => useExamScreenMonitor('exam1', true));
    await act(async () => { await events.open('my-monitor'); });
    const notify = onSnapshot.mock.calls[0][2];
    unmount();
    const destroyCount = peer.destroy.mock.calls.length;
    act(() => notify({ metadata: { fromCache: false, hasPendingWrites: false }, data: () => ({}) }));
    expect(peer.destroy).toHaveBeenCalledTimes(destroyCount);
});


test('an offered stream without ICE connection times out instead of leaving a black tile', async () => {
    const { result, unmount } = renderHook(() => useExamScreenMonitor('exam1', true));
    const call = makeCall();
    await act(async () => { await events.call(call); });
    act(() => call.handlers.stream({ getVideoTracks: () => [] }));
    expect(result.current.streams).toEqual({});
    act(() => jest.advanceTimersByTime(25000));
    expect(call.close).toHaveBeenCalledTimes(1);
    expect(result.current.streams).toEqual({});
    unmount();
});

test('detects stalled decoded frames even when bytes arrive and recovers on a fresh frame', async () => {
    const { result, unmount } = renderHook(() => useExamScreenMonitor('exam1', true));
    const call = makeCall();
    let frames = 1, bytes = 100;
    call.peerConnection = { getStats: jest.fn(async () => [{ type: 'inbound-rtp', kind: 'video', framesDecoded: frames, bytesReceived: bytes }]) };
    await act(async () => { await events.call(call); });
    act(() => watchMediaCall.mock.calls[0][1]());
    await act(async () => { jest.advanceTimersByTime(3000); });
    expect(result.current.health.student1.state).toBe('receiving');
    for (let i = 0; i < 5; i++) {
        bytes += 100;
        await act(async () => { jest.advanceTimersByTime(3000); });
    }
    expect(result.current.health.student1.state).toBe('stalled');
    frames++;
    await act(async () => { jest.advanceTimersByTime(3000); });
    expect(result.current.health.student1.state).toBe('receiving');
    unmount();
    const polls = call.peerConnection.getStats.mock.calls.length;
    await act(async () => { jest.advanceTimersByTime(30000); });
    expect(call.peerConnection.getStats).toHaveBeenCalledTimes(polls);
});

test('signaling reconnect clears error without registering or subscribing a second time',async()=>{
 const {result,unmount}=renderHook(()=>useExamScreenMonitor('exam1',true));
 await act(async()=>events.open('monitor'));
 const subscriptions=onSnapshot.mock.calls.length;
 act(()=>events.disconnected());expect(result.current.error).toContain('Mất kết nối');
 await act(async()=>events.open('monitor'));expect(result.current.error).toBe('');expect(onSnapshot).toHaveBeenCalledTimes(subscriptions);unmount();
});

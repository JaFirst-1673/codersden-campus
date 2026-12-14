import { settle } from '../testUtils/settle';
import { act, renderHook } from '@testing-library/react';
import useProctorInbox from './useProctorInbox';
import { monitoringApi } from '../services/proctoring/monitoringApi';
jest.mock('../services/proctoring/monitoringApi');
beforeEach(() => { jest.useFakeTimers(); jest.resetAllMocks(); });
afterEach(() => jest.useRealTimers());
test('acknowledges only after server success and keeps unread messages on failure', async () => {
    monitoringApi.mockResolvedValue({ messages: [{ id: 'm1', text: 'Nhắc', readAt: null }], health: null });
    const { result, unmount } = renderHook(() => useProctorInbox('exam1'));
    await settle();
    monitoringApi.mockRejectedValueOnce(new Error('offline'));
    await act(async () => { await result.current.acknowledge('m1'); });
    expect(result.current.messages[0].readAt).toBeNull();
    expect(result.current.error).toContain('Chưa xác nhận');
    monitoringApi.mockResolvedValueOnce({ ok: true });
    await act(async () => { await result.current.acknowledge('m1'); });
    expect(result.current.messages[0].readAt).toEqual(expect.any(Number));
    expect(monitoringApi).toHaveBeenLastCalledWith('exam1', 'ack', { messageId: 'm1' });
    unmount();
    const calls = monitoringApi.mock.calls.length;
    await act(async () => { jest.advanceTimersByTime(10000); });
    expect(monitoringApi).toHaveBeenCalledTimes(calls);
});
test('ignores an old exam inbox response after switching exams', async () => {
    let resolveOld;
    monitoringApi.mockImplementation(examId => examId === 'old' ? new Promise(resolve => { resolveOld = resolve; }) : Promise.resolve({ messages: [], health: null }));
    const { result, rerender, unmount } = renderHook(({ id }) => useProctorInbox(id), { initialProps: { id: 'old' } });
    rerender({ id: 'new' });
    await act(async () => { resolveOld({ messages: [{ id: 'old-message' }], health: {} }); });
    expect(result.current.messages).toEqual([]);
    expect(result.current.health).toBeNull();
    unmount();
});

test('a poll started before acknowledgement cannot bring back the inline reminder', async () => {
    const stale = { messages: [{ id: 'm1', readAt: null }], health: null };
    let finishPoll;
    monitoringApi.mockResolvedValueOnce(stale)
        .mockImplementationOnce(() => new Promise(resolve => { finishPoll = resolve; }))
        .mockResolvedValueOnce({ ok: true });
    const { result } = renderHook(() => useProctorInbox('exam1'));
    await settle();
    await act(async () => { jest.advanceTimersByTime(5000); });
    await act(async () => { await result.current.acknowledge('m1'); });
    const readAt = result.current.messages[0].readAt;
    await act(async () => { finishPoll(stale); });
    expect(result.current.messages[0].readAt).toBe(readAt);
});

test('presence remains pending on failure and clears only after server success', async () => {
    monitoringApi.mockResolvedValue({ messages: [], presence: [{ id: 'p1', confirmedAt: null }], health: null });
    const { result, unmount } = renderHook(() => useProctorInbox('exam1'));
    await settle();
    monitoringApi.mockRejectedValueOnce(new Error('offline'));
    await act(async () => { await result.current.confirmPresence('p1'); });
    expect(result.current.presence[0].confirmedAt).toBeNull();
    monitoringApi.mockResolvedValueOnce({ ok: true });
    await act(async () => { await result.current.confirmPresence('p1'); });
    expect(result.current.presence[0].confirmedAt).toEqual(expect.any(Number));
    expect(monitoringApi).toHaveBeenLastCalledWith('exam1', 'confirmPresence', { operationId: 'p1' });
    unmount();
});

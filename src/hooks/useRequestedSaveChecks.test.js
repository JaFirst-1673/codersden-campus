import { settle } from '../testUtils/settle';
import { act, renderHook } from '@testing-library/react';
import useRequestedSaveChecks from './useRequestedSaveChecks';
import { monitoringApi } from '../services/proctoring/monitoringApi';
jest.mock('../services/proctoring/monitoringApi');
beforeEach(() => jest.resetAllMocks());
test('does not acknowledge before save resolves, and retries only receipt after network failure', async () => {
    let finish;
    const save = jest.fn(() => new Promise(resolve => { finish = resolve; }));
    monitoringApi.mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({ ok: true });
    const { rerender } = renderHook(({ checks }) => useRequestedSaveChecks('exam', checks, true, save), { initialProps: { checks: [{ id: 'c', status: 'pending' }] } });
    expect(save).toHaveBeenCalledWith('c');
    expect(monitoringApi).not.toHaveBeenCalled();
    await act(async () => { finish(); });
    rerender({ checks: [{ id: 'c', status: 'pending' }] });
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    expect(monitoringApi).toHaveBeenLastCalledWith('exam', 'saveCheckResult', { checkId: 'c', ok: true });
});
test('reports a concrete save failure instead of success', async () => {
    monitoringApi.mockResolvedValue({ ok: true });
    renderHook(() => useRequestedSaveChecks('exam', [{ id: 'c', status: 'pending' }], true, () => Promise.reject(new Error('Không có mạng'))));
    await settle();
    expect(monitoringApi).toHaveBeenCalledWith('exam', 'saveCheckResult', { checkId: 'c', ok: false, error: 'Không có mạng' });
});

import { settle } from '../testUtils/settle';
import { act, renderHook } from '@testing-library/react';
import useExamDesk from './useExamDesk';
import { monitoringApi } from '../services/proctoring/monitoringApi';
jest.mock('../services/proctoring/monitoringApi');
test('polls only while monitoring and discards responses from a previous exam', async () => {
    jest.useFakeTimers();
    let oldResolve;
    monitoringApi.mockImplementation(exam => exam === 'old' ? new Promise(resolve => { oldResolve = resolve; }) : Promise.resolve({ requests: [], messages: [], announcements: [] }));
    const { result, rerender, unmount } = renderHook(({ id }) => useExamDesk(id, true), { initialProps: { id: 'old' } });
    rerender({ id: 'new' });
    await act(async () => { oldResolve({ requests: [{ id: 'old-request' }], messages: [], announcements: [] }); });
    expect(result.current.requests).toEqual([]);
    unmount();
    const count = monitoringApi.mock.calls.length;
    await act(async () => { jest.advanceTimersByTime(10000); });
    expect(monitoringApi).toHaveBeenCalledTimes(count);
    jest.useRealTimers();
});

test('backs off failures, retains last known data and clears error after recovery',async()=>{
 jest.useFakeTimers();monitoringApi.mockReset();
 monitoringApi.mockResolvedValueOnce({requests:[{id:'r'}],messages:[],announcements:[]}).mockRejectedValueOnce(Object.assign(new Error('internal'),{code:'functions/internal'})).mockResolvedValue({requests:[],messages:[],announcements:[]});
 const {result,unmount}=renderHook(()=>useExamDesk('exam',true));await settle();
 await act(async()=>jest.advanceTimersByTime(5000));expect(result.current.requests).toHaveLength(1);expect(result.current.error).toContain('Máy chủ gặp lỗi');
 const count=monitoringApi.mock.calls.length;await act(async()=>jest.advanceTimersByTime(5000));expect(monitoringApi).toHaveBeenCalledTimes(count);
 await act(async()=>jest.advanceTimersByTime(5000));expect(result.current.error).toBe('');expect(result.current.requests).toEqual([]);unmount();jest.useRealTimers();
});

import { settle } from '../testUtils/settle';
import { act, renderHook } from '@testing-library/react';
import useAdvancedMonitor from './useAdvancedMonitor';
import { RollingRecorder } from '../services/proctoring/advanced/rollingRecorder';
import { monitoringApi } from '../services/proctoring/monitoringApi';
jest.mock('../services/proctoring/advanced/rollingRecorder');
jest.mock('../services/proctoring/monitoringApi');
beforeEach(()=>{
    jest.useFakeTimers();
    jest.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();jest.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});
    RollingRecorder.mockImplementation(()=>({parts:[],start:jest.fn(()=>true),stop:jest.fn(),snapshot:jest.fn(()=>[])}));
    monitoringApi.mockResolvedValue({});
});
afterEach(()=>{jest.restoreAllMocks();jest.useRealTimers();});
test('buffers require fresh consent matching revision/peer/source and stop on withdrawal or stale desk',async()=>{
    const base={examId:'exam',open:true,streams:{s:{}},health:{s:{state:'receiving',peerId:'peer'}},students:[{studentId:'s',screenSource:{source:'monitor'}}],events:[],monitorPeerId:'monitor',onFocus:jest.fn(),desk:{loaded:true,fetchedAt:Date.now(),advanced:{recording:true,revision:'v1'},recordingConsents:[]}};
    const {rerender,unmount}=renderHook(props=>useAdvancedMonitor(props),{initialProps:base});
    await settle();expect(RollingRecorder).not.toHaveBeenCalled();
    const consent={studentId:'s',revision:'v1',peerId:'peer',accepted:true,time:Date.now()};
    const accepted={...base,desk:{...base.desk,recordingConsents:[consent]}};
    rerender(accepted);await act(async()=>jest.advanceTimersByTime(3000));
    expect(RollingRecorder).toHaveBeenCalledTimes(1);const first=RollingRecorder.mock.results[0].value;
    rerender({...accepted,desk:{...accepted.desk,recordingConsents:[{...consent,accepted:false}]}});
    await act(async()=>jest.advanceTimersByTime(3000));expect(first.stop).toHaveBeenCalled();
    rerender(accepted);await act(async()=>jest.advanceTimersByTime(3000));expect(RollingRecorder).toHaveBeenCalledTimes(2);
    const second=RollingRecorder.mock.results[1].value;
    await act(async()=>jest.advanceTimersByTime(9000));expect(second.stop).toHaveBeenCalled();
    unmount();expect(jest.getTimerCount()).toBe(0);
});

test('automatic focus respects hold, prioritizes connection and suppresses repeated alerts',async()=>{
    let sequence=0;Object.defineProperty(global,'crypto',{configurable:true,value:{randomUUID:()=>`alert${++sequence}`}});
    const now=Date.now(),onFocus=jest.fn();
    const base={examId:'exam',open:true,streams:{},health:{},students:[{studentId:'s',status:'in_progress'}],events:[1,2,3].map(n=>({id:`e${n}`,studentId:'s',type:'TAB',time:now-n*1000})),monitorPeerId:'monitor',onFocus,allowAutoFocus:false,desk:{loaded:true,fetchedAt:now,advanced:{enabled:true,autoFocus:true,disconnectSeconds:10,cooldownSeconds:60}}};
    const {result,rerender,unmount}=renderHook(p=>useAdvancedMonitor(p),{initialProps:base});
    await settle();expect(onFocus).not.toHaveBeenCalled();expect(result.current.alerts).toHaveLength(1);
    rerender({...base,allowAutoFocus:true});
    await act(async()=>jest.advanceTimersByTime(12000));expect(onFocus).toHaveBeenCalledWith('s');
    expect(result.current.alerts[0].rule).toBe('connection');
    await act(async()=>jest.advanceTimersByTime(3000));expect(onFocus).toHaveBeenCalledTimes(1);expect(result.current.alerts).toHaveLength(2);
    unmount();
});

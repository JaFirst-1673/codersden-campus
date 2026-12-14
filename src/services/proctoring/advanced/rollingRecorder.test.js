import { RollingRecorder } from './rollingRecorder';
let instances;
beforeEach(()=>{
    jest.useFakeTimers();instances=[];
    Object.defineProperty(global,'crypto',{configurable:true,value:{randomUUID:()=>String(instances.length)}});
    global.MediaStream=jest.fn(tracks=>({tracks}));
    global.MediaRecorder=class {
        static isTypeSupported(type){return type==='video/webm;codecs=vp8';}
        constructor(stream,options){this.stream=stream;this.options=options;this.state='inactive';instances.push(this);}
        start(){this.state='recording';}
        stop(){this.state='inactive';this.ondataavailable?.({data:new Blob(['complete segment'])});this.onstop?.();}
    };
});
afterEach(()=>{jest.useRealTimers();delete global.MediaRecorder;delete global.MediaStream;});
test('records independently playable segments, expires old buffer and never stops the shared track',()=>{
    const track={stop:jest.fn()},onPart=jest.fn();
    const recorder=new RollingRecorder({getVideoTracks:()=>[track]},{seconds:30,onPart});
    expect(recorder.start()).toBe(true);
    jest.advanceTimersByTime(80000);
    expect(instances.length).toBe(17);expect(onPart).toHaveBeenCalledTimes(16);
    expect(recorder.parts.length).toBeLessThanOrEqual(7);
    expect(recorder.snapshot(Date.now()-10000,Date.now()).length).toBeGreaterThan(0);
    expect(instances[0].stream.tracks).toEqual([track]);
    recorder.stop();expect(recorder.parts).toEqual([]);expect(track.stop).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
});
test('unsupported recording reports error without creating a recorder',()=>{
    MediaRecorder.isTypeSupported=()=>false;
    const onError=jest.fn(),r=new RollingRecorder({}, {onError});
    expect(r.start()).toBe(false);expect(onError).toHaveBeenCalled();expect(instances).toHaveLength(0);
});

test('on disconnect can retain completed segments without continuing recording, then discard explicitly',()=>{
    const track={stop:jest.fn()},r=new RollingRecorder({getVideoTracks:()=>[track]});r.start();
    jest.advanceTimersByTime(11000);expect(r.parts).toHaveLength(2);
    r.stop({preserve:true});expect(r.parts).toHaveLength(2);const count=instances.length;
    jest.advanceTimersByTime(30000);expect(instances).toHaveLength(count);expect(track.stop).not.toHaveBeenCalled();
    r.stop();expect(r.parts).toHaveLength(0);
});

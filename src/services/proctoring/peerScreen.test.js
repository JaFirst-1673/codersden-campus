import { captureExamScreen, watchMediaCall } from './peerScreen';
jest.mock('peerjs', () => jest.fn());

describe('screen capture policy', () => {
    let track;
    beforeEach(() => {
        track = { stop: jest.fn(), getSettings: () => ({ displaySurface: 'monitor' }) };
        Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
            getDisplayMedia: jest.fn().mockResolvedValue({ getTracks: () => [track], getVideoTracks: () => [track] }),
        } });
    });
    test('captures a monitor at 5 FPS without audio', async () => {
        await captureExamScreen();
        expect(navigator.mediaDevices.getDisplayMedia).toHaveBeenCalledWith(expect.objectContaining({
            audio: false, video: expect.objectContaining({ frameRate: { ideal: 5, max: 5 } }),
        }));
        expect(track.stop).not.toHaveBeenCalled();
    });
    test.each(['window', 'browser', undefined])('rejects and stops %s surface', async displaySurface => {
        track.getSettings = () => ({ displaySurface });
        await expect(captureExamScreen()).rejects.toThrow('Toàn bộ màn hình');
        expect(track.stop).toHaveBeenCalledTimes(1);
    });
    test('permission rejection is propagated', async () => {
        navigator.mediaDevices.getDisplayMedia.mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
        await expect(captureExamScreen()).rejects.toHaveProperty('name', 'NotAllowedError');
    });
});

test('one-way call unlocks only when connected, locks once on loss, and cleans up', () => {
    const pc = new EventTarget();
    pc.connectionState = 'connecting';
    const handlers = {};
    const call = { peerConnection: pc, on: (event, cb) => { handlers[event] = cb; } };
    const ready = jest.fn(); const closed = jest.fn();
    const dispose = watchMediaCall(call, ready, closed);
    expect(ready).not.toHaveBeenCalled();
    pc.connectionState = 'connected'; pc.dispatchEvent(new Event('connectionstatechange'));
    expect(ready).toHaveBeenCalledTimes(1);
    pc.connectionState = 'disconnected'; pc.dispatchEvent(new Event('connectionstatechange'));
    handlers.close(); handlers.error();
    expect(closed).toHaveBeenCalledTimes(1);
    dispose();
    pc.connectionState = 'connected'; pc.dispatchEvent(new Event('connectionstatechange'));
    expect(ready).toHaveBeenCalledTimes(1);
});

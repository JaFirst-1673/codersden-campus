import { act, renderHook, waitFor } from '@testing-library/react';
import useExamCamera from './useExamCamera';
import { captureEvidence, captureVideoFrame } from '../services/proctoring/captureEvidence';
import { blobBase64, monitoringApi } from '../services/proctoring/monitoringApi';

jest.mock('../services/proctoring/captureEvidence');
jest.mock('../services/proctoring/monitoringApi');

test.each([null, new DOMException('Invalid constraint', 'TypeError'), new DOMException('frameRate', 'OverconstrainedError')])(
    'starts without audio, saves evidence and stops when disabled (first request error: %s)', async (firstError) => {
    const stop = jest.fn();
    const track = { readyState: 'live', muted: false, stop };
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
    const mediaDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    const originalCrypto = global.crypto;
    global.crypto = { randomUUID: () => 'camera-frame-id' };
    const getUserMedia = jest.fn().mockResolvedValue(stream);
    if (firstError) getUserMedia.mockRejectedValueOnce(firstError);
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    const play = jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    const pause = jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const ready = jest.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(2);
    const paused = jest.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(false);
    monitoringApi.mockResolvedValue({ ok: true });
    captureVideoFrame.mockResolvedValue({ blob: new Blob(['camera']), capturedAt: 123 });
    const displayStream = {};
    const screenAccess = { current: () => displayStream };
    captureEvidence.mockResolvedValue({ blob: new Blob(['screen']), capturedAt: 135 });
    blobBase64.mockResolvedValue('jpeg');
    const { result, rerender, unmount } = renderHook(({ enabled, active }) => useExamCamera('exam', enabled, active, screenAccess),
        { initialProps: { enabled: true, active: false } });
    try {
        expect(getUserMedia).not.toHaveBeenCalled();
        await act(async () => result.current.start());
        expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ audio: false }));
        expect(getUserMedia).toHaveBeenCalledTimes(firstError ? 2 : 1);
        expect(getUserMedia).toHaveBeenLastCalledWith({
            video: firstError ? true : expect.any(Object), audio: false,
        });
        expect(monitoringApi).toHaveBeenCalledWith('exam', 'cameraConsent');
        act(() => result.current.capture('tab_hidden'));
        expect(captureVideoFrame).not.toHaveBeenCalled();
        rerender({ enabled: true, active: true });
        act(() => result.current.capture('focus_lost'));
        await waitFor(() => expect(monitoringApi).toHaveBeenCalledWith('exam', 'cameraEvidence',
            expect.objectContaining({ reason: 'focus_lost', image: 'jpeg', capturedAt: 123, screenImage: 'jpeg', screenCapturedAt: 135 })));
        expect(captureEvidence).toHaveBeenCalledWith(displayStream);
        rerender({ enabled: false, active: false });
        expect(stop).toHaveBeenCalledTimes(1);
        expect(result.current.stream).toBeNull();
    } finally {
        unmount();
        [play, pause, ready, paused].forEach(spy => spy.mockRestore());
        if (originalCrypto) global.crypto = originalCrypto;
        else delete global.crypto;
        if (mediaDevices) Object.defineProperty(navigator, 'mediaDevices', mediaDevices);
        else delete navigator.mediaDevices;
    }
});

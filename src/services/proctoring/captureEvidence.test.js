import { captureEvidence } from './captureEvidence';
test('rejects missing or muted streams instead of producing a stale screenshot', async () => {
    await expect(captureEvidence()).rejects.toThrow('Không có luồng');
    await expect(captureEvidence({ getVideoTracks: () => [{ readyState: 'live', muted: true }] })).rejects.toThrow('Không có luồng');
});
test('captures a fresh frame and cleans up without stopping the shared track', async () => {
    const stop = jest.fn();
    const track = { readyState: 'live', muted: false, stop };
    const video = { videoWidth: 1920, videoHeight: 1080, play: jest.fn().mockResolvedValue(), pause: jest.fn(), requestVideoFrameCallback: cb => { cb(); return 1; }, cancelVideoFrameCallback: jest.fn() };
    const blob = new Blob(['jpeg']);
    const drawImage = jest.fn();
    const canvas = { getContext: () => ({ drawImage }), toBlob: cb => cb(blob) };
    const create = jest.spyOn(document, 'createElement').mockImplementation(tag => tag === 'video' ? video : canvas);
    const result = await captureEvidence({ getVideoTracks: () => [track] });
    expect(result.blob).toBe(blob);
    expect(canvas.width).toBe(1600);
    expect(drawImage).toHaveBeenCalled();
    expect(stop).not.toHaveBeenCalled();
    expect(video.srcObject).toBeNull();
    create.mockRestore();
});

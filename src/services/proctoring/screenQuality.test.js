import { applyScreenQuality, focusedForStudent } from './screenQuality';
test('focus is restricted to the selected student, current monitor and an unexpired lease', () => {
    const exam = { screenMonitorPeerId: 'm', screenFocus: { studentId: 's', monitorPeerId: 'm', expiresAt: 200 } };
    expect(focusedForStudent(exam, 's', 100)).toBe(true);
    expect(focusedForStudent(exam, 'other', 100)).toBe(false);
    expect(focusedForStudent(exam, 's', 201)).toBe(false);
    expect(focusedForStudent({ ...exam, screenMonitorPeerId: 'new' }, 's', 100)).toBe(false);
});
test('raises and lowers resolution on the same track, preserves 5 FPS and never stops capture', async () => {
    const track = { applyConstraints: jest.fn().mockResolvedValue(), stop: jest.fn() };
    await applyScreenQuality(track, true);
    expect(track.applyConstraints).toHaveBeenLastCalledWith({ width: { ideal: 1920, max: 1920 }, frameRate: { ideal: 5, max: 5 } });
    await applyScreenQuality(track, false);
    expect(track.applyConstraints).toHaveBeenLastCalledWith({ width: { ideal: 1280, max: 1280 }, frameRate: { ideal: 5, max: 5 } });
    expect(track.stop).not.toHaveBeenCalled();
});
test('unsupported constraints do not stop the original track', async () => {
    const track = { applyConstraints: jest.fn().mockRejectedValue(new Error('unsupported')), stop: jest.fn() };
    await expect(applyScreenQuality(track, true)).rejects.toThrow('unsupported');
    expect(track.stop).not.toHaveBeenCalled();
});

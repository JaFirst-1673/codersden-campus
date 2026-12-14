// Change the existing capture track; never request a second screen permission.
export function focusedForStudent(exam, studentId, now = Date.now()) {
    const focus = exam?.screenFocus;
    return focus?.studentId === studentId && focus.monitorPeerId === exam.screenMonitorPeerId && focus.expiresAt > now;
}
export async function applyScreenQuality(track, focused) {
    if (!track?.applyConstraints || track.readyState === 'ended') return false;
    const width = focused ? 1920 : 1280;
    await track.applyConstraints({ width: { ideal: width, max: width }, frameRate: { ideal: 5, max: 5 } });
    return true;
}

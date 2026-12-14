import { getFunctions, httpsCallable } from 'firebase/functions';

export async function monitoringApi(examId, action, data = {}) {
    const result = await httpsCallable(getFunctions(), 'examMonitoring')({ ...data, examId, action });
    return result.data;
}
export function blobBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(blob);
    });
}
export async function loadAllEvents(examId) {
    const events = [];
    let cursor = null;
    do {
        const page = await monitoringApi(examId, 'events', { cursor });
        events.push(...page.events);
        cursor = page.cursor;
    } while (cursor);
    return events.sort((a, b) => b.time - a.time);
}
export async function loadEvidenceImage(examId, eventId, frame) {
    const { image } = await monitoringApi(examId, 'image', { eventId, ...(frame ? { frame } : {}) });
    return `data:image/jpeg;base64,${image}`;
}

export function loadEvidenceFrames(examId, event) {
    const primary = { label: event.source === 'camera' ? 'Camera' : 'Màn hình', capturedAt: event.capturedAt,
        url: event.imageUrl, path: event.imagePath, error: event.captureError };
    const screen = { label: 'Màn hình', capturedAt: event.screenCapturedAt, path: event.screenImagePath,
        error: event.screenCaptureError, frame: 'screen' };
    const paired = Object.prototype.hasOwnProperty.call(event, 'screenImagePath') || Boolean(event.screenCapturedAt || event.screenCaptureError);
    return Promise.all((paired ? [screen, primary] : [primary]).map(async ({ path, frame, ...item }) => {
        if (item.url || !path) return item;
        try { return { ...item, url: await loadEvidenceImage(examId, event.id, frame) }; }
        catch { return { ...item, error: 'Chưa tải được ảnh từ máy chủ.' }; }
    }));
}

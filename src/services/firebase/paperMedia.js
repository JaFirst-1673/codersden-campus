import { getFunctions, httpsCallable } from 'firebase/functions';
import { auth, storage } from '../../firebaseConfig';

const mediaPrefix = '/paper-media/';
const bucket = () => storage.app.options.storageBucket;
const pending = new Map();
const requestMedia = (data) => httpsCallable(getFunctions(), 'paperMedia')(data);

export async function finalizePaperUpload(target) {
    const { data } = await requestMedia({ path: target.fullPath, finalizeUpload: true });
    return data.url;
}

function protectedReference(value) {
    if (typeof value !== 'string') return null;
    if (value.startsWith(mediaPrefix)) {
        const ticket = value.slice(mediaPrefix.length);
        try {
            const [payload] = ticket.split('.');
            const encoded = payload.replace(/-/g, '+').replace(/_/g, '/');
            const decoded = new TextDecoder().decode(Uint8Array.from(atob(encoded), c => c.charCodeAt(0)));
            const [, path] = JSON.parse(decoded);
            return { path, ticket };
        } catch { return null; }
    }
    const prefix = 'https://firebasestorage.googleapis.com/v0/b/';
    if (!value.startsWith(prefix)) return null;
    const objectPrefix = `${prefix}${bucket()}/o/`;
    if (!value.startsWith(objectPrefix)) return null;
    try {
        const path = decodeURIComponent(new URL(value).pathname.split('/o/')[1]);
        return /^(exam-question-images|prompt_pages)\//.test(path) ? { path } : null;
    } catch { return null; }
}

export const isProtectedPaperMedia = value => Boolean(protectedReference(value));

export async function resolvePaperMedia(value, scope, recordId) {
    const reference = protectedReference(value);
    if (!reference) {
        if (!/^https:\/\//.test(value || '')) throw new Error('Địa chỉ ảnh không hợp lệ.');
        return { src: value, release() {} };
    }
    const uid = auth.currentUser?.uid;
    const key = JSON.stringify([uid, value, scope, recordId]);
    if (!pending.has(key)) {
        const request = requestMedia({ ...reference, ...(scope ? { scope, recordId } : {}) })
            .then(({ data }) => new Blob([Uint8Array.from(atob(data.image), c => c.charCodeAt(0))], { type: data.contentType }))
            .finally(() => pending.delete(key));
        pending.set(key, request);
    }
    const image = await pending.get(key);
    if (auth.currentUser?.uid !== uid) throw new Error('Phiên đăng nhập đã thay đổi.');
    const src = URL.createObjectURL(image);
    return { src, release: () => URL.revokeObjectURL(src) };
}

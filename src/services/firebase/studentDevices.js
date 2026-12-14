import { auth } from '../../firebaseAuth';
import { signInWithCustomToken } from 'firebase/auth';
import { browserProof } from './browserProof';
import { getFunctions, httpsCallable } from 'firebase/functions';

const key = 'campus.student.browser.v1';

function browserSecret() {
    const saved = localStorage.getItem(key);
    if (/^[0-9a-f]{64}$/.test(saved || '')) return saved;
    const value = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(key, value);
    return localStorage.getItem(key);
}

export async function checkStudentDevice() {
    let secret;
    try {
        secret = navigator.locks ? await navigator.locks.request(key, browserSecret) : browserSecret();
    } catch {
        return { status: 'storage' };
    }
    if (!secret) return { status: 'storage' };
    const user = auth.currentUser;
    const check = httpsCallable(getFunctions(), 'studentDeviceAccess');
    for (let attempt = 0; attempt < 2; attempt++) {
        const token = await user.getIdToken();
        let proof;
        try { proof = await browserProof(secret, token); }
        catch { return { status: 'storage' }; }
        if (auth.currentUser !== user) throw new Error('Phiên đã thay đổi.');
        const { data } = await check({ type: 'check', secret, ...proof });
        if (data.status === 'keyChanged' && !attempt) {
            if (localStorage.getItem(key) === secret) localStorage.removeItem(key);
            secret = browserSecret();
            continue;
        }
        if (data.ticket) {
            if (auth.currentUser !== user) throw new Error('Phiên đã thay đổi.');
            const result = await signInWithCustomToken(auth, data.ticket);
            if (result.user.uid !== user.uid) throw new Error('Phiên không hợp lệ.');
        }
        return { status: data.status, code: data.code, revision: data.revision };
    }
    return { status: 'storage' };
}

export async function decideDevice(type, row, device, ack) {
    return httpsCallable(getFunctions(), 'studentDeviceAccess')({
        type, ack: ack || null, uid: row.uid, active: row.active, id: device.id, requestId: device.requestId,
    });
}

// Serialize updates from this tab so a delayed idle message cannot overwrite an upload.
export function watchDeviceActivity(revision) {
    const tab = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
    const send = httpsCallable(getFunctions(), 'studentDeviceAccess', { timeout: 12000 });
    let mode = 'idle', running = false, queued = false, stopped = false, timer;
    async function pulse() {
        if (stopped || !navigator.onLine) return;
        if (running) { queued = true; return; }
        running = true;
        try {
            const secret = localStorage.getItem(key);
            if (secret) await send({ type: 'pulse', revision, tab, secret,
                mode: document.hidden && mode === 'idle' ? 'away' : mode });
        } catch { /* Expire the indicator if the next heartbeat also fails. */ }
        finally {
            running = false;
            if (queued) { queued = false; void pulse(); }
        }
    }
    function change(event) {
        mode = event.detail;
        clearTimeout(timer);
        timer = setTimeout(pulse, 0);
    }
    const interval = setInterval(() => {
        if (!document.hidden || mode !== 'idle') void pulse();
    }, 40000);
    window.addEventListener('campus-study-mode', change);
    window.addEventListener('online', pulse);
    document.addEventListener('visibilitychange', pulse);
    void pulse();
    return () => {
        stopped = true;
        clearInterval(interval);
        clearTimeout(timer);
        window.removeEventListener('campus-study-mode', change);
        window.removeEventListener('online', pulse);
        document.removeEventListener('visibilitychange', pulse);
    };
}

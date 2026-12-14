// Keep a non-exportable key in the browser profile. Concurrent tabs share one key.
function openKeys() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('campus-device-v2', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('keys');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
    });
}
async function deviceKey() {
    const db = await openKeys();
    try {
        const candidate = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
        return await new Promise((resolve, reject) => {
            const tx = db.transaction('keys', 'readwrite');
            const store = tx.objectStore('keys');
            const read = store.get('device');
            read.onsuccess = () => { if (!read.result) store.add(candidate, 'device'); };
            tx.oncomplete = () => resolve(read.result || candidate);
            tx.onabort = () => reject(tx.error);
        });
    } finally { db.close(); }
}
const base64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const utf8 = value => new TextEncoder().encode(value);
export async function browserProof(secret, token) {
    const key = await deviceKey();
    const publicKey = base64(await crypto.subtle.exportKey('spki', key.publicKey));
    const digest = await crypto.subtle.digest('SHA-256', utf8(token));
    const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key.privateKey,
        utf8('campus-v2:' + secret + ':' + hash));
    return { publicKey, signature: base64(signature) };
}

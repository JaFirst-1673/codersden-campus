import Peer from 'peerjs';

export function createScreenPeer() {
    const options = { debug: 1 };
    if (process.env.REACT_APP_PEER_HOST) {
        Object.assign(options, {
            host: process.env.REACT_APP_PEER_HOST,
            port: Number(process.env.REACT_APP_PEER_PORT || 443),
            path: process.env.REACT_APP_PEER_PATH || '/peerjs',
            secure: process.env.REACT_APP_PEER_SECURE !== 'false',
        });
    }
    if (process.env.REACT_APP_PEER_ICE_SERVERS) {
        const iceServers = JSON.parse(process.env.REACT_APP_PEER_ICE_SERVERS);
        if (!Array.isArray(iceServers)) throw new Error('Cấu hình ICE servers không hợp lệ.');
        options.config = { iceServers };
    }
    return new Peer(options);
}

export async function captureExamScreen() {
    if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new Error('Chia sẻ màn hình cần trình duyệt máy tính hỗ trợ và HTTPS (hoặc localhost).');
    }
    const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 5, max: 5 }, width: { ideal: 1280 }, displaySurface: 'monitor' },
        audio: false,
    });
    const track = stream.getVideoTracks()[0];
    if (!track || track.getSettings().displaySurface !== 'monitor') {
        stream.getTracks().forEach(t => t.stop());
        const source = track?.getSettings().displaySurface || 'unknown';
        const label = source === 'browser' ? 'một tab trình duyệt' : source === 'window' ? 'một cửa sổ' : 'nguồn chưa xác minh được';
        throw Object.assign(new Error(`Bạn đã chọn ${label}. Hãy bấm chia sẻ lại, chọn Toàn bộ màn hình (Entire Screen), chọn màn hình rồi bấm Chia sẻ. Nếu không có lựa chọn này, dùng Chrome/Edge trên máy tính.`), { screenSource: source });
    }
    return stream;
}

// One-way media calls do not produce a remote stream on the sender.
// Use the connection state to report when the monitor can receive media.
export function watchMediaCall(call, onConnected, onClosed) {
    const pc = call.peerConnection;
    let closed = false;
    const close = () => { if (!closed) { closed = true; onClosed(); } };
    const changed = () => {
        if (closed) return;
        if (pc.connectionState === 'connected') onConnected();
        if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) close();
    };
    pc.addEventListener('connectionstatechange', changed);
    call.on('close', close);
    call.on('error', close);
    changed();
    return () => { closed = true; pc.removeEventListener('connectionstatechange', changed); };
}

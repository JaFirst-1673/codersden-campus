// Capture the current shared stream, never a cached screenshot.
export async function captureEvidence(stream) {
    const track = stream?.getVideoTracks()[0];
    if (!track || track.readyState !== 'live' || track.muted) throw new Error('Không có luồng màn hình đang hoạt động.');
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    let timeout;
    let frameId;
    try {
        await new Promise((resolve, reject) => {
            timeout = setTimeout(() => reject(new Error('Không nhận được khung hình mới để chụp.')), 3000);
            const ready = () => {
                if (video.videoWidth && video.videoHeight && !track.muted && track.readyState === 'live') resolve();
            };
            if (video.requestVideoFrameCallback) frameId = video.requestVideoFrameCallback(ready);
            else video.onloadeddata = ready;
            video.play().catch(() => reject(new Error('Trình duyệt không cho phép lấy khung hình.')));
        });
        return await captureVideoFrame(video);
    } finally {
        clearTimeout(timeout);
        if (frameId !== undefined) video.cancelVideoFrameCallback?.(frameId);
        video.onloadeddata = null;
        video.pause();
        video.srcObject = null;
        // The shared track belongs to PeerJS: do not stop it here.
    }
}

export async function captureVideoFrame(video) {
    if (!video?.videoWidth || !video.videoHeight) throw new Error('Không có khung hình để chụp.');
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1600 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const capturedAt = Date.now();
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.8));
    if (!blob) throw new Error('Không tạo được ảnh chụp.');
    return { blob, capturedAt };
}

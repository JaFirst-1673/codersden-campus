import React, { useEffect, useRef, useState } from 'react';

export default function ExamScreenVideo({ stream, name, onExpand, source = 'Màn hình' }) {
    const ref = useRef(null);
    const retry = useRef(() => {});
    const [status, setStatus] = useState('waiting');
    useEffect(() => {
        const video = ref.current;
        let disposed = false;
        setStatus('waiting');
        const ready = () => {
            if (!disposed && video.readyState >= 2 && video.videoWidth > 0) setStatus('ready');
        };
        const play = () => {
            video.muted = true;
            video.defaultMuted = true;
            video.playsInline = true;
            video.play().then(ready).catch(error => {
                if (!disposed && error.name !== 'AbortError') setStatus(error.name === 'NotAllowedError' ? 'blocked' : 'error');
            });
        };
        retry.current = play;
        const paused = () => { if (!disposed) setStatus('paused'); };
        const failed = () => { if (!disposed) setStatus('error'); };
        video.addEventListener('loadeddata', ready);
        video.addEventListener('playing', ready);
        video.addEventListener('pause', paused);
        video.addEventListener('error', failed);
        video.srcObject = stream;
        play();
        const timeout = setTimeout(() => {
            if (!disposed) setStatus(previous => previous === 'waiting' ? 'delayed' : previous);
        }, 10000);
        return () => {
            disposed = true;
            clearTimeout(timeout);
            retry.current = () => {};
            video.removeEventListener('loadeddata', ready);
            video.removeEventListener('playing', ready);
            video.removeEventListener('pause', paused);
            video.removeEventListener('error', failed);
            video.srcObject = null;
        };
    }, [stream]);
    const labels = {
        waiting: 'Đang chờ hình ảnh từ học sinh…',
        delayed: 'Đã kết nối nhưng chưa phát được hình. Kiểm tra tab chia sẻ và đường truyền của học sinh.',
        blocked: 'Trình duyệt chặn tự phát. Bấm Phát video.',
        paused: 'Video đang tạm dừng.',
        error: 'Không phát được video. Thử phát lại hoặc kiểm tra trình duyệt.',
    };
    return <div style={{ width: '100%', height: '100%', position: 'relative', background: '#edf1f7' }} onClick={event => { event.stopPropagation(); onExpand?.(); }}>
        <video ref={ref} autoPlay playsInline muted controls={!onExpand} aria-label={`${source} của ${name}`}
            style={{ width: '100%', height: '100%', objectFit: 'contain', cursor: onExpand ? 'zoom-in' : undefined }} />
        {status !== 'ready' && <div role="status" style={{ position: 'absolute', inset: '15% 8% 25%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, color: '#475569', textAlign: 'center', background: 'rgba(255,255,255,.96)', border: '1px solid #dce3ee', borderRadius: 10, padding: 12 }}>
            <span>{labels[status]}</span>
            {status !== 'waiting' && <button type="button" onClick={event => { event.stopPropagation(); retry.current(); }} style={{ padding: '8px 16px', cursor: 'pointer' }}>Phát video</button>}
        </div>}
    </div>;
}

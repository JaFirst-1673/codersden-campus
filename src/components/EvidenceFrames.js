import React from 'react';
import './EvidenceFrames.css';

export default function EvidenceFrames({ frames, downloadPrefix }) {
    return <div className="exam-evidence-frames">
        {frames.map(({ label, capturedAt, url, error }) => {
            const date = new Date(capturedAt);
            const hasTime = Number.isFinite(capturedAt) && Number.isFinite(date.getTime());
            return <figure key={label}>
                <figcaption><strong>{label}</strong>{hasTime && (
                    <time dateTime={date.toISOString()}>{date.toLocaleTimeString('vi-VN')}</time>
                )}</figcaption>
                {url ? <>
                    <img src={url} alt={`Ảnh sự kiện · ${label}`} />
                    {downloadPrefix && <a href={url} download={`${downloadPrefix}-${label === 'Camera' ? 'camera' : 'man-hinh'}.jpg`}>Tải ảnh {label.toLowerCase()}</a>}
                </> : <p>{error || 'Không có ảnh từ nguồn này.'}</p>}
            </figure>;
        })}
    </div>;
}

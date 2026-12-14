import { usePortrait } from './CampusAvatar';
import React, { useState } from 'react';

export default function PersonAvatar({ name, photoURL: source, size = 28, style, className }) {
    const photoURL = usePortrait(source);
    const [failedUrl, setFailedUrl] = useState(null);
    const initial = typeof name === 'string' ? name.trim().charAt(0).toLocaleUpperCase('vi') || '?' : '?';
    return <span aria-hidden="true" className={className} style={{
        width: size, height: size, borderRadius: '50%', flexShrink: 0, overflow: 'hidden',
        display: 'inline-grid', placeItems: 'center', fontSize: Math.round(size * .43),
        background: 'var(--scores-soft, #e8f0fc)', color: 'var(--page-ink, #153558)', ...style,
    }}>
        {photoURL && photoURL !== failedUrl ? <img src={photoURL} alt="" referrerPolicy="no-referrer" decoding="async"
            style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
            onError={() => setFailedUrl(photoURL)} /> : initial}
    </span>;
}

export function PersonLabel({ name, photoURL, size, children }) {
    return <span style={{ display: 'inline-flex', alignItems: 'center', minWidth: 0, gap: 8, verticalAlign: 'middle' }}>
        <PersonAvatar name={name} photoURL={photoURL} size={size} />
        <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{children ?? name}</span>
    </span>;
}

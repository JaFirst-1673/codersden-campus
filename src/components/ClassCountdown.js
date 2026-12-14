import React, { useEffect, useState } from 'react';
export default function ClassCountdown({ inbox }) {
    const [clock, setClock] = useState(Date.now());
    useEffect(() => { const timer = setInterval(() => setClock(Date.now()), 1000); return () => clearInterval(timer); }, []);
    const now = clock + (inbox.serverNow && inbox.fetchedAt ? inbox.serverNow - inbox.fetchedAt : 0);
    const message = [...(inbox.messages || [])].filter(m => m.kind === 'countdown' && !m.revokedAt).sort((a,b) => b.sentAt - a.sentAt || b.id.localeCompare(a.id))[0];
    if (!message || !Number.isFinite(message.endsAt)) return null;
    const remaining = Math.max(0, Math.ceil((message.endsAt - now) / 1000));
    if (!remaining && message.readAt) return null;
    return <div className="proctor-card em-class-countdown">
        <strong>{remaining ? `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2,'0')}` : 'Đã đến mốc nhắc'} · {message.text}</strong>
        <span> · Mốc nhắc riêng, không thay đổi giờ nộp bài. </span>
        {!message.readAt && <button type="button" onClick={() => inbox.acknowledge(message.id)}>Tôi đã đọc</button>}
    </div>;
}

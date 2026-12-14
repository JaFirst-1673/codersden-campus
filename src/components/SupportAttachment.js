import React, { useState } from 'react';
import { monitoringApi } from '../services/proctoring/monitoringApi';
export default function SupportAttachment({ examId, requestId, reply }) {
    const [busy, setBusy] = useState(false), [error, setError] = useState('');
    const download = async () => {
        setBusy(true); setError('');
        try {
            const file = await monitoringApi(examId, 'attachment', { requestId, replyId: reply.id });
            const bytes = Uint8Array.from(atob(file.base64), c => c.charCodeAt(0));
            const url = URL.createObjectURL(new Blob([bytes], { type: file.mime }));
            const link = document.createElement('a'); link.href = url; link.download = file.name;
            document.body.appendChild(link); link.click(); link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
        } catch (e) { setError(e.message || 'Chưa tải được tệp. Hãy thử lại.'); }
        finally { setBusy(false); }
    };
    return <span><button type="button" className="em-button" disabled={busy} onClick={download}>Tải tệp: {reply.attachment.name} ({Math.ceil(reply.attachment.size / 1024)} KB)</button>{error && <span role="alert">{error}</span>}</span>;
}

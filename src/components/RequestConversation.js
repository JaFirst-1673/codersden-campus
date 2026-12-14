import React, { useEffect, useRef, useState } from 'react';
import { SendOutlined } from '@ant-design/icons';
import SupportAttachment from './SupportAttachment';
import { monitoringApi, blobBase64 } from '../services/proctoring/monitoringApi';

export function sendOnEnter(event, send) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent?.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    event.stopPropagation();
    send();
}

const timeLabel = time => Number.isFinite(time) ? new Date(time).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';

export default function RequestConversation({ examId, request, onSent, allowAttachments = false, viewer = 'student' }) {
    const [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
    const [local, setLocal] = useState([]);
    const [file, setFile] = useState(null), [fileVersion, setFileVersion] = useState(0);
    const pending = useRef(null);
    const transcript = useRef(null);
    const stickToLatest = useRef(true);
    const send = async () => {
        const trimmed = text.trim();
        if (busy || (!trimmed && !file)) return;
        if (pending.current?.text !== trimmed || pending.current?.file !== file) {
            pending.current = { text: trimmed, file, replyId: crypto.randomUUID() };
        }
        const replyId = pending.current.replyId;
        setBusy(true); setError('');
        try {
            const attachment = file ? { name: file.name, mime: file.type || (file.name.toLowerCase().endsWith('.txt') ? 'text/plain' : ''), base64: await blobBase64(file) } : undefined;
            const result = await monitoringApi(examId, 'replyRequest', { requestId: request.id, replyId, text: trimmed, ...(attachment ? { attachment } : {}) });
            stickToLatest.current = true;
            setLocal(previous => [...previous, { id: replyId, text: trimmed, role: 'self', sentAt: Date.now(), attachment: result?.attachment }]);
            setText(''); setFile(null); setFileVersion(value => value + 1); pending.current = null; onSent?.();
        } catch (exception) { setError(exception.message || 'Chưa gửi được. Hãy thử lại.'); }
        finally { setBusy(false); }
    };
    const replies = [...new Map([...local, ...(request.replies || [])].map(reply => [reply.id, reply])).values()]
        .sort((first, second) => first.sentAt - second.sentAt);
    const messages = [{ id: 'initial', text: request.text, role: 'student', sentAt: request.createdAt }, ...replies];
    const lastMessage = messages[messages.length - 1];

    useEffect(() => {
        const list = transcript.current;
        if (list && stickToLatest.current) list.scrollTop = list.scrollHeight;
    }, [request.id, lastMessage.id]);

    const isOpen = ['pending', 'working'].includes(request.status);
    return <div className="em-conversation">
        <div className="proctor-chat-transcript" ref={transcript} role="log" aria-label="Tin nhắn hỗ trợ" tabIndex={0}
            onScroll={event => {
                const list = event.currentTarget;
                stickToLatest.current = list.scrollHeight - list.scrollTop - list.clientHeight <= 36;
            }}>
            {messages.map(reply => {
                const own = reply.role === 'self' || reply.role === viewer;
                return <article className="proctor-reply" key={reply.id} data-own={own}>
                    <header><strong>{own ? 'Bạn' : reply.role === 'teacher' ? 'Giám thị' : 'Học viên'}</strong>
                        {timeLabel(reply.sentAt) && <small>{timeLabel(reply.sentAt)}</small>}</header>
                    {reply.text && <p className="proctor-message-text">{reply.text}</p>}
                    {reply.attachment && <SupportAttachment examId={examId} requestId={request.id} reply={reply} />}
                </article>;
            })}
        </div>
        {isOpen && <div className="proctor-chat-composer">
            {allowAttachments && <label className="proctor-chat-attachment">Đính kèm hướng dẫn
                <input key={fileVersion} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt" disabled={busy} onChange={event => {
                    const next = event.target.files?.[0]; pending.current = null;
                    if (next && (!next.size || next.size > 2 * 1024 * 1024)) {
                        setError('Chọn tệp không rỗng, tối đa 2 MB.'); setFile(null); event.target.value = ''; return;
                    }
                    setError(''); setFile(next || null);
                }} /></label>}
            <div className="proctor-chat-input">
                <textarea aria-label="Trả lời yêu cầu" placeholder="Nhập tin nhắn…" readOnly={busy} maxLength={2000} rows={2} value={text}
                    onChange={event => setText(event.target.value)} onKeyDown={event => sendOnEnter(event, send)} />
                <button type="button" className="proctor-primary" disabled={busy || (!text.trim() && !file)} onClick={send}
                    aria-label="Gửi tin nhắn"><SendOutlined aria-hidden="true" /></button>
            </div>
        </div>}
        {error && <p role="alert" className="proctor-chat-error">{error}</p>}
    </div>;
}

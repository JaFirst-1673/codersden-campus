import RequestConversation, { sendOnEnter } from './RequestConversation';
import './StudentRequests.css';
import { PlusOutlined, SendOutlined } from '@ant-design/icons';
import React, { useEffect, useRef, useState } from 'react';
import { monitoringApi } from '../services/proctoring/monitoringApi';

const STATUS = {
    pending: 'Chờ giám thị', working: 'Đang hỗ trợ', resolved: 'Đã xử lý',
    approved: 'Đã duyệt rời trang', rejected: 'Chưa được duyệt',
};
const KINDS = { help: 'Hỗ trợ', urgent: 'Sự cố khẩn', leave: 'Xin phép rời trang' };
const openRequest = request => ['pending', 'working'].includes(request.status);

export default function StudentRequests({
    examId, requests = [], messages = [], acknowledge, supportPaused = false,
    expanded = false, active = expanded, target = null,
}) {
    const [kind, setKind] = useState('help'), [text, setText] = useState(''), [minutes, setMinutes] = useState(2);
    const [busy, setBusy] = useState(false), [notice, setNotice] = useState(''), [error, setError] = useState('');
    const [selected, setSelected] = useState(null);
    const [localRequests, setLocalRequests] = useState([]);
    const pending = useRef(null);
    const acknowledged = useRef(new Set());

    const conversations = [...new Map([...localRequests, ...requests].map(request => [request.id, request])).values()]
        .sort((first, second) => second.createdAt - first.createdAt);
    const selectedId = selected?.target === target ? selected?.id : target?.id;
    const conversation = selectedId === 'new' ? null
        : conversations.find(request => request.id === selectedId) || conversations.find(openRequest) || conversations[0];
    const duplicate = conversations.find(request => request.kind === kind && openRequest(request));
    const invalidMinutes = kind === 'leave' && (!Number.isInteger(Number(minutes)) || Number(minutes) < 1 || Number(minutes) > 120);
    const blocked = busy || !text.trim() || invalidMinutes || Boolean(duplicate) || (supportPaused && kind !== 'urgent');

    useEffect(() => {
        if (!active) {
            acknowledged.current.clear();
            return;
        }
        if (!conversation?.replies || !acknowledge) return;
        const replyIds = new Set(conversation.replies.map(reply => `reply_${reply.id}`));
        for (const item of messages) {
            if (item.kind !== 'supportReply' || item.readAt || item.requestId !== conversation.id ||
                !replyIds.has(item.id) || acknowledged.current.has(item.id)) continue;
            acknowledged.current.add(item.id);
            acknowledge(item.id);
        }
    }, [active, acknowledge, conversation, messages]);

    const showConversation = id => {
        setSelected({ target, id });
        setNotice('');
        setError('');
    };

    const submit = async () => {
        if (blocked) return;
        const payload = { kind, text: text.trim(), minutes: Number(minutes) };
        const key = JSON.stringify(payload);
        if (pending.current?.key !== key) pending.current = { key, requestId: crypto.randomUUID() };
        const { requestId } = pending.current;
        setBusy(true); setNotice(''); setError('');
        try {
            const result = await monitoringApi(examId, 'requestHelp', { ...payload, requestId });
            const request = { id: requestId, ...payload, status: 'pending', createdAt: Date.now(), ...result };
            setLocalRequests(previous => [...previous, request]);
            setSelected({ target, id: request.id });
            setNotice(kind === 'leave' ? 'Hãy chờ giám thị duyệt trước khi rời trang.' : 'Đã gửi tin nhắn cho giám thị.');
            setText('');
            pending.current = null;
        } catch (exception) { setError(exception.message || 'Gửi chưa thành công. Hãy thử lại.'); }
        finally { setBusy(false); }
    };

    const heading = conversation?.kind === 'leave' ? `${KINDS.leave} · ${conversation.minutes} phút` : KINDS[conversation?.kind];
    const content = <>
        <div className="proctor-chat-toolbar">
            {conversations.length ? <label className="proctor-chat-picker">Cuộc trò chuyện
                <select value={conversation?.id || 'new'} disabled={busy} onChange={event => showConversation(event.target.value)}>
                    <option value="new">Tin nhắn mới</option>
                    {conversations.map(request => <option key={request.id} value={request.id}>
                        {KINDS[request.kind]} · {request.text?.slice(0, 45)}
                        {messages.some(item => item.kind === 'supportReply' && item.requestId === request.id && !item.readAt) ? ' · Tin mới' : ''}
                    </option>)}
                </select>
            </label> : <strong>Nhắn giám thị</strong>}
            {conversation && <button className="em-button" type="button" onClick={() => showConversation('new')}>
                <PlusOutlined aria-hidden="true" /> Tin mới
            </button>}
        </div>
        {conversation ? <>
            <header className="proctor-chat-heading">
                <strong>{heading}</strong>
                <span className="proctor-pill" data-state={conversation.status}>{STATUS[conversation.status]}</span>
            </header>
            <RequestConversation key={conversation.id} examId={examId} request={conversation} />
            {!openRequest(conversation) && <p className="proctor-chat-hint">Cuộc trò chuyện đã kết thúc. Chọn Tin mới nếu cần hỗ trợ thêm.</p>}
        </> : <>
            {supportPaused && <p className="proctor-chat-hint">Giám thị đang tạm dừng nhận yêu cầu mới. Bạn vẫn có thể báo sự cố khẩn.</p>}
            <div className="em-operations proctor-chat-start" role="group" aria-label="Tin nhắn mới">
                <div className="proctor-chat-topic">
                    <label>Loại yêu cầu<select disabled={busy} value={kind} onChange={event => setKind(event.target.value)}>
                        {Object.entries(KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select></label>
                    {kind === 'leave' && <label>Số phút<input disabled={busy} type="number" min="1" max="120" required
                        value={minutes} onChange={event => setMinutes(event.target.value)} /></label>}
                </div>
                {duplicate ? <p className="proctor-chat-hint">Bạn có cuộc trò chuyện đang mở.{' '}
                    <button className="em-button" type="button" onClick={() => showConversation(duplicate.id)}>Tiếp tục nhắn</button></p>
                    : <div className="proctor-chat-input">
                        <textarea aria-label="Nội dung tin nhắn" placeholder="Nhập tin nhắn…" readOnly={busy} maxLength={1000} rows={2}
                            value={text} onChange={event => setText(event.target.value)} onKeyDown={event => sendOnEnter(event, submit)} />
                        <button className="proctor-primary" type="button" onClick={submit} disabled={blocked} aria-label="Gửi yêu cầu">
                            <SendOutlined aria-hidden="true" />
                        </button>
                    </div>}
            </div>
        </>}
        {notice && <p className="proctor-chat-hint" role="status">{notice}</p>}
        {error && <p className="proctor-chat-error" role="alert">{error}</p>}
    </>;

    return expanded ? <section className="em-student-requests" aria-label="Nhắn giám thị">{content}</section>
        : <details className="em-student-requests"><summary>Nhắn giám thị</summary>{content}</details>;
}

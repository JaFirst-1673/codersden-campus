import React, { useRef, useState } from 'react';
import { Alert, Button, Input } from 'antd';
import {
    countSupportWords, MIN_SUPPORT_RESPONSE_WORDS, sendSupportResponse,
} from '../services/firebase/supportResponse';
import './SupportResponse.css';

export default function SupportResponseForm({ caseId }) {
    const [response, setResponse] = useState('');
    const [sending, setSending] = useState(false);
    const [error, setError] = useState('');
    const attempt = useRef(null);
    const pending = useRef(false);
    const count = countSupportWords(response);
    const handleSubmit = async event => {
        event.preventDefault();
        if (pending.current || count < MIN_SUPPORT_RESPONSE_WORDS) return;
        pending.current = true;
        setSending(true);
        setError('');
        const text = response.trim();
        if (attempt.current?.text !== text) attempt.current = { text, id: window.crypto.randomUUID() };
        try {
            await sendSupportResponse(caseId, text, attempt.current.id);
            attempt.current = null;
            setResponse('');
        } catch (err) {
            setError(err.message || 'Chưa gửi được phản hồi. Vui lòng thử lại.');
        } finally {
            pending.current = false;
            setSending(false);
        }
    };
    return <form className="support-response-form" onSubmit={handleSubmit}>
        <label htmlFor="support-response-text">Phản hồi của bạn</label>
        <Input.TextArea id="support-response-text" rows={5} value={response} maxLength={4000}
            onChange={event => setResponse(event.target.value)} disabled={sending}
            aria-describedby="support-response-help" />
        <div id="support-response-help" className="support-response-count">
            <span>Tối thiểu {MIN_SUPPORT_RESPONSE_WORDS} từ</span>
            <span>{count} từ đã nhập</span>
        </div>
        {error && <Alert showIcon type="error" message={error} role="alert" />}
        <div className="support-response-actions">
            <Button htmlType="submit" type="primary" loading={sending} disabled={count < MIN_SUPPORT_RESPONSE_WORDS}>Gửi phản hồi</Button>
        </div>
    </form>;
}

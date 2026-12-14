import { useCallback, useEffect, useRef, useState } from 'react';
import { monitoringApi } from '../services/proctoring/monitoringApi';

function preserveReceipts(incoming, previous, field) {
    const receipts = new Map(previous.filter(item => item[field]).map(item => [item.id, item[field]]));
    return incoming.map(item => item[field] || !receipts.has(item.id) ? item : { ...item, [field]: receipts.get(item.id) });
}

export default function useProctorInbox(examId, enabled = true) {
    const [messages, setMessages] = useState([]);
    const [health, setHealth] = useState(null);
    const [controls, setControls] = useState({});
    const [error, setError] = useState('');
    const session = useRef(null);
    useEffect(() => {
        setMessages([]); setHealth(null); setControls({}); setError('');
        if (!examId || !enabled) return;
        const current = {};
        session.current = current;
        let disposed = false, timer;
        const refresh = async () => {
            try {
                const data = await monitoringApi(examId, 'inbox');
                if (!disposed) {
                    setControls(previous => ({ loaded: true, advanced: data.advanced, recordingConsent: data.recordingConsent,
                        supportPaused: data.supportPaused === true, serverNow: data.serverNow, fetchedAt: Date.now(),
                        presence: preserveReceipts(data.presence || [], previous.presence || [], 'confirmedAt'),
                        saveChecks: data.saveChecks || [], requests: data.requests || [], questionNotices: data.questionNotices || {},
                        extraTimeSeconds: data.extraTimeSeconds || 0, leavePermission: data.leavePermission }));
                    setMessages(previous => preserveReceipts(data.messages || [], previous, 'readAt'));
                    setHealth(data.health); setError('');
                }
            } catch { if (!disposed) setError('Chưa nhận được dữ liệu giám thị. Kiểm tra mạng hoặc liên hệ giáo viên.'); }
            if (!disposed) timer = setTimeout(refresh, 5000);
        };
        refresh();
        return () => { disposed = true; session.current = null; clearTimeout(timer); };
    }, [examId, enabled]);
    const acknowledge = useCallback(async id => {
        const current = session.current;
        try {
            await monitoringApi(examId, 'ack', { messageId: id });
            if (session.current !== current) return;
            setError('');
            setMessages(prev => prev.map(m => m.id === id ? { ...m, readAt: Date.now() } : m));
        } catch { if (session.current === current) setError('Chưa xác nhận đã đọc được. Hãy thử lại.'); }
    }, [examId]);
    const confirmPresence = useCallback(async operationId => {
        const current = session.current;
        try {
            await monitoringApi(examId, 'confirmPresence', { operationId });
            if (session.current !== current) return false;
            setError('');
            setControls(prev => ({ ...prev, presence: (prev.presence || []).map(p => p.id === operationId ? { ...p, confirmedAt: Date.now() } : p) }));
            return true;
        } catch { if (session.current === current) setError('Chưa gửi được xác nhận có mặt. Hãy thử lại.'); return false; }
    }, [examId]);
    const recordingConsent = useCallback(async (accepted, revision) => {
        const result = await monitoringApi(examId, 'recordingConsent', { accepted, revision });
        setControls(prev => ({ ...prev, recordingConsent: result }));
    }, [examId]);
    return { messages, health, error, acknowledge, confirmPresence, setRecordingConsent: recordingConsent, ...controls };
}

import { monitorError } from '../services/proctoring/monitorError';
import { useEffect, useState } from 'react';
import { monitoringApi } from '../services/proctoring/monitoringApi';
export default function useExamDesk(examId, enabled) {
    const [data, setData] = useState({ requests: [], messages: [], announcements: [] });
    const [error, setError] = useState('');
    const [version, setVersion] = useState(0);
    useEffect(() => {
        if (!enabled || !examId) return;
        let disposed = false, timer, failures = 0;
        const poll = async () => {
            try { const response = await monitoringApi(examId, 'desk'); if (!disposed) { setData({ ...response, loaded: true, fetchedAt: Date.now() }); setError(''); failures = 0; } }
            catch (e) { failures++; if (!disposed) setError(monitorError(e, 'Điều hành')); }
            if (!disposed) timer = setTimeout(poll, Math.min(60000, 5000 * 2 ** failures));
        };
        poll();
        return () => { disposed = true; clearTimeout(timer); };
    }, [examId, enabled, version]);
    useEffect(() => { setData({ requests: [], messages: [], announcements: [] }); setError(''); }, [examId, enabled]);
    return { ...data, error, refresh: () => setVersion(v => v + 1) };
}

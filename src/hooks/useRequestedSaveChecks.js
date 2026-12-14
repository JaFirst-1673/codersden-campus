import { useEffect, useRef } from 'react';
import { monitoringApi } from '../services/proctoring/monitoringApi';
export default function useRequestedSaveChecks(examId, checks, enabled, saveProgress) {
    const tasks = useRef(new Map());
    const saveRef = useRef(saveProgress); saveRef.current = saveProgress;
    useEffect(() => {
        if (!enabled || !examId) return;
        let disposed = false;
        const process = async () => {
            for (const check of checks || []) {
                if (disposed || check.status !== 'pending') continue;
                const key = `${examId}_${check.id}`;
                let state = tasks.current.get(key);
                if (state?.busy || state?.done) continue;
                if (!state) { state = {}; tasks.current.set(key, state); }
                state.busy = true;
                try {
                    if (!state.result) {
                        try { await saveRef.current(check.id); state.result = { ok: true }; }
                        catch (e) { state.result = { ok: false, error: e.message || 'Không lưu được đáp án.' }; }
                    }
                    await monitoringApi(examId, 'saveCheckResult', { checkId: check.id, ...state.result });
                    state.done = true;
                } catch { /* Keep the result and retry the receipt on the next inbox poll. */ }
                finally { state.busy = false; }
            }
        };
        process();
        return () => { disposed = true; };
    }, [examId, checks, enabled]);
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLearnerIdentity, useLearnerWork } from './useLearnerStudy';
import { examOpensAt, hasWorkSchedule } from '../utils/learnerWorkStatus';

const day = 86400000;
const empty = [];

export function reminderWindow(items, results, uid, now) {
    const reminders = [];
    let next = Infinity;
    for (const exam of items) {
        if (!hasWorkSchedule(exam) || results.has(exam.key)) continue;
        const open = examOpensAt(exam);
        if (open <= now) continue;
        if (open - day > now) {
            next = Math.min(next, open - day);
            continue;
        }
        next = Math.min(next, open);
        const key = JSON.stringify(['exam-reminder', uid, exam.key, open]);
        reminders.push({ key, receiverId: uid, localExam: true, type: 'exam', examId: exam.key,
            createdAt: open - day, title: 'Bài thi sắp mở', examTitle: exam.title, className: exam.className,
            message: (exam.title || 'Bài thi') + ' mở lúc ' + new Date(open).toLocaleString('vi-VN', {
                timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short',
            }) + ' (giờ Việt Nam).' });
    }
    return { reminders, next };
}

export default function useExamReminders() {
    const identity = useLearnerIdentity();
    const uid = identity.parentView ? null : identity.studentId;
    const { items, results, loading, error } = useLearnerWork('exam', { ...identity, studentId: uid });
    const [clock, refresh] = useState(Date.now);
    const [changes, setChanges] = useState({});
    useEffect(() => { refresh(Date.now()); }, [items, uid]);
    const { reminders, next } = useMemo(() => {
        if (!uid || loading || error) return { reminders: empty, next: Infinity };
        return reminderWindow(items, results, uid, clock);
    }, [uid, items, results, loading, error, clock]);
    useEffect(() => {
        if (!uid) return;
        const update = () => refresh(Date.now());
        const timer = Number.isFinite(next) ? setTimeout(update, Math.max(1, Math.min(2147483647, next - Date.now()))) : null;
        window.addEventListener('focus', update);
        window.addEventListener('storage', update);
        return () => {
            clearTimeout(timer);
            window.removeEventListener('storage', update);
            window.removeEventListener('focus', update);
        };
    }, [uid, next, clock]);
    const visible = useMemo(() => reminders.flatMap(item => {
        let state = changes[item.key];
        try { state = localStorage.getItem(item.key) || state; } catch { /* private browsing */ }
        return state === 'hidden' ? [] : [{ ...item, isRead: state === 'read' }];
    }), [reminders, changes]);
    const mark = useCallback((item, state) => {
        try { localStorage.setItem(item.key, state); } catch { /* retain for this session */ }
        setChanges(previous => ({ ...previous, [item.key]: state }));
    }, []);
    return { visible, mark };
}

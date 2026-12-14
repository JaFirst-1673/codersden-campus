import { useEffect, useState } from 'react';
import { examClosesAt, examOpensAt, workTime } from '../utils/learnerWorkStatus';

export default function useExamScheduleClock(exams, submissions) {
    const [clock, setClock] = useState(Date.now);
    useEffect(() => {
        const next = exams.reduce((earliest, exam) => {
            const open = examOpensAt(exam);
            const close = examClosesAt(exam);
            if (open > clock) earliest = Math.min(earliest, open);
            if (close > clock) earliest = Math.min(earliest, close);
            const due = workTime(exam.dueDate);
            if (due >= clock) earliest = Math.min(earliest, due + 1);
            const result = submissions?.get(exam.key);
            // A returned assignment remains open through the last millisecond of its own deadline.
            if (result?.status === 'returned') {
                const deadline = workTime(result.resubmitBy);
                if (deadline >= clock) earliest = Math.min(earliest, deadline + 1);
            }
            return earliest;
        }, Infinity);
        if (!Number.isFinite(next)) return undefined;
        const timeout = setTimeout(() => setClock(Date.now()), Math.min(2147483647, Math.max(0, next - Date.now())));
        return () => clearTimeout(timeout);
    }, [exams, clock, submissions]);
    return Math.max(clock, Date.now());
}

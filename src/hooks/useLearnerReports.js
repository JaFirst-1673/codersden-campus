import { useEffect, useState } from 'react';
import { REPORT_SESSIONS } from '../utils/reportSchedule';
import { reportSignature, subscribeReportSignatures } from '../services/firebase/reportSignature';

export default function useLearnerReports(studentId, items) {
    const [signatureState, setSignatures] = useState(null);
    const signedReports = signatureState && signatureState.studentId === studentId ? signatureState.rows : null;
    const signatureError = signatureState && signatureState.studentId === studentId && signatureState.error;
    useEffect(() => {
        if (!studentId) return;
        return subscribeReportSignatures(studentId, rows => setSignatures({ studentId, rows }),
            () => setSignatures({ studentId, error: true }));
    }, [studentId]);

    const reports = [...items].reverse().filter(lesson => lesson.status === 'completed'
        && REPORT_SESSIONS.includes(Number(lesson.buoi))).map(lesson => {
        const report = lesson.periodicStudentReports?.[studentId];
        const published = report?.isPublished === true;
        const receipt = reportSignature(report, signedReports?.get(lesson.key), lesson);
        return { lesson, published, signed: Boolean(receipt), automatic: Boolean(receipt?.automatic),
            pending: Boolean(signedReports && published && !receipt) };
    });
    return { reports, signedReports, signatureError, pending: reports.filter(row => row.pending) };
}

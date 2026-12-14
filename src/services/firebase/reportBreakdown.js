import { getFunctions, httpsCallable } from 'firebase/functions';
import { attachBreakdown } from '../../utils/reportPresentation';

export async function detailedGrades(lessonId, studentId, grades = []) {
    if (!grades.length) return grades;
    const read = httpsCallable(getFunctions(), 'readReportBreakdown');
    const { data } = await read({ lessonId, studentId });
    return attachBreakdown(grades, data);
}

import { getFunctions, httpsCallable } from 'firebase/functions';

export async function listStudentCertificates(studentId) {
    const { data } = await httpsCallable(getFunctions(), 'listStudentCertificates')({ studentId });
    return data;
}

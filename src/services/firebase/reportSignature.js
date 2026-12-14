import { collection, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { autoConfirmed } from '../../utils/reportConfirmation';
import { db } from '../../firebaseConfig';

const signaturePath = studentId => `learnerReportSignatures/${studentId}/items`;

export function reportVersion(report) {
    return report?.publicationVersion || String(report?.lastUpdated?.toMillis?.() ?? 'legacy');
}

export function reportSignature(report, signature, lesson) {
    if (report?.isPublished !== true) return undefined;
    if (signature?.version === reportVersion(report)) return signature;
    return autoConfirmed(report, lesson) ? { automatic: true } : undefined;
}

export function subscribeReportSignatures(studentId, onData, onError) {
    return onSnapshot(collection(db, signaturePath(studentId)), snapshot => {
        onData(new Map(snapshot.docs.map(row => [row.id, row.data()])));
    }, onError);
}

export function subscribeReportSignature(studentId, lessonId, onData, onError) {
    return onSnapshot(doc(db, signaturePath(studentId), lessonId), { includeMetadataChanges: true }, snapshot => {
        onData(snapshot.data(), snapshot.metadata.fromCache);
    }, onError);
}

export async function readReportSignature(studentId, lessonId, report, lesson) {
    if (report?.isPublished !== true) return undefined;
    const row = await getDoc(doc(db, signaturePath(studentId), lessonId));
    return reportSignature(report, row.data(), lesson);
}

export async function signLearnerReport(studentId, lessonId, report, lesson) {
    const sign = httpsCallable(getFunctions(), 'signLearnerReport');
    await sign({ lessonId, version: reportVersion(report), confirmed: true });
    return readReportSignature(studentId, lessonId, report, lesson);
}

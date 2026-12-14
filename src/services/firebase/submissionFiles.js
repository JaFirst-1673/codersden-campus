import { getApp } from 'firebase/app';
import { getFunctions, httpsCallable } from 'firebase/functions';

const privatePath = /^(assignment_submissions|exam_submissions|capstone_submissions)\//;

export function submissionFileUrl(path) {
    const url = new URL('/submission-file', window.location.origin);
    url.searchParams.set('path', path);
    return url.href;
}

export function submissionFilePath(value) {
    try {
        const url = new URL(value);
        const prefix = `/v0/b/${getApp().options.storageBucket}/o/`;
        const path = url.origin === window.location.origin && url.pathname === '/submission-file' ? url.searchParams.get('path')
            : url.hostname === 'firebasestorage.googleapis.com' && url.pathname.startsWith(prefix)
                ? decodeURIComponent(url.pathname.slice(prefix.length)) : null;
        return path && privatePath.test(path) ? path : null;
    } catch { return null; }
}

export function submissionFileHref(value) {
    const path = submissionFilePath(value);
    return path ? submissionFileUrl(path) : value;
}

export async function requestSubmissionFile(path) {
    const result = await httpsCallable(getFunctions(), 'submissionFileAccess')({ path });
    return result.data.url;
}


export async function authorizeProtectedSubmissionUpload(kind, workId, file, targetStudentId) {
    const { data } = await httpsCallable(getFunctions(), 'authorizeProtectedSubmissionUpload')({
        kind, workId, name: file.name, bytes: file.size,
        ...(targetStudentId ? { targetStudentId } : {}),
    });
    return data.path;
}

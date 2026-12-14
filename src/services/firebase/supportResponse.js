import { getFunctions, httpsCallable } from 'firebase/functions';

export const MIN_SUPPORT_RESPONSE_WORDS = 26;

export const countSupportWords = text =>
    (text.match(/\S+/gu) || []).filter(word => /[\p{L}\p{N}]/u.test(word)).length;

export function requiresSupportResponse(item) {
    return !item.leaveExempt && (item.requiresResponse ?? ['academic_warning', 'warning', 'parent_call'].includes(item.caseType))
        && !['done', 'closed', 'rejected'].includes(item.status) && !item.studentRespondedAt;
}

export function sendSupportResponse(caseId, response, responseId) {
    return httpsCallable(getFunctions(), 'submitSupportResponse')({ caseId, response, responseId });
}

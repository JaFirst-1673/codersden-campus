const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { FieldValue } = require('firebase-admin/firestore');
const { requireAccount } = require('./access');
const { roles } = require('./proctoring/policy');
const { escapeHtml } = require('./educationMailRichText');

const wordCount = text => (text.match(/\S+/gu) || []).filter(word => /[\p{L}\p{N}]/u.test(word)).length;

function requiresSupportResponse(item) {
  return !item.leaveExempt && (item.requiresResponse ?? ['academic_warning', 'warning', 'parent_call'].includes(item.caseType))
    && !['done', 'closed', 'rejected'].includes(item.status) && !item.studentRespondedAt;
}

async function assertSupportResponsesComplete(db, uid, transaction) {
  const cases = db.collection('risk_cases').where('studentId', '==', uid);
  const snapshot = await (transaction ? transaction.get(cases) : cases.get());
  if (snapshot.docs.some(doc => requiresSupportResponse(doc.data()))) {
    throw new HttpsError('failed-precondition', 'Hãy phản hồi hồ sơ hỗ trợ trước khi vào bài thi.');
  }
}

async function submitSupportResponse(request) {
  const { db, uid, user } = await requireAccount(request, ['student', 'parent']);
  return saveSupportResponse(db, uid, user, request.data || {});
}

async function saveSupportResponse(db, uid, user, { caseId, response, responseId }) {
  const validId = value => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);
  const text = typeof response === 'string' ? response.trim() : '';
  if (!validId(caseId) || !validId(responseId) || text.length > 4000 || wordCount(text) < 26) {
    throw new HttpsError('invalid-argument', 'Phản hồi phải có ít nhất 26 từ và tối đa 4.000 ký tự.');
  }
  const isStudent = roles(user).includes('student');
  const studentId = isStudent ? uid : user.studentId;
  const ref = db.collection('risk_cases').doc(caseId);
  await db.runTransaction(async transaction => {
    const item = (await transaction.get(ref)).data();
    if (!item || item.studentId !== studentId) throw new HttpsError('permission-denied', 'Bạn không thể phản hồi hồ sơ này.');
    const id = `RESP-${uid}-${responseId}`;
    if (item.progressLogs?.some(log => log.id === id)) return;
    const log = {
      id, authorId: uid, note: escapeHtml(text).replace(/\r\n?|\n/g, '<br>'),
      createdBy: user.displayName || user.name || (isStudent ? 'Học viên' : 'Phụ huynh'),
      createdAt: new Date(), isStudentResponse: true, responderRole: isStudent ? 'student' : 'parent',
    };
    transaction.update(ref, {
      progressLogs: FieldValue.arrayUnion(log),
      updatedAt: FieldValue.serverTimestamp(),
      ...(isStudent ? { studentRespondedAt: FieldValue.serverTimestamp() } : {}),
    });
  });
  return { success: true };
}

exports.submitSupportResponse = onCall(submitSupportResponse);
exports.wordCount = wordCount;
exports.requiresSupportResponse = requiresSupportResponse;
exports.assertSupportResponsesComplete = assertSupportResponsesComplete;
exports.saveSupportResponse = saveSupportResponse;

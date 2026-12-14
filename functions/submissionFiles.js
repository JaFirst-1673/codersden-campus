const { downloadAttachment } = require('./privateFile');
const { getStorage } = require('firebase-admin/storage');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { id, roles, canMonitor } = require('./proctoring/policy');
const { isPublished } = require('./examPaper');

const workCollections = {
  assignment_submissions: 'assignments', exam_submissions: 'exams', capstone_submissions: 'capstone_projects',
};

function storedPath(value, bucketName) {
  try {
    const url = new URL(value);
    if (url.pathname === '/submission-file') return url.searchParams.get('path');
    if (url.hostname === 'firebasestorage.googleapis.com' && url.pathname.startsWith(`/v0/b/${bucketName}/o/`)) {
      return decodeURIComponent(url.pathname.slice(`/v0/b/${bucketName}/o/`.length));
    }
  } catch { return null; }
  return null;
}

async function canDownload(db, uid, user, path, bucketName) {
  const [kind, workId, ownerId] = path.split('/');
  const accountRoles = roles(user);
  if (uid === ownerId || accountRoles.includes('admin')) return true;

  const fields = ['classId', 'teacherId', 'teacherIds'];
  if (kind === 'capstone_submissions') fields.push('type', 'groups');
  const [workSnap] = await db.getAll(db.doc(`${workCollections[kind]}/${workId}`), { fieldMask: fields });
  const work = workSnap.data();
  if (!work) return false;
  if (accountRoles.includes('teacher')) {
    const [classSnap] = work.classId ? await db.getAll(db.doc(`classes/${id(work.classId)}`),
      { fieldMask: ['teacherId', 'teacherIds'] }) : [];
    const classroom = classSnap?.data();
    if (canMonitor(uid, user, work, classroom || {})) return true;
  }

  const learner = accountRoles.includes('student') ? uid : accountRoles.includes('parent') ? user.studentId : null;
  if (!learner) return false;
  if (kind === 'capstone_submissions') {
    const assignedToGroup = work.type === 'GROUP' && (work.groups || []).some(group =>
      group.memberIds?.includes(ownerId) && group.memberIds.includes(learner));
    if (learner !== ownerId && !assignedToGroup) return false;
    const submissions = await db.collection('capstone_submissions').where('projectId', '==', workId)
      .select('memberIds', 'zipFileUrl').get();
    return submissions.docs.some(doc => {
      const { memberIds, zipFileUrl } = doc.data();
      return memberIds?.includes(learner) && storedPath(zipFileUrl, bucketName) === path;
    });
  }
  if (learner !== ownerId) return false;
  const [collection, field] = kind === 'exam_submissions' ? ['examResults', 'examId'] : ['submissions', 'assignmentId'];
  const fileFields = kind === 'exam_submissions'
    ? ['status', 'isPublished', 'gradedAt', 'answers.fileLinkAnswer']
    : ['status', 'answers.fileUploadAnswer.url'];
  const records = await db.collection(collection).where(field, '==', workId).where('studentId', '==', learner)
    .select(...fileFields).get();
  if (kind === 'assignment_submissions') {
    if (records.docs.some(doc => doc.data().status !== 'draft' && storedPath(doc.data().answers?.fileUploadAnswer?.url, bucketName) === path)) return true;
    const history = await db.doc(`submissions/${workId}_${learner}`).collection('attempts').select('answers.fileUploadAnswer.url').get();
    return history.docs.some(doc => storedPath(doc.data().answers?.fileUploadAnswer?.url, bucketName) === path);
  }
  return records.docs.some(doc => {
    const record = doc.data();
    return isPublished(record) && storedPath(record.answers?.fileLinkAnswer, bucketName) === path;
  });
}

exports.submissionFileAccess = onCall({ enforceAppCheck: true }, async request => {
  const { db, uid, user } = await requireAccount(request);
  const path = request.data?.path;
  if (typeof path !== 'string' || Buffer.byteLength(path) > 1024 || /[\p{Cc}\\]/u.test(path)) {
    throw new HttpsError('invalid-argument', 'Đường dẫn tệp không hợp lệ.');
  }
  const [kind, workId, ownerId, name, ...rest] = path.split('/');
  if (!Object.hasOwn(workCollections, kind) || !name || ['.', '..'].includes(name) || rest.length) {
    throw new HttpsError('invalid-argument', 'Đường dẫn tệp không hợp lệ.');
  }
  id(workId);
  id(ownerId);
  const bucket = getStorage().bucket();
  if (!await canDownload(db, uid, user, path, bucket.name)) throw new HttpsError('permission-denied', 'Bạn không có quyền tải tệp này.');
  const file = bucket.file(path);
  const [metadata] = await file.getMetadata().catch(error => {
    if (error.code === 404) throw new HttpsError('not-found', 'Tệp này không còn trên hệ thống.');
    throw error;
  });
  return downloadAttachment(file, metadata, name);
});

exports.canDownload = canDownload;

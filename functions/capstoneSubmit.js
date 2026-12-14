const { assertGroupSubmit } = require('./capstonePermission');
const { createHash } = require('node:crypto');
const { HttpsError, onCall } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { id } = require('./proctoring/policy');
const { isStudentEligible } = require('./studentPause');

const textFields = ['projectName','summary','problemStatement','solution','teamRoles','linkDemo','linkCode','thumbnailUrl','zipFileUrl','zipFileName'];

function parseSubmission(payload) {
  const fields = {};
  for (const key of textFields) {
    const value = payload[key] ?? '';
    if (typeof value !== 'string') throw new HttpsError('invalid-argument', 'Nội dung bài nộp không hợp lệ.');
    fields[key] = value.trim();
  }
  fields.projectName ||= 'Dự án chưa đặt tên';
  for (const key of ['linkDemo', 'linkCode', 'thumbnailUrl']) {
    if (fields[key] && !['http:', 'https:'].includes(URL.parse(fields[key])?.protocol)) {
      throw new HttpsError('invalid-argument', 'Liên kết đồ án phải bắt đầu bằng http:// hoặc https://.');
    }
  }
  const tags = payload.techTags ?? [];
  if (!Array.isArray(tags) || tags.length > 30 || tags.some(tag => typeof tag !== 'string' || tag.length > 100) ||
      Buffer.byteLength(JSON.stringify(fields)) > 350_000) {
    throw new HttpsError('invalid-argument', 'Nội dung bài nộp không hợp lệ hoặc quá dài.');
  }
  return { ...fields, techTags: tags };
}

exports.submitLearnerCapstone = onCall({ enforceAppCheck: true }, async request => {
  const { db, uid } = await requireAccount(request, ['student']);
  const projectId = id(request.data?.projectId);
  const data = parseSubmission(request.data);
  return db.runTransaction(async tx => {
    const project = (await tx.get(db.doc(`capstone_projects/${projectId}`))).data();
    const classroom = project?.classId && (await tx.get(db.doc(`classes/${id(project.classId)}`))).data();
    if (!classroom?.studentIds?.includes(uid) || !isStudentEligible(classroom, uid, { ...project, date: project.date ?? project.deadline }, 'project')) {
      throw new HttpsError('permission-denied', 'Bạn không thuộc danh sách nộp bài của đồ án này.');
    }
    if (project.status === 'completed') throw new HttpsError('failed-precondition', 'Đồ án đã kết thúc.');
    const group = project.type === 'GROUP' ? project.groups?.find(row => row.memberIds?.includes(uid)) : null;
    assertGroupSubmit(project, uid, false);
    const memberIds = group ? [...new Set(group.memberIds)] : [uid];
    const ownerId = group?.leaderId || uid;
    if (memberIds.some(studentId => !classroom.studentIds.includes(studentId))) {
      throw new HttpsError('failed-precondition', 'Danh sách nhóm đã thay đổi. Vui lòng liên hệ giáo viên.');
    }
    if (project.requiresWeeklyProgress) {
      const total = Number(project.weeklyProgressCount) || 4;
      const records = await tx.get(db.collection('weekly_progress_reports').where('projectId','==',projectId).where('ownerId','==',ownerId));
      const weeks = new Set(records.docs.map(record => Number(record.data().weekNumber)));
      if (!Array.from({ length: total }, (_, index) => index + 1).every(week => weeks.has(week))) {
        throw new HttpsError('failed-precondition', 'Hãy nộp đủ phiếu tiến độ tuần trước khi nộp đồ án.');
      }
    }
    const key = createHash('sha256').update(JSON.stringify([projectId, ownerId])).digest('hex');
    const collection = db.collection('capstone_submissions');
    const existing = await tx.get(collection.doc(key));
    const legacy = existing.exists ? null : await tx.get(collection.where('projectId','==',projectId));
    const match = existing.exists ? existing : legacy.docs.find(snapshot => {
      const ids = snapshot.data().memberIds || [];
      return ids.length === memberIds.length && memberIds.every(studentId => ids.includes(studentId));
    });
    if (match?.data().isPublished === true) throw new HttpsError('failed-precondition', 'Bài nộp đã được công bố điểm.');
    if (match && !match.data().memberIds?.includes(uid)) throw new HttpsError('permission-denied', 'Thành viên nhóm đã thay đổi.');
    assertGroupSubmit(project, uid, Boolean(match));
    if (group && Object.hasOwn(request.data, 'baseSubmission')) {
      const base = request.data.baseSubmission;
      if ((match?.id ?? null) !== (base?.key ?? null) ||
          (match?.data().submittedAt ?? null) !== (base?.submittedAt ?? null)) {
        throw new HttpsError('aborted', 'Bài nhóm vừa được cập nhật. Hãy mở lại bài mới nhất trước khi lưu.');
      }
    }
    if (data.zipFileUrl && data.zipFileUrl !== match?.data().zipFileUrl) {
      let path;
      try {
        const url = new URL(data.zipFileUrl);
        if (url.pathname === '/submission-file') path = url.searchParams.get('path');
      } catch {}
      if (!path?.startsWith(`capstone_submissions/${projectId}/${uid}/`)) {
        throw new HttpsError('invalid-argument', 'Tệp đính kèm không thuộc bài nộp này.');
      }
    }
    const submittedAt = new Date().toISOString();
    if (group) data.submittedBy = uid;
    if (match) tx.update(match.ref, { ...data, memberIds, submittedAt });
    else tx.create(collection.doc(key), { ...data, projectId, memberIds, studentId: ownerId, votes: 0, submittedAt });
    return { key: match?.id || key };
  });
});

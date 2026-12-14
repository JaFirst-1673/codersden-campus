const { createHash } = require('node:crypto');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { id } = require('./proctoring/policy');

const reportFields = ['teamName', 'industry', 'demoPerson', 'evidence', 'difficulties', 'nextWeekPlan', 'understoodNote'];

function formValues(values) {
  const text = value => typeof value === 'string' ? value : '';
  const members = Array.isArray(values?.members) ? values.members.map(row => ({ name: text(row?.name), role: text(row?.role) })) : [];
  const checklist = Array.isArray(values?.checklist) ? values.checklist.map(row => ({
    item: text(row?.item),
    status: ['done', 'inprogress', 'notdone'].includes(row?.status) ? row.status : 'notdone',
  })) : [];
  const completionPercent = values?.completionPercent ?? 0;
  if (!text(values?.teamName).trim() || !members.length || members.some(row => !row.name.trim()) ||
      !checklist.length || checklist.some(row => !row.item.trim()) ||
      !Number.isFinite(completionPercent) || completionPercent < 0 || completionPercent > 100) {
    throw new HttpsError('invalid-argument', 'Kiểm tra tên nhóm, tên thành viên, checklist và phần trăm hoàn thành.');
  }
  const content = {
    ...Object.fromEntries(reportFields.map(field => [field, text(values[field])])),
    members, checklist, completionPercent,
    ragStatus: ['green', 'amber', 'red'].includes(values.ragStatus) ? values.ragStatus : 'green',
    understoodLogic: values.understoodLogic !== false,
  };
  if (Buffer.byteLength(JSON.stringify(content)) > 700000) {
    throw new HttpsError('invalid-argument', 'Nội dung phiếu quá dài. Hãy rút gọn rồi thử nộp lại.');
  }
  return content;
}

exports.weeklyProgress = onCall(async request => {
  const { db, uid } = await requireAccount(request, ['student']);
  const { action, projectId: inputId, weekNumber, version, values } = request.data || {};
  const projectId = id(inputId, 'Đồ án');
  if (!['list', 'save'].includes(action)) throw new HttpsError('invalid-argument', 'Thao tác không hợp lệ.');
  const content = action === 'save' ? formValues(values) : null;
  const collection = db.collection('weekly_progress_reports');
  const projectRef = db.doc(`capstone_projects/${projectId}`);

  return db.runTransaction(async tx => {
    const project = (await tx.get(projectRef)).data();
    if (!project?.classId || !project.requiresWeeklyProgress) {
      throw new HttpsError('failed-precondition', 'Đồ án chưa mở phiếu báo cáo tiến độ.');
    }
    const classroom = (await tx.get(db.doc(`classes/${id(project.classId)}`))).data() || {};
    if (!classroom.studentIds?.includes(uid)) throw new HttpsError('permission-denied', 'Bạn không thuộc lớp của đồ án này.');
    const group = project.type === 'GROUP' && project.groups?.find(item => item.memberIds?.includes(uid));
    const ownerId = project.type === 'GROUP' ? group?.leaderId : uid;
    if (!ownerId) throw new HttpsError('permission-denied', 'Bạn chưa được xếp vào nhóm có nhóm trưởng.');
    const total = Number(project.weeklyProgressCount) || 4;

    const query = collection.where('projectId', '==', projectId).where('ownerId', '==', ownerId);
    const snapshot = await tx.get(query);
    const reports = new Map();
    for (const document of snapshot.docs) {
      const report = document.data();
      const week = Number(report.weekNumber);
      if (!Number.isInteger(week) || week < 1 || week > total) continue;
      const existing = reports.get(week);
      if (!existing || (report.submittedAt || '') > (existing.data().submittedAt || '')) reports.set(week, document);
    }
    if (action === 'list') {
      return { reports: [...reports.entries()].sort(([a], [b]) => a - b)
        .map(([week, document]) => ({ ...document.data(), key: document.id, weekNumber: week })) };
    }
    if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > total ||
        !(version === null || (Number.isInteger(version) && version >= 0))) {
      throw new HttpsError('invalid-argument', 'Tuần báo cáo hoặc phiên bản phiếu không hợp lệ.');
    }
    const existing = reports.get(weekNumber);
    const previous = existing?.data();
    if (!previous && weekNumber > 1 && !reports.has(weekNumber - 1)) {
      throw new HttpsError('failed-precondition', 'Hãy nộp phiếu tuần trước trước khi mở tuần này.');
    }
    if (version !== (previous ? (previous.studentRevision ?? 0) : null)) {
      throw new HttpsError('aborted', 'Phiếu vừa được thành viên khác cập nhật. Nội dung bạn nhập vẫn ở đây. Sao chép phần cần giữ rồi mở lại phiếu để xem bản mới.');
    }
    const stableId = createHash('sha256').update(JSON.stringify([projectId, ownerId, weekNumber])).digest('hex');
    const ref = existing?.ref || collection.doc(stableId);
    const next = {
      ...content, projectId, ownerId, weekNumber, classId: project.classId, hocPhan: project.hocPhan ?? null,
      submittedBy: uid, submittedAt: new Date().toISOString(), studentRevision: (previous?.studentRevision ?? 0) + 1,
    };
    if (existing) tx.update(ref, next);
    else tx.create(ref, next);
    return { report: { ...previous, ...next, key: ref.id } };
  });
});

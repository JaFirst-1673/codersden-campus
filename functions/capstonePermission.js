const { HttpsError } = require('firebase-functions/v2/https');

function assertGroupSubmit(project, uid, hasSubmission) {
  if (project.type !== 'GROUP') return;
  const group = project.groups?.find(row => row.memberIds?.includes(uid));
  if (!group?.leaderId || !group.memberIds.includes(group.leaderId)) {
    throw new HttpsError('failed-precondition', 'Giáo viên cần phân nhóm và chọn nhóm trưởng trước khi nộp đồ án.');
  }
  if (uid === group.leaderId || project.groupSubmissionPolicy === 'all') return;
  if (project.groupSubmissionPolicy === 'leader' || hasSubmission) {
    throw new HttpsError('permission-denied', hasSubmission
      ? 'Chỉ nhóm trưởng được cập nhật bài nộp của nhóm.' : 'Chỉ nhóm trưởng được nộp bài.');
  }
}
module.exports = { assertGroupSubmit };

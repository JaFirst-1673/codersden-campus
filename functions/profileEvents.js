const { FieldValue } = require('firebase-admin/firestore');
const labels = {
  displayName: 'Họ tên',
  birthDate: 'Ngày sinh',
  phoneNumber: 'Điện thoại',
  schoolName: 'Trường học',
  contactEmail: 'Email liên hệ',
};
const titles = {
  first: 'Hoàn tất hồ sơ',
  change: 'Cập nhật hồ sơ',
  upload: 'Gửi ảnh mới',
  manual: 'Cần duyệt ảnh',
  appeal: 'Xin xem lại ảnh',
  retake: 'Gợi ý chụp lại',
  approved: 'Đã duyệt ảnh',
  auto: 'AI đã duyệt ảnh',
  rejected: 'Yêu cầu thay ảnh',
  restore: 'Khôi phục thông tin',
  portrait: 'Khôi phục ảnh',
};
function record(tx, db, studentId, kind, extra = {}) {
  const ref = db.collection('profileEvents').doc();
  if (extra.fields)
    extra = { ...extra, ...require('./profileHistory').protect(studentId, ref.id, kind, extra.fields) };
  tx.create(ref, {
    studentId,
    kind,
    actor: studentId,
    ...extra,
    at: FieldValue.serverTimestamp(),
  });
}
function changes(before, next) {
  return Object.entries(next)
    .filter(([key, value]) => Object.hasOwn(labels, key) && before[key] !== value)
    .map(([key, value]) => ({ key, from: before[key] ?? '', to: value }));
}
function approvedPhoto(account, review) {
  if (
    account?.studentPhoto?.status !== 'approved' ||
    !account.photoURL ||
    account.photoURL !== account.studentPhoto.url
  )
    return null;
  if (review?.status !== 'approved') return review?.previous?.url === account.photoURL ? review.previous : null;
  if (!review.publishedPath || !review.fileName) return null;
  return {
    url: account.photoURL,
    publishedPath: review.publishedPath,
    fileName: review.fileName,
    sha256: review.sha256 || '',
  };
}
module.exports = { record, changes, labels, titles, approvedPhoto };

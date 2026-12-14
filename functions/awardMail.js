const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { gmailUser, gmailAppPassword } = require('./secrets');
const { loadStudentNotificationEmails } = require('./notificationEmail');
const { roles } = require('./proctoring/policy');
const titles = {
  completion: 'Hoàn thành học phần',
  excellent: 'Thành tích xuất sắc',
  pcap_module: 'Hoàn thành module PCAP',
  course: 'Hoàn thành khóa học',
  project: 'Đồ án nổi bật',
  contest: 'Thành tích cuộc thi',
  custom: 'Ghi nhận thành tích',
};
const encouragement = {
  completion:
    'Mỗi bài tập em hoàn thành là một bước tiến. Hãy chọn một kỹ năng vừa học và thử dùng nó trong dự án tiếp theo nhé!',
  excellent:
    'Kết quả xuất sắc này là thành quả của những lần em thử, sửa lỗi và kiên trì tìm lời giải. Thầy rất tự hào về em!',
  course: 'Em đã đi trọn một khóa học. Hãy lưu lại chứng chỉ này và cả sản phẩm mà em tự hào nhất nhé!',
  pcap_module:
    'Em vừa hoàn thành một chặng ôn luyện Python tại Coder’s Den. Hãy thử giải thích một câu khó cho bạn cùng học nhé!',
  project:
    'Chúc mừng em! Hãy đưa sản phẩm này vào hồ sơ cá nhân và kể lại cách em giải quyết phần khó nhất của đồ án nhé!',
  contest:
    'Chúc mừng em đã ghi dấu ấn trong cuộc thi. Hãy giữ lại lời giải mà em tâm đắc nhất để chia sẻ cùng các bạn nhé!',
  custom:
    'Thầy cô rất vui khi thấy nỗ lực của em được ghi nhận. Hãy lưu lại cột mốc này và tiếp tục khám phá những điều em yêu thích nhé!',
};
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
function renderAwardMail(c) {
  const k = Object.hasOwn(titles, c.category) ? c.category : 'custom';
  const title = c.customTitle || c.design?.titles?.[k] || titles[k];
  const name = c.studentName || 'Học viên';
  const label = c.moduleName
    ? 'Module ' + c.moduleNumber + ' · ' + c.moduleName
    : [c.courseName, c.hocPhan ? 'Học phần ' + c.hocPhan : ''].filter(Boolean).join(' · ');
  const date = new Date(c.issuedAt?.toMillis?.() ?? c.issuedAt).toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const url = 'https://codersden.tech/my-certificates?award=' + encodeURIComponent(c.certCode);
  const subject = require('./campusMail').subjectLine('Chúc mừng em! ' + title);
  const disclaimer = 'Chứng chỉ ghi nhận kết quả học tập tốt tại Coder’s Den, không có giá trị pháp lý.';
  const text = [
    'Chúc mừng ' + name + '!',
    title,
    label,
    ...(k === 'contest' && c.skills ? [c.skills] : []),
    encouragement[k],
    date,
    c.certCode,
    url,
    disclaimer,
  ].join('\n');
  const kind =
    k === 'custom' ? (Object.hasOwn(titles, c.layout) && c.layout !== 'custom' ? c.layout : 'excellent') : k;
  const html = require('./awardMailLayouts')({
    kind,
    custom: k === 'custom',
    name: esc(name),
    title: esc(title),
    label: esc(kind === 'completion' && c.hocPhan ? c.courseName : label),
    date: esc(date),
    code: esc(c.certCode),
    copy: esc(encouragement[k]),
    url: esc(url),
    disclaimer,
    chapter: esc(c.hocPhan),
    achievement: k === 'contest' ? esc(c.skills) : '',
  });
  return { subject, text, html };
}
function sampleMail(category, design = {}) {
  return renderAwardMail({
    category,
    design,
    studentName: 'Nguyễn Minh Anh',
    skills: category === 'contest' ? 'Giải Nhì · Bảng Python Junior' : '',
    certCode: 'CERT-DEMO-2026-001',
    issuedAt: Date.now(),
    hocPhan: ['completion', 'excellent'].includes(category) ? 7 : null,
    courseName:
      {
        project: 'Ứng dụng quản lý thư viện',
        contest: 'Thử thách lập trình Python',
        pcap_module: 'Module 1 · Modules and Packages',
      }[category] || 'Lập trình Web với Python & Django',
  });
}
async function deliver(ref, send) {
  const db = ref.firestore;
  const job = await db.runTransaction(async (tx) => {
    const row = (await tx.get(ref)).data();
    if (row?.action !== 'issue' || row.mailState !== 'pending') return;
    const cert = (await tx.get(db.doc('certificates/' + row.code))).data();
    if (
      cert?.status !== 'active' ||
      cert.studentId !== row.award.studentId ||
      !(cert.design.email ?? cert.design.notify)
    ) {
      tx.update(ref, { mailState: 'cancelled' });
      return;
    }
    const user = (await tx.get(db.doc('users/' + cert.studentId))).data();
    if (!user || !roles(user).includes('student') || user.disabled === true) {
      tx.update(ref, { mailState: 'cancelled' });
      return;
    }
    const emails = await loadStudentNotificationEmails(
      { collection: (n) => db.collection(n), getAll: (...args) => tx.getAll(...args) },
      new Map([[cert.studentId, user]]),
    );
    const to = emails.get(cert.studentId);
    tx.update(ref, { mailState: to ? 'sending' : 'missing' });
    if (to) return { to, ...renderAwardMail(cert), privateLog: true, timeoutMs: 18000 };
  });
  if (!job) return;
  const result = await send(job).catch(() => ({ success: false }));
  await ref.update({ mailState: result?.success ? 'sent' : 'failed' });
}
exports.awardMail = onDocumentCreated(
  { document: 'awardAudit/{eventId}', secrets: [gmailUser, gmailAppPassword], retry: true, timeoutSeconds: 90 },
  async (e) => {
    if (e.data?.data()?.mailState === 'pending') await deliver(e.data.ref, require('./emailHelpers').sendEmail);
  },
);
module.exports.sampleMail = sampleMail;
module.exports.renderAwardMail = renderAwardMail;
module.exports.deliver = deliver;

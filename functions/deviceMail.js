const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { gmailUser, gmailAppPassword } = require('./secrets');
const { loadStudentNotificationEmails } = require('./notificationEmail');
const { frame, subjectLine, action, esc } = require('./campusMail');
const messages = {
  pending: ['Có thiết bị mới xin truy cập', 'Thiết bị này đang chờ quản trị viên duyệt. Thiết bị đã liên kết vẫn dùng được.'],
  added: ['Đã duyệt thêm trình duyệt', 'Bạn có thể dùng trình duyệt này. Các trình duyệt đã duyệt trước đó vẫn được giữ quyền truy cập.'],
  approved: ['Đã duyệt thiết bị mới', 'Bạn có thể mở Campus trên thiết bị mới. Tất cả trình duyệt cũ đã bị ngắt quyền truy cập.'],
  rejected: ['Yêu cầu đổi thiết bị đã bị từ chối', 'Hãy dùng thiết bị đã liên kết. Nếu cần đổi máy, bạn có thể liên hệ giáo viên để được hỗ trợ.'],
};

function renderDeviceMail({ status, label, code, at, added }, name) {
  const [title, intro] = messages[added ? 'added' : status];
  const time = new Date(at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const context = [label, code.toUpperCase(), time + ' (giờ Việt Nam)'].join(' · ');
  const help = 'Nếu bạn không thực hiện yêu cầu này, hãy báo ngay cho giáo viên và đổi mật khẩu Campus.';
  const url = 'https://codersden.tech/login';
  return {
    subject: subjectLine(title),
    text: [title, 'Chào ' + name + ',', intro, context, help, url].join('\n\n'),
    html: frame({ title, intro, name, tag: 'Thiết bị đăng nhập', warn: status !== 'approved',
      body: '<p style="padding:14px;background:#edf4ff;border-radius:10px;font-weight:bold">' + esc(context) +
        '</p><p>' + help + '</p>' + action('Mở Campus', url) }),
  };
}

// The device transaction queues only state changes. SMTP never blocks a login.
async function deliver(ref, send) {
  const db = ref.firestore;
  const job = await db.runTransaction(async tx => {
    const row = (await tx.get(ref)).data();
    if (row?.state !== 'queued') return;
    const { uid, status, requestId } = row;
    const user = (await tx.get(db.doc('users/' + uid))).data();
    const devices = (await tx.get(db.doc('studentDevices/' + uid))).data()?.devices || [];
    const device = devices.find(d => d.requestId === requestId && d.status === status && !d.reason);
    if (!user || user.accessSuspended || !device || (status === 'pending' && device.expiresAt <= Date.now())) {
      tx.update(ref, { state: 'cancelled' });
      return;
    }
    tx.update(ref, { state: 'sending' });
    return { row, user };
  });
  if (!job) return;
  let state = 'failed';
  try {
    const { row, user } = job;
    const emails = await loadStudentNotificationEmails(db, new Map([[row.uid, user]]));
    const to = emails.get(row.uid);
    if (!to) state = 'missing';
    else if ((await send({ to, ...renderDeviceMail(row, user.displayName || 'bạn'), privateLog: true, timeoutMs: 15000 })).success) state = 'sent';
  } finally {
    await ref.update({ state });
    if (state !== 'sent') console.warn('Device notification delivery', state);
  }
}
exports.renderDeviceMail = renderDeviceMail;
exports.deliver = deliver;
exports.deviceMail = onDocumentCreated({ document: 'deviceMailQueue/{eventId}', secrets: [gmailUser, gmailAppPassword] },
  event => event.data && deliver(event.data.ref, require('./emailHelpers').sendEmail));

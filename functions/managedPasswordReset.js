const { campusPasswordLink } = require('./campusPasswordLink');
const { accessUnavailable } = require('./passwordState');
const { randomBytes, randomUUID } = require('node:crypto');
const { getAuth } = require('firebase-admin/auth');
const { FieldValue } = require('firebase-admin/firestore');
const { HttpsError } = require('firebase-functions/v2/https');
const nodemailer = require('nodemailer');
const { gmailUser, gmailAppPassword } = require('./secrets');
const { normalizeNotificationEmail } = require('./notificationEmail');
const { renderAccountMail } = require('./accountMail');

async function resetManagedPassword({ db, ref, authorize, emailRequired = false, newPassword }) {
  const now = Date.now();
  const token = randomUUID();
  const { account, address } = await db.runTransaction(async tx => {
    const account = (await tx.get(ref)).data();
    await authorize(tx, account);
    if (accessUnavailable(account)) throw new HttpsError('failed-precondition', 'Tài khoản không sẵn sàng để cấp mật khẩu.');
    const address = normalizeNotificationEmail(account.personalEmail);
    if (emailRequired && !address) {
      throw new HttpsError('failed-precondition', 'Tài khoản chưa có email cá nhân. Hãy báo Admin.');
    }
    if (account.passwordResetLock?.recoverAt || account.passwordResetLock?.until > now) {
      throw new HttpsError('resource-exhausted', 'Tài khoản đang được cấp lại mật khẩu. Hãy thử lại sau.');
    }
    if (emailRequired && now - (account.passwordResetRequestedAt || 0) < 300000) {
      throw new HttpsError('resource-exhausted', 'Tài khoản vừa được gửi liên kết. Hãy thử lại sau 5 phút.');
    }
    tx.update(ref, { passwordResetLock: { token, until: now + 120000 } });
    return { account, address };
  });

  let emailSent = false;
  let prepared = false;

  try {
    const auth = getAuth();
    const login = await auth.getUser(ref.id);
    if (!login.email || login.disabled) {
      throw new HttpsError('failed-precondition', 'Tài khoản đăng nhập hiện không hoạt động.');
    }
    const temporaryPassword = newPassword || randomBytes(18).toString('base64url');
    const sender = address && gmailUser.value().trim();
    const mail = address && nodemailer.createTransport({
      service: 'gmail', auth: { user: sender, pass: gmailAppPassword.value().replace(/\s/g, '') },
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,
    });
    if (emailRequired) {
      try { await mail.verify(); }
      catch { throw new HttpsError('unavailable', 'Máy chủ email chưa sẵn sàng. Hãy thử lại sau.'); }
    }

    async function checkReset(tx) {
      const current = (await tx.get(ref)).data();
      await authorize(tx, current);
      if (accessUnavailable(current) || current.accessChangedAtSeconds !== account.accessChangedAtSeconds ||
          current.passwordResetLock?.token !== token ||
          !(current.passwordResetLock.until > Date.now()) || normalizeNotificationEmail(current.personalEmail) !== address) {
        throw new HttpsError('aborted', 'Thông tin tài khoản đã thay đổi. Hãy kiểm tra lại trước khi cấp mật khẩu.');
      }
    }
    if (mail && (!newPassword || emailRequired)) {
      await db.runTransaction(checkReset);
      const resetLink = campusPasswordLink(await auth.generatePasswordResetLink(login.email));
      const latest = await auth.getUser(ref.id);
      if (latest.disabled || latest.email !== login.email) {
        throw new HttpsError('aborted', 'Tài khoản đăng nhập đã thay đổi.');
      }
      await db.runTransaction(checkReset);
      const name = account.displayName || account.name || login.displayName || 'bạn';
      try {
        const result = await mail.sendMail({
          from: { name: 'Coder’s Den Campus', address: sender }, to: address,
          ...renderAccountMail({
            subject: 'Yêu cầu đặt lại mật khẩu',
            title: 'Tạo mật khẩu mới',
            name,
            intro: 'Quản trị viên hoặc điều phối viên đã gửi cho bạn liên kết để tự đặt mật khẩu mới.',
            credentials: [['Email đăng nhập', login.email]],
            actions: [{ label: 'Đặt mật khẩu mới', href: resetLink }],
            note: 'Liên kết chỉ dùng một lần. Mật khẩu hiện tại vẫn còn hiệu lực cho đến khi bạn hoàn tất.',
            footer: 'Nếu bạn không yêu cầu, hãy bỏ qua thư và báo cho giáo viên.',
          }),
        });
        emailSent = Boolean(result.accepted?.length);
      } catch {
        console.warn('Password reset email could not be confirmed.');
      }
      if (!emailSent) throw new HttpsError('unavailable', 'Chưa xác nhận gửi được liên kết. Mật khẩu hiện tại vẫn được giữ nguyên.');
      return { success: true, emailSent };
    }
    // Persist the recovery marker before issuing a temporary password. An ambiguous
    // Auth response must never silently remove the mandatory password change.
    const { passwordTime, settle, waitForLogin } = require('./passwordSync');
    const before = await passwordTime(ref.id);
    await db.runTransaction(async tx => {
      await checkReset(tx);
      const until = Date.now() + 120000;
      tx.update(ref, {
        passwordResetLock: { token, before, until, recoverAt: until, temporary: true, previousForce: !!account.forcePasswordChange },
        forcePasswordChange: true, updatedAt: new Date().toISOString(), password_hint: FieldValue.delete(),
      });
    });
    prepared = true;
    await auth.updateUser(ref.id, { password: temporaryPassword });
    const changedAt = Date.now();
    await auth.revokeRefreshTokens(ref.id).catch(() => console.warn('Could not revoke previous password sessions.'));
    let verified = false;
    try {
      const latestLogin = await auth.getUser(ref.id);
      if (latestLogin.disabled || latestLogin.email !== login.email) {
        throw new HttpsError('aborted', 'Tài khoản đăng nhập đã thay đổi. Hãy kiểm tra lại trước khi cấp mật khẩu.');
      }
      await db.runTransaction(checkReset);
      verified = true;
    } finally {
      if (!await settle(db, ref, token, changedAt) && verified) {
        throw new HttpsError('aborted', 'Trạng thái tài khoản đã thay đổi.');
      }
    }
    await waitForLogin(changedAt);
    return { success: true, emailSent: false, ...(!newPassword ? { temporaryPassword } : {}) };
  } finally {
    if (!prepared) await db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data();
      if (current?.passwordResetLock?.token !== token || current.passwordResetLock.temporary) return;
      tx.update(ref, { passwordResetLock: FieldValue.delete(),
        ...(emailSent ? { passwordResetRequestedAt: Date.now() } : {}),
      });
    }).catch(() => console.warn('Could not release password reset lock.'));
  }
}

module.exports = { resetManagedPassword };

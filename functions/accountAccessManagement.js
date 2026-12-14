const { randomUUID } = require('node:crypto');
const { getAuth } = require('firebase-admin/auth');
const { FieldValue } = require('firebase-admin/firestore');
const { HttpsError, onCall } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { id } = require('./proctoring/policy');

exports.setAccountAccess = onCall({ enforceAppCheck: true, timeoutSeconds: 45 }, async request => {
  const { db, uid } = await requireAccount(request, ['admin']);
  const target = id(request.data?.uid, 'Tài khoản');
  const suspended = request.data?.suspended;
  if (target === uid || typeof suspended !== 'boolean') {
    throw new HttpsError('invalid-argument', 'Chọn tài khoản khác và trạng thái truy cập hợp lệ.');
  }

  const ref = db.doc(`users/${target}`);
  const lease = { token: randomUUID(), until: Date.now() + 90000 };
  await db.runTransaction(async tx => {
    const profile = (await tx.get(ref)).data();
    if (!profile) throw new HttpsError('not-found', 'Không tìm thấy hồ sơ tài khoản.');
    if (profile.accessChangeLease?.until > Date.now()) {
      throw new HttpsError('aborted', 'Truy cập đang được cập nhật. Hãy thử lại sau.');
    }
    tx.update(ref, { accessChangeLease: lease, ...(suspended ? { accessSuspended: true } : {}) });
  });

  try {
    const auth = getAuth();
    await auth.updateUser(target, { disabled: suspended });
    if (suspended) await auth.revokeRefreshTokens(target);
    await db.runTransaction(async tx => {
      const profile = (await tx.get(ref)).data();
      if (profile?.accessChangeLease?.token !== lease.token) throw new HttpsError('aborted', 'Trạng thái khóa vừa thay đổi.');
      tx.update(ref, { accessSuspended: suspended, accessChangedAtSeconds: Math.floor(Date.now() / 1000) + 1,
        accessChangeLease: FieldValue.delete() });
      tx.set(db.collection('admin_audit_log').doc(), { action: suspended ? 'suspend-account' : 'resume-account',
        actorId: uid, targetId: target, createdAt: FieldValue.serverTimestamp() });
    });
    return { success: true };
  } finally {
    await db.runTransaction(async tx => {
      if ((await tx.get(ref)).data()?.accessChangeLease?.token === lease.token) tx.update(ref, { accessChangeLease: FieldValue.delete() });
    }).catch(() => console.warn('Could not release the account access lease.'));
  }
});

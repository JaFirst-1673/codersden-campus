const { getApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { HttpsError } = require('firebase-functions/v2/https');
const { randomUUID } = require('node:crypto');
const { transition } = require('./studentDevices');
const { accessUnavailable } = require('./passwordState');

// Only read the password modification time. Revocation time also changes on unrelated actions.
async function passwordTime(uid) {
  const app = getApp();
  const project = app.options.projectId || process.env.GCLOUD_PROJECT;
  const emulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const origin = emulator ? 'http://' + emulator + '/identitytoolkit.googleapis.com' : 'https://identitytoolkit.googleapis.com';
  const token = emulator ? 'owner' : (await app.options.credential.getAccessToken()).access_token;
  const response = await fetch(origin + '/v1/projects/' + project + '/accounts:lookup?fields=users(localId,passwordUpdatedAt)', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ localId: [uid] }), signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('Password timestamp unavailable');
  const user = (await response.json()).users?.[0];
  if (user?.localId !== uid) throw new Error('Account unavailable');
  const time = Number(user.passwordUpdatedAt || 0);
  if (!Number.isFinite(time)) throw new Error('Invalid password timestamp');
  return time;
}

async function settle(db, ref, token, changedAt) {
  return db.runTransaction(async tx => {
    const profile = (await tx.get(ref)).data();
    if (profile?.passwordResetLock?.token !== token) return false;
    const patch = { passwordResetLock: FieldValue.delete() };
    const lock = profile.passwordResetLock;
    if (lock.temporary) patch.forcePasswordChange = changedAt ? true : !!lock.previousForce;
    if (changedAt) {
      const devices = db.doc('studentDevices/' + ref.id);
      const record = (await tx.get(devices)).data();
      const cutoff = Math.max(profile.passwordChangedAtSeconds || 0, Math.floor(changedAt / 1000) + 1);
      if (record) {
        const result = transition(record, { type: 'passwordChanged' }, Date.now(), cutoff);
        tx.update(devices, { ...(result.record || {}), activity: [] });
      }
      Object.assign(patch, {
        passwordChangedAtSeconds: cutoff, forcePasswordChange: !!lock.temporary, password_hint: FieldValue.delete(),
        ...(profile.deviceRevision ? { deviceRevision: randomUUID(), browserSessions: FieldValue.delete() } : {}),
      });
    }
    tx.update(ref, patch);
    return true;
  });
}

async function reconcile(db, ref, lock, readTime = passwordTime) {
  const now = await readTime(ref.id);
  const changed = now > lock.before;
  await settle(db, ref, lock.token, changed ? now : 0);
  return changed;
}

// Save a recovery marker before contacting Auth. It never contains a password or reset link.
async function change(uid, validate, apply) {
  const db = getFirestore();
  const ref = db.doc('users/' + uid);
  const token = randomUUID();
  await db.runTransaction(async tx => {
    const profile = (await tx.get(ref)).data();
    if (accessUnavailable(profile) || profile.passwordResetLock?.recoverAt || profile.passwordResetLock?.until > Date.now()) {
      throw new HttpsError('aborted', 'Tài khoản đang được cập nhật. Hãy thử lại sau ít phút.');
    }
    validate(profile);
    tx.update(ref, { passwordResetLock: { token, until: Date.now() + 120000 } });
  });
  let armed = false;
  let changedAt;
  try {
    const before = await passwordTime(uid);
    await db.runTransaction(async tx => {
      const profile = (await tx.get(ref)).data();
      const lock = profile?.passwordResetLock;
      if (accessUnavailable(profile) || lock?.token !== token || lock.until <= Date.now()) {
        throw new HttpsError('aborted', 'Tài khoản vừa thay đổi. Hãy đăng nhập lại.');
      }
      validate(profile);
      tx.update(ref, { passwordResetLock: { ...lock, before, recoverAt: lock.until } });
    });
    armed = true;
    await apply();
    changedAt = Date.now();
  } catch (error) {
    // A timeout may happen after Auth applied the password. Leave that marker for recovery.
    if (!armed || (error instanceof HttpsError && error.code !== 'unavailable')) {
      await settle(db, ref, token, 0);
    }
    throw error;
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (await settle(db, ref, token, changedAt)) {
        await waitForLogin(changedAt);
        return { success: true };
      }
      break;
    } catch {
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
  throw new HttpsError('unavailable', 'Mật khẩu đã đổi. Campus đang đồng bộ, hãy đăng nhập lại sau ít phút.', { syncing: true });
}

// Never weaken the time boundary for sessions established before the password change.
async function waitForLogin(changedAt) {
  const remaining = (Math.floor(changedAt / 1000) + 1) * 1000 - Date.now();
  if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining + 50));
}

async function recoverDue(db, repair = reconcile) {
  const due = Date.now();
  let cursor;
  do {
    let query = db.collection('users').where('passwordResetLock.recoverAt', '<=', due)
      .orderBy('passwordResetLock.recoverAt').limit(50);
    if (cursor) query = query.startAfter(cursor);
    const page = await query.get();
    for (let i = 0; i < page.docs.length; i += 5) {
      await Promise.all(page.docs.slice(i, i + 5).map(async doc => {
        const lock = doc.data().passwordResetLock;
        try {
          await repair(db, doc.ref, lock);
        } catch {
          console.error('Password reconciliation deferred until next run');
          // A persistent failure must not occupy the front of every batch.
          await db.runTransaction(async tx => {
            const current = (await tx.get(doc.ref)).data()?.passwordResetLock;
            if (current?.token === lock.token) tx.update(doc.ref, {
              'passwordResetLock.recoverAt': Date.now() + 120000,
            });
          }).catch(() => console.warn('Could not defer password recovery'));
        }
      }));
    }
    cursor = page.docs.length === 50 ? page.docs[49] : null;
  } while (cursor);
}

exports.recoverPasswordChanges = onSchedule({ schedule: 'every 2 minutes', maxInstances: 1, timeoutSeconds: 540 },
  async () => recoverDue(getFirestore()));
exports.recoverDue = recoverDue;
exports.waitForLogin = waitForLogin;
exports.settle = settle;
exports.change = change;
exports.passwordTime = passwordTime;
exports.reconcile = reconcile;

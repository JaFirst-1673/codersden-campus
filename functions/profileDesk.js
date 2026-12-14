const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { requireAccount, requiresStudentPhoto } = require('./access');
const { id, roles } = require('./proctoring/policy');
const { record, labels, titles, approvedPhoto } = require('./profileEvents');
const { decide, avatarBytes } = require('./studentAvatar');
const settings = (db) => db.doc('profileControl/settings');
const month = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 7);
const defaults = { mode: 'assist', limit: 200, days: 30 };
const config = (snap) => ({ ...defaults, ...snap.data() });
const cutoff = (days) => new Date(Date.now() - days * 86400000);
const usage = (db) => db.doc('profileControl/' + month());
const urgent = (e) => e.fields?.some((f) => ['displayName', 'birthDate', 'contactEmail'].includes(f.key)) || false;
const { recover, masked } = require('./profileHistory');
const conflict = () => {
  throw new HttpsError('failed-precondition', 'Hồ sơ đã thay đổi hoặc hết hạn. Hãy tải lại để kiểm tra.');
};
async function notify(db, key, e) {
  const users = db.collection('users');
  const receivers = new Set();
  const student = ['approved', 'auto', 'rejected', 'retake', 'restore', 'portrait'].includes(e.kind);
  if (student) receivers.add(e.studentId);
  if (!['approved', 'rejected', 'restore', 'portrait'].includes(e.kind)) {
    const results = await Promise.all(
      [
        users.where('roles', 'array-contains', 'admin'),
        users.where('role', 'array-contains', 'admin'),
        users.where('role', '==', 'admin'),
      ].map((q) => q.select('role', 'roles', 'status').get()),
    );
    for (const result of results)
      for (const doc of result.docs)
        if (roles(doc.data()).includes('admin') && doc.data().status !== 'inactive') receivers.add(doc.id);
  }
  await Promise.all(
    [...receivers].map(async (receiverId) => {
      const own = receiverId === e.studentId;
      const message = own
        ? e.reason ||
          (['auto', 'approved'].includes(e.kind)
            ? 'Ảnh mới đã hiển thị trên hồ sơ của em.'
            : 'Em hãy kiểm tra lại hồ sơ nhé.')
        : e.fields?.map((f) => labels[f.key]).join(' · ') || 'Mở hồ sơ để xem chi tiết.';
      await db.runTransaction(async (tx) => {
        const ref = db.doc('notifications/profile_' + key + '_' + receiverId);
        const [student, log, existing] = await tx.getAll(
          db.doc('users/' + e.studentId),
          db.doc('profileEvents/' + key),
          ref,
        );
        if (!student.exists || !log.exists || existing.exists) return;
        tx.create(ref, {
          receiverId,
          type: own ? 'profile_result' : 'profile_review',
          profileId: e.studentId,
          studentId: e.studentId,
          title: (urgent(e) ? 'Ưu tiên · ' : '') + titles[e.kind],
          message,
          isRead: false,
          createdAt: e.at,
        });
      });
    }),
  );
}
async function analyzeUpload(db, key, e) {
  const ref = db.doc('studentAvatarReviews/' + e.studentId);
  const counter = usage(db);
  const event = db.doc('profileEvents/' + key);
  const job = await db.runTransaction(async (tx) => {
    const [photo, prefs, used, log] = await tx.getAll(ref, settings(db), counter, event);
    const r = photo.data(),
      cfg = config(prefs);
    if (!log.exists || r?.status !== 'pending' || r.fileName !== e.fileName || r.analysis || log.data().started)
      return;
    tx.update(event, { started: true });
    if (cfg.mode === 'off' || (used.data()?.count || 0) >= cfg.limit) return { skip: true };
    tx.set(counter, { count: FieldValue.increment(1) }, { merge: true });
    return { hash: r.sha256, mode: cfg.mode };
  });
  if (!job) return;
  let analysis = { kind: 'manual', message: 'Chuyển quản trị viên kiểm tra trực tiếp.' };
  if (!job.skip)
    try {
      const bytes = await avatarBytes(
        getStorage()
          .bucket()
          .file('student-avatar-uploads/' + e.studentId + '/' + e.fileName),
      );
      if (require('node:crypto').createHash('sha256').update(bytes).digest('hex') !== job.hash) throw Error();
      analysis = await require('./portraitQuality').analyze(bytes);
    } catch (err) {
      console.warn('Portrait fallback', err.code || 'analysis');
    }
  const auto = await db.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data();
    if (current?.status !== 'pending' || current.fileName !== e.fileName || current.analysis) return false;
    tx.update(ref, { analysis });
    if (job.mode === 'auto' && analysis.kind === 'pass') return true;
    if (!job.skip)
      record(tx, db, e.studentId, analysis.kind === 'retake' ? 'retake' : 'manual', {
        actor: 'campus-ai',
        reason: analysis.message,
        fileName: e.fileName,
      });
    return false;
  });
  if (auto)
    try {
      await decide(db, 'campus-ai', e.studentId, 'approve', e.fileName, '', true);
    } catch (err) {
      console.warn('Manual review required', err.code || 'approval');
    }
}
exports.processProfileEvent = onDocumentCreated(
  { document: 'profileEvents/{key}', memory: '512MiB', concurrency: 1, maxInstances: 2, retry: true },
  async (event) => {
    const e = event.data?.data();
    if (!e || e.at.toMillis() < cutoff(1).getTime()) return;
    const db = getFirestore();
    await Promise.all([
      notify(db, event.params.key, e),
      e.kind === 'upload' && analyzeUpload(db, event.params.key, e),
    ]);
  },
);
exports.expireProfileEvents = onSchedule({ schedule: 'every 24 hours', maxInstances: 1 }, async () => {
  const db = getFirestore();
  await require('./profileCleanup').retryPurges(db);
  const until = cutoff(config(await settings(db).get()).days);
  for (let page = 0; page < 10; page++) {
    const old = await db.collection('profileEvents').where('at', '<', until).limit(400).get();
    if (!old.size) break;
    const batch = db.batch();
    old.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
});
async function restore(db, uid, key) {
  return db.runTransaction(async (tx) => {
    const log = db.doc('profileEvents/' + id(key));
    const [snap, prefs] = await tx.getAll(log, settings(db));
    const e = snap.data();
    if (!e || e.restored || e.at.toMillis() < cutoff(config(prefs).days).getTime()) conflict();
    const sid = id(e.studentId);
    const [user, details, review] = await tx.getAll(
      db.doc('users/' + sid),
      db.doc('studentPersonalProfiles/' + sid),
      db.doc('studentAvatarReviews/' + sid),
    );
    if (!user.exists || !requiresStudentPhoto(user.data())) conflict();
    if (e.kind === 'change') {
      const fields = recover(e, key, { ...details.data(), displayName: user.data().displayName });
      if (!fields?.length || !fields.every((f) => f.from)) conflict();
      const personal = {};
      for (const { key, from, to } of fields) {
        if (!Object.hasOwn(labels, key) || (key === 'contactEmail' && user.data().personalEmail)) conflict();
        if (key === 'displayName') {
          if (user.data().displayName !== to) conflict();
          tx.update(user.ref, { displayName: from });
        } else {
          if (details.data()?.[key] !== to) conflict();
          personal[key] = from;
        }
      }
      if (Object.keys(personal).length)
        tx.update(details.ref, { ...personal, updatedAt: FieldValue.serverTimestamp() });
      record(tx, db, sid, 'restore', {
        actor: uid,
        fields: fields.map((f) => ({ ...f, from: f.to, to: f.from })),
      });
    } else {
      const p = e.previous;
      if (
        !p ||
        !review.exists ||
        review.data().fileName !== e.fileName ||
        review.data().status === 'pending' ||
        (user.data().photoURL || '') !== e.url ||
        !p.publishedPath.startsWith('profile-avatars/' + sid + '/')
      )
        conflict();
      const [exists] = await getStorage().bucket().file(p.publishedPath).exists();
      if (!exists) conflict();
      tx.update(user.ref, { photoURL: p.url, studentPhoto: { status: 'approved', url: p.url } });
      tx.set(review.ref, {
        fileName: p.fileName,
        publishedPath: p.publishedPath,
        sha256: p.sha256,
        status: 'approved',
        reviewedBy: uid,
        reviewedAt: FieldValue.serverTimestamp(),
      });
      record(tx, db, sid, 'portrait', {
        actor: uid,
        previous: approvedPhoto(user.data(), review.data()),
        fileName: p.fileName,
        url: p.url,
      });
    }
    tx.update(log, { restored: true, rollback: FieldValue.delete() });
    return { ok: true };
  });
}
exports.profileDesk = onCall(require('./profileHistory').historyOptions, async (request) => {
  const { action, studentId, key, mode, limit, days } = request.data || {};
  if (action === 'appeal') {
    const { db, uid, user } = await requireAccount(request, ['student']);
    if (!requiresStudentPhoto(user)) conflict();
    return db.runTransaction(async (tx) => {
      const ref = db.doc('studentAvatarReviews/' + uid);
      const r = (await tx.get(ref)).data();
      if (r?.status !== 'pending' || r.analysis?.kind !== 'retake' || r.appealed || r.fileName !== key) conflict();
      tx.update(ref, { appealed: true });
      record(tx, db, uid, 'appeal', { fileName: key });
      return { ok: true };
    });
  }
  const { db, uid } = await requireAccount(request, ['admin']);
  if (action === 'configure') {
    if (
      !['assist', 'off', 'auto'].includes(mode) ||
      !Number.isInteger(limit) ||
      limit < 0 ||
      limit > 2000 ||
      ![7, 30, 60].includes(days)
    )
      throw new HttpsError('invalid-argument', 'Cấu hình chưa hợp lệ.');
    await settings(db).set({ mode, limit, days, by: uid, at: FieldValue.serverTimestamp() });
    return { ok: true };
  }
  if (action === 'restore') return restore(db, uid, key);
  if (action !== 'list') throw new HttpsError('invalid-argument', 'Thao tác không hợp lệ.');
  const { mode: m, limit: l, days: d } = config(await settings(db).get());
  const sid = studentId ? id(studentId) : null;
  const events = db.collection('profileEvents');
  const [logs, waiting, used] = await Promise.all([
    sid
      ? events.where('studentId', '==', sid).get()
      : events.where('at', '>=', cutoff(d)).orderBy('at', 'desc').get(),
    sid
      ? db.doc('studentAvatarReviews/' + sid).get()
      : db
          .collection('studentAvatarReviews')
          .where('status', '==', 'pending')
          .select('analysis', 'appealed', 'submittedAt')
          .get(),
    usage(db).get(),
  ]);
  const rows = logs.docs
    .map((doc) => ({ ...doc.data(), key: doc.id }))
    .filter((e) => e.at.toMillis() >= cutoff(d).getTime())
    .sort((a, b) => b.at.toMillis() - a.at.toMillis());
  const queue = (sid ? [waiting].filter((doc) => doc.data()?.status === 'pending') : waiting.docs)
    .map((doc) => {
      const r = doc.data();
      return {
        studentId: doc.id,
        key: doc.id,
        title: r.appealed ? titles.appeal : r.analysis?.kind === 'retake' ? titles.retake : titles.manual,
        kind: 'pending',
        at: r.submittedAt?.toMillis() || 0,
        reason: r.analysis?.message || '',
        urgent: !!r.appealed,
      };
    })
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.at - b.at);
  return {
    mode: m,
    limit: l,
    days: d,
    used: used.data()?.count || 0,
    queue,
    auto: rows.filter((e) => e.kind === 'auto').length,
    changes: rows.filter((e) => e.fields).length,
    retakes: rows.filter((e) => ['retake', 'rejected'].includes(e.kind)).length,
    events: rows.map((e) => ({
      key: e.key,
      studentId: e.studentId,
      kind: e.kind,
      title: titles[e.kind],
      urgent: urgent(e),
      at: e.at.toMillis(),
      actor: e.actor,
      reason: sid ? e.reason || '' : '',
      recommendation: e.recommendation || '',
      fields: (e.fields || []).map((f) => ({
        label: labels[f.key],
        ...(sid ? { from: e.format ? f.from : masked(f.from), to: e.format ? f.to : masked(f.to) } : {}),
      })),
      restore:
        !!sid &&
        !e.restored &&
        !!(e.previous || (e.kind === 'change' && (e.format ? e.rollback : e.fields.every((f) => f.from)))),
    })),
  };
});

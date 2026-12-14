// Only operational profile records. Never touch Storage, enrollment or academic data.
const marker = (db, uid) => db.doc('profileControl/purge_' + uid);
async function purgeProfile(db, uid) {
  for (const [collection, field] of [
    ['profileEvents', 'studentId'],
    ['notifications', 'profileId'],
  ]) {
    const query = db.collection(collection).where(field, '==', uid).select().limit(300);
    for (;;) {
      const rows = await query.get();
      if (!rows.size) break;
      const batch = db.batch();
      for (const doc of rows.docs) batch.delete(doc.ref);
      await batch.commit();
      if (rows.size < 300) break;
    }
  }
  await marker(db, uid).delete();
}
async function retryPurges(db) {
  const pending = await db.collection('profileControl').where('pendingRemoval', '==', true).limit(100).get();
  for (const row of pending.docs) {
    const uid = row.data().uid;
    if (!uid || row.id !== 'purge_' + uid || (await db.doc('users/' + uid).get()).exists) continue;
    await purgeProfile(db, uid);
  }
}
module.exports = { marker, purgeProfile, retryPurges };

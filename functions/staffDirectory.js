const { getFirestore } = require('firebase-admin/firestore');
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { roles } = require('./proctoring/policy');

function directoryEntry(profile) {
  const accountRoles = roles(profile);
  const photo = profile.studentPhoto;
  const row = {
    displayName: profile.displayName || profile.name || '',
    role: accountRoles[0] || '',
    roles: accountRoles,
    status: profile.status || '',
  };
  if (typeof profile.studentCode === 'string') row.studentCode = profile.studentCode;
  if (typeof profile.photoURL === 'string' && (!accountRoles.includes('student') ||
      (photo?.status === 'approved' && photo.url === profile.photoURL))) row.photoURL = profile.photoURL;
  if (accountRoles.includes('student') && row.photoURL) row.studentPhoto = { status: 'approved', url: row.photoURL };
  if (accountRoles.includes('coordinator')) {
    if (Array.isArray(profile.coordinatorClassIds)) row.coordinatorClassIds = profile.coordinatorClassIds;
    if (Array.isArray(profile.coordinatorStudentIds)) row.coordinatorStudentIds = profile.coordinatorStudentIds;
  }
  return row;
}

exports.directoryEntry = directoryEntry;
exports.syncStaffDirectory = onDocumentWritten({ document: 'users/{uid}', retry: true }, async event => {
  const db = getFirestore();
  const source = db.doc(`users/${event.params.uid}`);
  const target = db.doc(`staffDirectory/${event.params.uid}`);
  await db.runTransaction(async tx => {
    const [profile, existing] = await tx.getAll(source, target);
    if (!profile.exists) {
      if (existing.exists) tx.delete(target);
      return;
    }
    const next = directoryEntry(profile.data());
    if (existing.exists && Object.keys(next).length === Object.keys(existing.data()).length &&
        Object.entries(next).every(([key, value]) => JSON.stringify(value) === JSON.stringify(existing.data()[key]))) return;
    tx.set(target, next);
  });
});

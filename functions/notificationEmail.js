const validEmail = value => typeof value === 'string' && value.length <= 254 &&
  /^[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[a-z0-9.-]+\.[a-z0-9-]+$/i.test(value);

function normalizeNotificationEmail(value) {
  const email = typeof value === 'string' ? value.trim() : '';
  return validEmail(email) ? email : '';
}

async function loadStudentNotificationEmails(db, accounts) {
  const emails = new Map();
  const missing = [];
  for (const [uid, account] of accounts) {
    if (!account) continue;
    const email = normalizeNotificationEmail(account.personalEmail);
    if (email) emails.set(uid, email);
    else missing.push(db.collection('studentPersonalProfiles').doc(uid));
  }
  if (missing.length) {
    const profiles = await db.getAll(...missing, { fieldMask: ['contactEmail'] });
    for (const profile of profiles) {
      const email = normalizeNotificationEmail(profile.data()?.contactEmail);
      if (email) emails.set(profile.id, email);
    }
  }
  return emails;
}

module.exports = { validEmail, normalizeNotificationEmail, loadStudentNotificationEmails };

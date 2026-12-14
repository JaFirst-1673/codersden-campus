const { roles } = require('./proctoring/policy');

const photoFields = ['photoURL', 'studentPhoto'];

function visiblePhoto(profile) {
  const url = profile?.photoURL;
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return null;
  const accountRoles = roles(profile);
  if (accountRoles.includes('student') && !accountRoles.some(role => ['admin', 'teacher', 'coordinator'].includes(role))
      && (profile.studentPhoto?.status !== 'approved' || profile.studentPhoto.url !== url)) return null;
  return url;
}

module.exports = { photoFields, visiblePhoto };

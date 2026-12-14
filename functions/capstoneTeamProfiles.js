const { HttpsError, onCall } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { id, roles } = require('./proctoring/policy');

exports.readCapstoneTeamProfiles = onCall(async request => {
  const { db, uid } = await requireAccount(request, ['student']);
  const projectId = id(request.data?.projectId, 'Đồ án');
  const project = (await db.doc(`capstone_projects/${projectId}`).get()).data();
  const classId = project?.classId;
  const classroom = typeof classId === 'string' && /^[\w-]{1,160}$/.test(classId)
    ? (await db.doc(`classes/${classId}`).get()).data() : null;
  if (!Array.isArray(classroom?.studentIds) || !classroom.studentIds.includes(uid)) {
    throw new HttpsError('permission-denied', 'Bạn không thuộc lớp của đồ án này.');
  }
  const group = project.type === 'GROUP' && Array.isArray(project.groups)
    ? project.groups.find(item => Array.isArray(item?.memberIds) && item.memberIds.includes(uid)) : null;
  const enrolled = new Set(classroom.studentIds);
  const memberIds = [...new Set(group?.memberIds ?? [])]
    .filter(memberId => memberId !== uid && typeof memberId === 'string' && /^[\w-]{1,160}$/.test(memberId) && enrolled.has(memberId));
  if (!memberIds.length) return [];
  const profiles = await db.getAll(...memberIds.map(memberId => db.doc(`users/${memberId}`)),
    { fieldMask: ['displayName', 'photoURL', 'studentPhoto', 'role', 'roles'] });
  return profiles.flatMap(snapshot => {
    const profile = snapshot.data();
    if (!profile || !roles(profile).includes('student')) return [];
    return [{
      key: snapshot.id,
      displayName: typeof profile.displayName === 'string' ? profile.displayName : '',
      photoURL: profile.studentPhoto?.status === 'approved' && profile.studentPhoto.url === profile.photoURL
        && typeof profile.photoURL === 'string' ? profile.photoURL : '',
    }];
  });
});

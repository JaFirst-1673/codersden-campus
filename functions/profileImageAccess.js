const { getStorage } = require('firebase-admin/storage');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { roles } = require('./proctoring/policy');
const { scopedClass } = require('./assistantScope');
const { activeAssistant } = require('./delegatedAttendance');
const { visiblePhoto } = require('./profilePhoto');
const { avatarBytes } = require('./studentAvatar');

function imagePath(url, bucket) {
  try {
    const parsed = new URL(url);
    const prefix = '/v0/b/' + bucket + '/o/';
    if (parsed.origin !== 'https://firebasestorage.googleapis.com' || !parsed.pathname.startsWith(prefix)) return null;
    const path = decodeURIComponent(parsed.pathname.slice(prefix.length));
    return /^profile-avatars\/[\w-]{1,160}\/[a-f0-9-]{36}\.jpg$/.test(path) ? path : null;
  } catch { return null; }
}

async function canView({ db, uid, user }, owner, profile) {
  const viewer = roles(user);
  if (uid === owner || viewer.some(role => ['admin','teacher'].includes(role))) return true;
  if (viewer.includes('parent') && user.studentId === owner) return true;
  if (viewer.includes('coordinator') && activeAssistant(user)) {
    const classes = await db.collection('classes').where('studentIds','array-contains',owner).select('studentIds').get();
    return classes.docs.some(row => user.coordinatorClassIds?.includes(row.id) &&
      scopedClass(user, row.data()).studentIds.includes(owner));
  }
  const learner = viewer.includes('student') ? uid : viewer.includes('parent') ? user.studentId : null;
  if (!learner) return false;
  const classes = await db.collection('classes').where('studentIds','array-contains',learner)
    .select('teacherId','teacherIds','studentIds').get();
  if (roles(profile).some(r => ['teacher','admin','coordinator'].includes(r))) {
    return classes.docs.some(row => row.data().teacherId === owner || row.data().teacherIds?.includes(owner));
  }
  if (uid !== learner || !roles(profile).includes('student')) return false;
  for (const row of classes.docs) {
    if (!row.data().studentIds.includes(owner)) continue;
    const projects = await db.collection('capstone_projects').where('classId','==',row.id).select('type','groups').get();
    if (projects.docs.some(doc => doc.data().type === 'GROUP' && doc.data().groups?.some(group =>
      Array.isArray(group.memberIds) && group.memberIds.includes(owner) && group.memberIds.includes(uid)))) return true;
  }
  return false;
}

async function readImage(bucket, path) {
  const bytes = await avatarBytes(bucket.file(path));
  return 'data:image/jpeg;base64,' + bytes.toString('base64');
}

exports.readProfileImage = onCall({ enforceAppCheck: true }, async request => {
  const account = await requireAccount(request, undefined, { allowCoordinator: true });
  const bucket = getStorage().bucket();
  const path = imagePath(request.data?.url, bucket.name);
  const denied = () => new HttpsError('permission-denied', 'Không thể xem ảnh đại diện này.');
  if (!path) throw denied();
  const owner = path.split('/')[1];
  const profile = owner === account.uid ? account.user : (await account.db.doc('users/' + owner).get()).data();
  if (!profile || imagePath(visiblePhoto(profile), bucket.name) !== path || !await canView(account, owner, profile)) throw denied();
  return { image: await readImage(bucket, path) };
});

exports.portfolioPhoto = async (uid, url) => {
  if (typeof url !== 'string' || !url.startsWith('https://firebasestorage.googleapis.com/')) return url;
  const bucket = getStorage().bucket();
  const path = imagePath(url, bucket.name);
  if (!path || path.split('/')[1] !== uid) return undefined;
  return readImage(bucket, path);
};

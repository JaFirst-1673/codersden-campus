const { protectFile } = require('./privateFile');

const internal = new Set([
  'assignment_submissions', 'exam_submissions', 'capstone_submissions',
  'exam-monitoring', 'exam-question-images', 'prompt_pages',
  'profile-avatars', 'student-avatar-uploads', 'admin-avatar-uploads',
]);

function policy(name) {
  if (!name || !name.includes('/') || name.endsWith('/')) return 'skip';
  const prefix = name.split('/')[0];
  return internal.has(prefix) ? 'private' : 'skip';
}

async function normalizeFile(file, metadata) {
  const mode = policy(file.name);
  if (mode === 'skip' || !metadata.generation || !metadata.metageneration) return false;
  const remove = mode === 'private' && !!metadata.metadata?.firebaseStorageDownloadTokens;
  if (!remove && metadata.cacheControl === 'private, no-store') return false;
  await protectFile(file, metadata);
  return true;
}

async function onNewFile(bucket, data) {
  if (data.bucket !== bucket.name || !data.generation || policy(data.name) === 'skip') return;
  const file = bucket.file(data.name);
  for (let n = 0; n < 3; n++) {
    try {
      const [current] = await file.getMetadata();
      if (String(current.generation) !== String(data.generation)) return;
      await normalizeFile(file, current);
      return;
    } catch (error) {
      if (Number(error.code) === 404) return;
      if (n === 2 || !(Number(error.code) === 412 || error.code === 'aborted')) throw error;
    }
  }
}
module.exports = { policy, normalizeFile, onNewFile };

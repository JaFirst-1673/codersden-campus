const { createHash } = require('node:crypto');
const { getApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { onDocumentWrittenWithAuthContext } = require('firebase-functions/v2/firestore');
const { canMonitor, roles } = require('./proctoring/policy');

const sources = ['exams','assignments','capstone_projects','learning_materials','question_bank','examAuthorDrafts'];
const fallbackBucket = 'student-management-fireb-a3829.firebasestorage.app';

function validPath(path) {
  if (typeof path !== 'string' || Buffer.byteLength(path) > 1024 || /[\p{Cc}\\]/u.test(path)) return false;
  const parts = path.split('/');
  if (parts.some(part => !part || part === '.' || part === '..')) return false;
  return (parts[0] === 'exam-question-images' && [2,3].includes(parts.length)) || (parts[0] === 'prompt_pages' && parts.length === 4);
}

function pathFromUrl(value, bucket) {
  try {
    const url = new URL(value);
    const prefix = `/v0/b/${bucket}/o/`;
    if (url.protocol !== 'https:' || url.hostname !== 'firebasestorage.googleapis.com' || !url.pathname.startsWith(prefix)) return null;
    const path = decodeURIComponent(url.pathname.slice(prefix.length));
    return validPath(path) ? path : null;
  } catch { return null; }
}

function mediaPaths(value, bucket) {
  const paths = new Set();
  function visit(field) {
    if (typeof field === 'string') {
      for (const [url] of field.matchAll(/https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^\s"'<>]+/g)) {
        const path = pathFromUrl(url, bucket);
        if (path) paths.add(path);
      }
    } else if (Array.isArray(field)) field.forEach(visit);
    else if (field && Object.getPrototypeOf(field) === Object.prototype) Object.values(field).forEach(visit);
  }
  visit(value);
  return paths;
}

const mediaKey = path => createHash('sha256').update(path).digest('hex');
const referenceKey = (collection, id) => createHash('sha256').update(JSON.stringify([collection,id])).digest('hex');
function mediaOwner(path) {
  const [folder, owner, ...rest] = path.split('/');
  return folder === 'prompt_pages' || (folder === 'exam-question-images' && rest.length === 1) ? owner : null;
}

const indexPath = path => `paperMediaIndex/${mediaKey(path)}/references`;

function syncMediaReferences(collection) {
  return onDocumentWrittenWithAuthContext({ document: `${collection}/{recordId}`, retry: true }, async event => {
    const bucket = getApp().options.storageBucket || fallbackBucket;
    const recordId = event.params.recordId;
    const key = referenceKey(collection, recordId);
    const db = getFirestore();
    // Read the live source on each page so late or duplicate events cannot restore deleted links.
    const affected = [...new Set([...mediaPaths(event.data?.before?.data(), bucket), ...mediaPaths(event.data?.after?.data(), bucket)])];
    const actor = typeof event.authId === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(event.authId) ? event.authId : null;
    const profile = actor && (await db.doc(`users/${actor}`).get()).data();
    const actorRoles = roles(profile || {});
    const after = mediaPaths(event.data?.after?.data(), bucket);
    for (const path of affected) {
      const ref = db.doc(`${indexPath(path)}/${key}`);
      const mayLink = after.has(path) && !!profile && (actorRoles.includes('admin') ||
        (actorRoles.includes('teacher') && (mediaOwner(path) === actor ||
          await hasStaffMediaReference(db, actor, profile, path, bucket))));
      await db.runTransaction(async tx => {
        const current = await tx.get(db.doc(`${collection}/${recordId}`));
        if (!mediaPaths(current.data(), bucket).has(path)) tx.delete(ref);
        else if (mayLink) tx.set(ref, { collection, recordId });
      });
    }
  });
}

async function hasStaffMediaReference(db, uid, user, path, bucket) {
  const refs = await db.collection(indexPath(path)).get();
  for (const reference of refs.docs) {
    const { collection, recordId } = reference.data();
    if (!sources.includes(collection) || typeof recordId !== 'string' || !recordId || recordId.includes('/')) continue;
    if (collection === 'examAuthorDrafts' && recordId !== uid) continue;
    const source = (await db.doc(`${collection}/${recordId}`).get()).data();
    if (!mediaPaths(source, bucket).has(path)) continue;
    if (collection === 'question_bank' || collection === 'examAuthorDrafts') return true;
    if (collection === 'learning_materials') {
      if (!source.subjectId) continue;
      const classrooms = db.collection('classes').where('subjectId', '==', source.subjectId);
      const [primary, coTeacher] = await Promise.all([
        classrooms.where('teacherId', '==', uid).limit(1).get(),
        classrooms.where('teacherIds', 'array-contains', uid).limit(1).get(),
      ]);
      if (!primary.empty || !coTeacher.empty) return true;
      continue;
    }
    const classroom = source.classId ? (await db.doc(`classes/${source.classId}`).get()).data() : null;
    if (collection === 'capstone_projects' && !source.classId) continue;
    if (canMonitor(uid, user, source, classroom)) return true;
  }
  return false;
}

async function hasBoundMedia(db, path, bucket, collection, recordId) {
  if (!sources.includes(collection)) return false;
  if (recordId === '*') {
    if (collection !== 'question_bank') return false;
    const refs = await db.collection(indexPath(path)).where('collection', '==', collection).get();
    for (const ref of refs.docs) {
      if (await hasBoundMedia(db, path, bucket, collection, ref.data().recordId)) return true;
    }
    return false;
  }
  if (typeof recordId !== 'string' || !recordId || recordId.includes('/')) return false;
  const ref = await db.doc(`${indexPath(path)}/${referenceKey(collection, recordId)}`).get();
  if (!ref.exists) return false;
  const source = await db.doc(`${collection}/${recordId}`).get();
  return mediaPaths(source.data(), bucket).has(path);
}

module.exports = { hasBoundMedia, mediaOwner, sources, fallbackBucket, validPath, pathFromUrl, mediaPaths, indexPath, referenceKey, syncMediaReferences, hasStaffMediaReference };

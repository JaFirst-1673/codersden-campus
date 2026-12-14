const { protectFile } = require('./privateFile');
const { getApps, getApp } = require('firebase-admin/app');
const { getStorage } = require('firebase-admin/storage');
const { createHmac, timingSafeEqual } = require('node:crypto');
const { defineSecret } = require('firebase-functions/params');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { id, roles } = require('./proctoring/policy');
const { fallbackBucket, validPath, pathFromUrl, mediaOwner, hasStaffMediaReference, hasBoundMedia } = require('./paperMediaIndex');

const paperMediaSecret = defineSecret('PAPER_MEDIA_SECRET');
const mediaOptions = { secrets: [paperMediaSecret] };
const ticketLifetime = 4 * 60 * 60 * 1000;
const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
function sign(payload) {
  return createHmac('sha256', paperMediaSecret.value()).update(payload).digest();
}

function protectPaperMedia(value, uid, expiresAt = Date.now() + ticketLifetime, source) {
  const bucket = getApps().length ? getApp().options.storageBucket || fallbackBucket : fallbackBucket;
  const tickets = new Map();
  const visit = field => {
    if (typeof field === 'string') {
      return field.replace(/https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^\s"'<>]+/g, url => {
        const path = pathFromUrl(url, bucket);
        if (!path) return url;
        if (!tickets.has(path)) {
          const payload = Buffer.from(JSON.stringify([uid, path, expiresAt, source])).toString('base64url');
          tickets.set(path, `/paper-media/${payload}.${sign(payload).toString('base64url')}`);
        }
        return tickets.get(path);
      });
    }
    if (Array.isArray(field)) return field.map(visit);
    if (field && Object.getPrototypeOf(field) === Object.prototype) {
      return Object.fromEntries(Object.entries(field).map(([key, child]) => [key, key === 'codeClass' ? child : visit(child)]));
    }
    return field;
  };
  return visit(value);
}

function verifyTicket(ticket, uid, path) {
  if (typeof ticket !== 'string' || ticket.length > 2600 || !/^[\w-]+\.[\w-]{43}$/.test(ticket)) return false;
  const [payload, signature] = ticket.split('.');
  if (!timingSafeEqual(sign(payload), Buffer.from(signature, 'base64url'))) return false;
  try {
    const [owner, allowedPath, expiresAt, source] = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return owner === uid && allowedPath === path && Number.isSafeInteger(expiresAt) && expiresAt > Date.now() &&
      Array.isArray(source) && source.length === 2 ? source : null;
  } catch { return false; }
}

async function canViewPdf(db, user, uid, scope, recordId, path, bucket) {
  const accountRoles = roles(user);
  const studentId = accountRoles.includes('student') ? uid : accountRoles.includes('parent') ? user.studentId : null;
  if (!studentId || !['material', 'capstone'].includes(scope)) return false;
  const collection = scope === 'material' ? 'learning_materials' : 'capstone_projects';
  const item = (await db.doc(`${collection}/${id(recordId)}`).get()).data();
  const pdf = scope === 'material' ? item?.materialPdf : item?.promptPdf;
  if (!pdf?.pages?.some(page => pathFromUrl(page.url, bucket) === path) || !await hasBoundMedia(db, path, bucket, collection, recordId)) return false;
  if (scope === 'capstone') {
    if (!item.classId) return false;
    const classroom = (await db.doc(`classes/${id(item.classId)}`).get()).data();
    return classroom?.studentIds?.includes(studentId);
  }
  if (!item.subjectId) return false;
  const classrooms = await db.collection('classes').where('studentIds', 'array-contains', studentId).select('subjectId').get();
  return classrooms.docs.some(doc => doc.data().subjectId === item.subjectId);
}

exports.paperMedia = onCall({ ...mediaOptions, enforceAppCheck: true, memory: '512MiB', concurrency: 12 }, async request => {
  const { db, uid, user } = await requireAccount(request);
  const { path, ticket, scope, recordId, finalizeUpload } = request.data || {};
  if (!validPath(path)) throw new HttpsError('invalid-argument', 'Đường dẫn ảnh không hợp lệ.');
  const bucket = getStorage().bucket();
  const accountRoles = roles(user);
  const admin = accountRoles.includes('admin');
  const teacher = accountRoles.includes('teacher');
  const ownsMedia = (admin || teacher) && mediaOwner(path) === uid;
  const source = verifyTicket(ticket, uid, path);
  const allowed = finalizeUpload === true
    ? ownsMedia
    : admin || ownsMedia ||
      (teacher && await hasStaffMediaReference(db, uid, user, path, bucket.name)) ||
      (source && await hasBoundMedia(db, path, bucket.name, ...source)) ||
      await canViewPdf(db, user, uid, scope, recordId, path, bucket.name);
  if (!allowed) throw new HttpsError('permission-denied', 'Bạn không có quyền xem tệp này.');
  const file = bucket.file(path);
  const [metadata] = await file.getMetadata().catch(error => {
    if (error.code === 404) throw new HttpsError('not-found', 'Tệp này không còn trên hệ thống.');
    throw error;
  });
  if (!imageTypes.has(metadata.contentType)) throw new HttpsError('failed-precondition', 'Định dạng ảnh không hợp lệ.');
  await protectFile(file, metadata);
  if (finalizeUpload === true) {
    return { url: `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}` };
  }
  if (Number(metadata.size) > 5 * 1024 * 1024) {
    throw new HttpsError('resource-exhausted', 'Ảnh vượt quá 5 MB.');
  }
  const [bytes] = await bucket.file(path, { generation: metadata.generation }).download();
  return { contentType: metadata.contentType, image: bytes.toString('base64') };
});

exports.mediaOptions = mediaOptions;
exports.protectPaperMedia = protectPaperMedia;

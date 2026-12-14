const { defineSecret } = require('firebase-functions/params');
const { randomBytes, createCipheriv, createDecipheriv, createHmac, hkdfSync } = require('node:crypto');

const historyKey = defineSecret('CAMPUS_PROFILE_HISTORY_KEY');
const historyOptions = { enforceAppCheck: true, secrets: [historyKey] };
function keys(studentId, eventId) {
  const secret = Buffer.from(historyKey.value() || '', 'base64');
  if (secret.length !== 32) throw new Error('Profile history key unavailable');
  const context = Buffer.from(JSON.stringify(['profile-history-v1', studentId, eventId]));
  const derive = (purpose) => hkdfSync('sha256', secret, context, purpose, 32);
  return { context, encryption: derive('rollback'), verification: derive('current') };
}
const digest = (secret, key, value) =>
  createHmac('sha256', secret)
    .update(JSON.stringify([key, value]))
    .digest('base64');
const masked = (v) => (!v ? 'Chưa có' : String(v).length < 6 ? '•••' : '•••' + String(v).slice(-2));

function protect(studentId, eventId, kind, fields) {
  const result = {
    format: 1,
    fields: fields.map(({ key, from, to }) => ({ key, from: masked(from), to: masked(to) })),
  };
  if (kind !== 'change' || !fields.length || !fields.every((f) => f.from)) return result;
  const { context, encryption, verification } = keys(studentId, eventId);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryption, iv);
  cipher.setAAD(context);
  const payload = fields.map(({ key, from, to }) => ({ key, from, expected: digest(verification, key, to) }));
  const bytes = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  result.rollback = Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64');
  return result;
}
function recover(event, eventId, current) {
  if (event.format === undefined) return event.fields;
  if (event.format !== 1 || !event.rollback) return null;
  const { context, encryption, verification } = keys(event.studentId, eventId);
  const bytes = Buffer.from(event.rollback, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', encryption, bytes.subarray(0, 12));
  decipher.setAuthTag(bytes.subarray(12, 28));
  decipher.setAAD(context);
  const payload = JSON.parse(
    Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'),
  );
  if (!payload.every(({ key, expected }) => expected === digest(verification, key, current[key]))) return null;
  return payload.map(({ key, from }) => ({ key, from, to: current[key] }));
}
module.exports = { historyOptions, protect, recover, masked };

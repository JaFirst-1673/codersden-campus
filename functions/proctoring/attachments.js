const { HttpsError } = require('firebase-functions/v2/https');
const { createHash } = require('crypto');
exports.parseAttachment = value => {
    const invalid = () => { throw new HttpsError('invalid-argument', 'Chỉ nhận PDF, PNG, JPEG, WebP hoặc TXT tối đa 2 MB.'); };
    if (!value || typeof value.base64 !== 'string' || value.base64.length > 2800000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value.base64)) invalid();
    const buffer = Buffer.from(value.base64, 'base64');
    if (!buffer.length || buffer.length > 2 * 1024 * 1024) invalid();
    const mime = value.mime;
    const valid = mime === 'application/pdf' ? buffer.subarray(0,5).toString() === '%PDF-'
        : mime === 'image/png' ? buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
        : mime === 'image/jpeg' ? buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255
        : mime === 'image/webp' ? buffer.subarray(0,4).toString() === 'RIFF' && buffer.subarray(8,12).toString() === 'WEBP'
        : mime === 'text/plain' ? !buffer.includes(0) && Buffer.from(buffer.toString('utf8'), 'utf8').equals(buffer) : false;
    if (!valid) invalid();
    let name = String(value.name || 'tai-lieu').replace(/[\\/\x00-\x1f\x7f]/g, '_').slice(0,160);
    const extension = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'text/plain': '.txt' }[mime];
    if (!name.toLowerCase().endsWith(extension)) name += extension;
    return { buffer, mime, name, size: buffer.length, hash: createHash('sha256').update(buffer).digest('hex') };
};

const { createPublicKey, verify, createHash } = require('node:crypto');
const { HttpsError } = require('firebase-functions/v2/https');

function deviceProof(request) {
  const { publicKey, signature, secret } = request.data;
  const token = request.rawRequest?.headers?.authorization?.replace(/^Bearer /i, '');
  try {
    if (!token || typeof publicKey !== 'string' || publicKey.length > 150 ||
        typeof signature !== 'string' || signature.length > 100) throw Error();
    const key = createPublicKey({ key: Buffer.from(publicKey, 'base64'), type: 'spki', format: 'der' });
    const hash = createHash('sha256').update(token).digest('hex');
    if (key.asymmetricKeyDetails?.namedCurve !== 'prime256v1' ||
        !verify('sha256', Buffer.from('campus-v2:' + secret + ':' + hash),
          { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64')) ) throw Error();
    return publicKey;
  } catch {
    throw new HttpsError('failed-precondition', 'Hãy tải lại trang để xác nhận thiết bị.');
  }
}

module.exports = { deviceProof };

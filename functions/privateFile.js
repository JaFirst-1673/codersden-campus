const { HttpsError } = require('firebase-functions/v2/https');

const cacheControl = 'private, no-store';

async function protectFile(file, metadata) {
  if (!metadata.generation || !metadata.metageneration) {
    throw new HttpsError('failed-precondition', 'Chưa xác định được phiên bản tệp.');
  }
  const removeToken = Boolean(metadata.metadata?.firebaseStorageDownloadTokens);
  if (!removeToken && metadata.cacheControl === cacheControl) return;
  try {
    await file.setMetadata({
      cacheControl,
      ...(removeToken ? { metadata: { firebaseStorageDownloadTokens: null } } : {}),
    }, { ifGenerationMatch: metadata.generation, ifMetagenerationMatch: metadata.metageneration });
  } catch (error) {
    if (Number(error.code) === 412) {
      // An upload event may finish the same protection while Campus opens the file.
      const [latest] = await file.getMetadata();
      if (latest.generation === metadata.generation && latest.cacheControl === cacheControl &&
          !latest.metadata?.firebaseStorageDownloadTokens) return;
      throw new HttpsError('aborted', 'Tệp vừa thay đổi. Vui lòng thử lại.');
    }
    throw error;
  }
}

async function downloadAttachment(file, metadata, name) {
  await protectFile(file, metadata);
  const displayName = name.replace(/^\d+_/, '').replace(/\p{Bidi_Control}/gu, '') || 'download';
  const encoded = encodeURIComponent(displayName).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16));
  const [url] = await file.getSignedUrl({
    version: 'v4', action: 'read', expires: Date.now() + 120000,
    queryParams: { generation: String(metadata.generation) },
    responseType: 'application/octet-stream',
    responseDisposition: "attachment; filename*=UTF-8''" + encoded,
  });
  return { url };
}

module.exports = { protectFile, downloadAttachment };

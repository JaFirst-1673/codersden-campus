const { protectFile, downloadAttachment } = require('./privateFile');

const meta = { generation: '123456789123456789', metageneration: '4' };
function fileFixture() {
  return { getMetadata: jest.fn().mockResolvedValue([{ generation: 'changed' }]), setMetadata: jest.fn().mockResolvedValue([]), getSignedUrl: jest.fn().mockResolvedValue(['signed']) };
}

test('removes persistent download tokens and restricts caching in one conditional update', async () => {
  const file = fileFixture();
  await protectFile(file, { ...meta, metadata: { firebaseStorageDownloadTokens: 'fixture' } });
  expect(file.setMetadata).toHaveBeenCalledWith({
    cacheControl: 'private, no-store', metadata: { firebaseStorageDownloadTokens: null },
  }, { ifGenerationMatch: meta.generation, ifMetagenerationMatch: '4' });
});

test('also sets no-store for token-free files and avoids redundant writes', async () => {
  const file = fileFixture();
  await protectFile(file, meta);
  await protectFile(file, { ...meta, cacheControl: 'private, no-store' });
  expect(file.setMetadata).toHaveBeenCalledTimes(1);
  expect(file.setMetadata.mock.calls[0][0]).toEqual({ cacheControl: 'private, no-store' });
});

test('signs only the checked file generation for a short, attachment-only download', async () => {
  const file = fileFixture();
  const start = Date.now();
  expect(await downloadAttachment(file, meta, '123_Bài\u202e (1).zip')).toEqual({ url: 'signed' });
  const [config] = file.getSignedUrl.mock.calls[0];
  expect(config).toMatchObject({
    queryParams: { generation: meta.generation }, responseType: 'application/octet-stream',
    responseDisposition: "attachment; filename*=UTF-8''B%C3%A0i%20%281%29.zip", action: 'read', version: 'v4',
  });
  expect(config.expires).toBeGreaterThanOrEqual(start + 120000);
  expect(config.expires).toBeLessThanOrEqual(Date.now() + 120000);
});

test('stops before signing on a conflicting metadata change or missing generation', async () => {
  const file = fileFixture();
  file.setMetadata.mockRejectedValueOnce({ code: 412 });
  await expect(downloadAttachment(file, meta, 'test.zip')).rejects.toMatchObject({ code: 'aborted' });
  await expect(downloadAttachment(file, {}, 'test.zip')).rejects.toMatchObject({ code: 'failed-precondition' });
  expect(file.getSignedUrl).not.toHaveBeenCalled();
});

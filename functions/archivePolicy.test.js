const { policy, normalizeFile, onNewFile } = require('./archivePolicy');
const metadata = { generation: '7', metageneration: '3', metadata: { firebaseStorageDownloadTokens: 'test' } };
const event = { bucket: 'demo', name: 'student-avatar-uploads/u/test.jpg', generation: '7' };
const fixture = () => {
  const file = { name: event.name, setMetadata: jest.fn(), getMetadata: jest.fn().mockResolvedValue([metadata]) };
  return { file, bucket: { name: 'demo', file: jest.fn(() => file) } };
};

test('private evidence and original portraits lose direct tokens even with no-store already set', async () => {
  for (const name of ['profile-avatars','student-avatar-uploads','exam-monitoring','exam_submissions','assignment_submissions',
    'capstone_submissions','admin-avatar-uploads','prompt_pages','exam-question-images']) {
    const { file } = fixture();
    file.name = name + '/x/test';
    await normalizeFile(file, { ...metadata, cacheControl: 'private, no-store' });
    expect(file.setMetadata.mock.calls[0][0].metadata.firebaseStorageDownloadTokens).toBeNull();
  }
});

test('unrelated paths, other buckets and replaced files are untouched', async () => {
  const { file, bucket } = fixture();
  expect(policy('unrelated/path')).toBe('skip');
  await onNewFile(bucket, {...event, bucket: 'another'});
  expect(bucket.file).not.toHaveBeenCalled();
  await onNewFile(bucket, {...event, generation: '5'});
  expect(file.setMetadata).not.toHaveBeenCalled();
});

test('concurrent finalization rechecks the current metadata and repeats safely', async () => {
  const { file, bucket } = fixture();
  file.setMetadata.mockRejectedValueOnce({ code: 412 });
  file.getMetadata.mockResolvedValueOnce([metadata]).mockResolvedValue([{ ...metadata, metadata: {}, cacheControl: 'private, no-store' }]);
  await onNewFile(bucket, event);
  await onNewFile(bucket, event);
  expect(file.setMetadata).toHaveBeenCalledTimes(1);
});

import { loadChunk } from './loadChunk';

test.each([{ name: 'ChunkLoadError' }, { code: 'CSS_CHUNK_LOAD_FAILED' }])('retries a transient download %p', async error => {
  const load = jest.fn().mockRejectedValueOnce(error).mockResolvedValue('ready');
  await expect(loadChunk(load)).resolves.toBe('ready');
  expect(load).toHaveBeenCalledTimes(2);
});

test('a persistent download failure stops after one retry', async () => {
  const error = { name: 'ChunkLoadError' };
  const load = jest.fn().mockRejectedValue(error);
  await expect(loadChunk(load)).rejects.toBe(error);
  expect(load).toHaveBeenCalledTimes(2);
});

test('does not replay other errors', async () => {
  const error = new Error('render');
  const load = jest.fn().mockRejectedValue(error);
  await expect(loadChunk(load)).rejects.toBe(error);
  expect(load).toHaveBeenCalledTimes(1);
});

import { lazy } from 'react';

// Retry only failed asset downloads. Never replay application actions or reload an exam.
export async function loadChunk(load) {
  try {
    return await load();
  } catch (error) {
    if (error?.name !== 'ChunkLoadError' && error?.code !== 'CSS_CHUNK_LOAD_FAILED') throw error;
    await new Promise(resolve => setTimeout(resolve, 450));
    return load();
  }
}

export const lazyWithRetry = load => lazy(() => loadChunk(load));

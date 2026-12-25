/**
 * Corpus bytes loader — the ONLY platform-divergent code in the data path.
 * Web fetches the static asset; Tauri asks Rust for the embedded copy.
 * Both feed the identical sql.js CorpusDb (collinear debug/production rule).
 */

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Largest piece of the corpus the native side hands over at once (§L.46.2). */
export const CORPUS_CHUNK_BYTES = 4_194_304;

const SQLITE_HEADER = 'SQLite format 3\0';

async function loadNativeCorpus(): Promise<Uint8Array> {
  const { invoke } = await import('@tauri-apps/api/core');
  const total = await invoke<number>('corpus_length');
  const corpus = new Uint8Array(total);
  // Strictly one request at a time: Android holds each response in Java
  // memory, which is small on some phones.
  for (let offset = 0; offset < total;) {
    const length = Math.min(CORPUS_CHUNK_BYTES, total - offset);
    const chunk = new Uint8Array(await invoke<ArrayBuffer>('load_corpus_chunk', { offset, length }));
    if (chunk.byteLength !== length) {
      throw new Error(`corpus chunk at ${offset}: expected ${length} bytes, received ${chunk.byteLength}`);
    }
    corpus.set(chunk, offset);
    offset += length;
  }
  for (let i = 0; i < SQLITE_HEADER.length; i++) {
    if (corpus[i] !== SQLITE_HEADER.charCodeAt(i)) throw new Error('corpus is not a SQLite database');
  }
  return corpus;
}

export async function loadCorpusBytes(): Promise<Uint8Array> {
  if (isTauri()) return loadNativeCorpus();
  const res = await fetch('/missal.db');
  if (!res.ok) throw new Error(`missal.db fetch failed: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

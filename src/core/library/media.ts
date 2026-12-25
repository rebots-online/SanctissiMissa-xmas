import type { EditionContent } from './types.ts';

const DB_NAME = 'sanctissimissa.library.media.v1';
const EDITIONS_STORE = 'editions';
const RECORDINGS_STORE = 'recordings';

export interface LibraryMediaBackend {
  getEdition(editionId: string): Promise<EditionContent | null>;
  putEdition(editionId: string, content: EditionContent): Promise<void>;
  deleteEdition(editionId: string): Promise<void>;
  getRecordingBlob(recordingId: string): Promise<Blob | null>;
  putRecordingBlob(recordingId: string, blob: Blob): Promise<void>;
  deleteRecordingBlob(recordingId: string): Promise<void>;
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(EDITIONS_STORE)) db.createObjectStore(EDITIONS_STORE);
      if (!db.objectStoreNames.contains(RECORDINGS_STORE)) db.createObjectStore(RECORDINGS_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open library media IndexedDB'));
  });
}

async function idbOp<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openMediaDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const req = fn(tx.objectStore(storeName));
      let result: T;
      req.onsuccess = () => {
        result = req.result;
      };
      req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
  } finally {
    db.close();
  }
}

export class LibraryMediaStore implements LibraryMediaBackend {
  private readonly memoryEditions = new Map<string, EditionContent>();
  private readonly memoryRecordings = new Map<string, Blob>();

  private get hasIdb(): boolean {
    return typeof indexedDB !== 'undefined';
  }

  async getEdition(editionId: string): Promise<EditionContent | null> {
    if (!this.hasIdb) return this.memoryEditions.get(editionId) ?? null;
    const res = await idbOp<EditionContent | undefined>(EDITIONS_STORE, 'readonly', (s) => s.get(editionId));
    return res ?? null;
  }

  async putEdition(editionId: string, content: EditionContent): Promise<void> {
    if (!this.hasIdb) {
      this.memoryEditions.set(editionId, content);
      return;
    }
    await idbOp(EDITIONS_STORE, 'readwrite', (s) => s.put(content, editionId));
  }

  async deleteEdition(editionId: string): Promise<void> {
    if (!this.hasIdb) {
      this.memoryEditions.delete(editionId);
      return;
    }
    await idbOp(EDITIONS_STORE, 'readwrite', (s) => s.delete(editionId));
  }

  async getRecordingBlob(recordingId: string): Promise<Blob | null> {
    if (!this.hasIdb) return this.memoryRecordings.get(recordingId) ?? null;
    const res = await idbOp<Blob | undefined>(RECORDINGS_STORE, 'readonly', (s) => s.get(recordingId));
    return res ?? null;
  }

  async putRecordingBlob(recordingId: string, blob: Blob): Promise<void> {
    if (!this.hasIdb) {
      this.memoryRecordings.set(recordingId, blob);
      return;
    }
    await idbOp(RECORDINGS_STORE, 'readwrite', (s) => s.put(blob, recordingId));
  }

  async deleteRecordingBlob(recordingId: string): Promise<void> {
    if (!this.hasIdb) {
      this.memoryRecordings.delete(recordingId);
      return;
    }
    await idbOp(RECORDINGS_STORE, 'readwrite', (s) => s.delete(recordingId));
  }
}

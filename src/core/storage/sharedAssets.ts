/**
 * Shared Public Asset Plane (Decision 22 — `mba.robin` cross-app asset sharing).
 *
 * Hosts large reusable on-device assets shared across all `mba.robin.*` apps so
 * users never download the same weights or archives twice:
 *  - `kokoro-82m/` — On-device Kokoro-82M ONNX English TTS voice model (~250 MB)
 *  - `zim/`        — Future offline Kiwix `.zim` archives
 *  - `models/`     — Future on-device LLM weights (v3.1+ non-Lite editions)
 *
 * Platform behavior:
 *  - Desktop (Tauri): `<data_parent>/mba.robin/shared-assets/<bucket>/`
 *  - Android (Tauri): Optional user-selected SAF tree URI (`ACTION_OPEN_DOCUMENT_TREE`)
 *    persisted across apps under `mba.robin` with graceful automatic fallback to
 *    app-private storage if SAF is not granted.
 *  - Web/PWA: origin-scoped IndexedDB (`mba.robin.shared-assets.v1`) storing
 *    verified binary blobs & metadata manifests.
 */

import { orgNamespace, storageRootName } from './root.ts';

export type SharedAssetBucket = 'kokoro-82m' | 'zim' | 'models';

export interface SharedAssetDescriptor {
  bucket: SharedAssetBucket;
  assetId: string;
  version: string;
  byteLength: number;
  sha256?: string;
  updatedAt: string;
}

export interface SharedAssetLocation {
  orgRoot: string;
  bucket: SharedAssetBucket;
  relativePath: string;
  mode: 'desktop-org-shared' | 'android-saf-shared' | 'app-private-fallback' | 'web-origin-idb';
  safTreeUri?: string | null;
}

const SAF_URI_KEY = 'mba.robin.sharedAssets.safUri.v1';
const IDB_NAME = 'mba.robin.shared-assets.v1';
const META_STORE = 'meta';
const BLOB_STORE = 'blobs';

export function resolveSharedAssetLocation(
  bucket: SharedAssetBucket,
  assetId: string,
  opts?: { platform?: 'desktop' | 'android' | 'web'; safTreeUri?: string | null },
): SharedAssetLocation {
  const orgRoot = orgNamespace();
  const safeAsset = assetId.replace(/[^a-zA-Z0-9._-]/g, '_');
  const relativePath = `${orgRoot}/shared-assets/${bucket}/${safeAsset}`;
  const platform = opts?.platform ?? 'web';

  if (platform === 'desktop') {
    const scope = storageRootName();
    return {
      orgRoot: scope,
      bucket,
      relativePath: `${scope}/shared-assets/${bucket}/${safeAsset}`,
      mode: scope === orgRoot ? 'desktop-org-shared' : 'app-private-fallback',
    };
  }
  if (platform === 'android') {
    const uri =
      opts?.safTreeUri !== undefined
        ? opts.safTreeUri
        : typeof localStorage !== 'undefined'
          ? localStorage.getItem(SAF_URI_KEY)
          : null;
    if (uri) {
      return {
        orgRoot,
        bucket,
        relativePath,
        mode: 'android-saf-shared',
        safTreeUri: uri,
      };
    }
    return {
      orgRoot,
      bucket,
      relativePath,
      mode: 'app-private-fallback',
      safTreeUri: null,
    };
  }
  return {
    orgRoot,
    bucket,
    relativePath,
    mode: 'web-origin-idb',
  };
}

export function setAndroidSafSharedTreeUri(uri: string | null): void {
  if (typeof localStorage === 'undefined') return;
  if (uri && uri.trim()) localStorage.setItem(SAF_URI_KEY, uri.trim());
  else localStorage.removeItem(SAF_URI_KEY);
}

export function getAndroidSafSharedTreeUri(): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem(SAF_URI_KEY);
}

function openSharedIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE);
      if (!db.objectStoreNames.contains(BLOB_STORE)) db.createObjectStore(BLOB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open shared assets IndexedDB'));
  });
}

export class SharedAssetStore {
  private readonly memMeta = new Map<string, SharedAssetDescriptor>();
  private readonly memBlobs = new Map<string, Uint8Array>();

  private keyOf(bucket: SharedAssetBucket, assetId: string): string {
    return `${bucket}/${assetId}`;
  }

  async getMeta(bucket: SharedAssetBucket, assetId: string): Promise<SharedAssetDescriptor | null> {
    const k = this.keyOf(bucket, assetId);
    if (typeof indexedDB === 'undefined') return this.memMeta.get(k) ?? null;
    const db = await openSharedIdb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(META_STORE, 'readonly');
        const req = tx.objectStore(META_STORE).get(k);
        req.onsuccess = () => resolve((req.result as SharedAssetDescriptor | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  }

  async putAsset(descriptor: SharedAssetDescriptor, bytes: Uint8Array): Promise<void> {
    const k = this.keyOf(descriptor.bucket, descriptor.assetId);
    if (typeof indexedDB === 'undefined') {
      this.memMeta.set(k, descriptor);
      this.memBlobs.set(k, bytes);
      return;
    }
    const db = await openSharedIdb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([META_STORE, BLOB_STORE], 'readwrite');
        tx.objectStore(META_STORE).put(descriptor, k);
        tx.objectStore(BLOB_STORE).put(bytes, k);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Shared asset write aborted'));
      });
    } finally {
      db.close();
    }
  }

  async getAssetBytes(bucket: SharedAssetBucket, assetId: string): Promise<Uint8Array | null> {
    const k = this.keyOf(bucket, assetId);
    if (typeof indexedDB === 'undefined') return this.memBlobs.get(k) ?? null;
    const db = await openSharedIdb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(BLOB_STORE, 'readonly');
        const req = tx.objectStore(BLOB_STORE).get(k);
        req.onsuccess = () => resolve((req.result as Uint8Array | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  }

  async deleteAsset(bucket: SharedAssetBucket, assetId: string): Promise<void> {
    const k = this.keyOf(bucket, assetId);
    if (typeof indexedDB === 'undefined') {
      this.memMeta.delete(k);
      this.memBlobs.delete(k);
      return;
    }
    const db = await openSharedIdb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([META_STORE, BLOB_STORE], 'readwrite');
        tx.objectStore(META_STORE).delete(k);
        tx.objectStore(BLOB_STORE).delete(k);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }
}

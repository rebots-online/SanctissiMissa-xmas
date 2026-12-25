import { hasFullTextProof } from './catalogue.ts';
import { validateEditionContent } from './content.ts';
import type { LibraryMediaBackend } from './media.ts';
import type { LibraryStore } from './store.ts';
import type {
  DownloadProgress,
  EditionContent,
  InstalledEditionRecord,
  SignedEditionManifest,
} from './types.ts';

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const b64 = (b64url + pad).replace(/-/g, '+').replace(/_/g, '/');
  return base64ToBytes(b64);
}

export async function verifyManifestSignature(
  signed: SignedEditionManifest,
  publicKeysByKeyId: Readonly<Record<string, string>>,
): Promise<boolean> {
  const spkiB64 = publicKeysByKeyId[signed.payload.keyId];
  if (!spkiB64) return false;
  try {
    const keyBytes = base64ToBytes(spkiB64);
    const keyBuf = new ArrayBuffer(keyBytes.byteLength);
    new Uint8Array(keyBuf).set(keyBytes);
    const key = await crypto.subtle.importKey('spki', keyBuf, { name: 'Ed25519' }, false, ['verify']);
    const data = new TextEncoder().encode(canonicalJson(signed.payload));
    const sig = base64UrlToBytes(signed.signature);
    const dataBuf = new ArrayBuffer(data.byteLength);
    new Uint8Array(dataBuf).set(data);
    const sigBuf = new ArrayBuffer(sig.byteLength);
    new Uint8Array(sigBuf).set(sig);
    return await crypto.subtle.verify('Ed25519', key, sigBuf, dataBuf);
  } catch {
    return false;
  }
}

export interface IncludedBundleEntry {
  editionId: string;
  sha256: string;
  content: EditionContent;
}

export interface RemoteEditionFetcher {
  fetchManifest(editionId: string): Promise<SignedEditionManifest>;
  fetchContentChunk(editionId: string, rangeStart: number, rangeEnd?: number): Promise<{
    bytes: Uint8Array;
    status: number;
    totalBytes: number;
  }>;
}

export class EditionInstaller {
  private readonly store: LibraryStore;
  private readonly media: LibraryMediaBackend;
  private readonly publicKeysByKeyId: Readonly<Record<string, string>>;
  private readonly chunkSizeBytes: number;

  constructor(opts: {
    store: LibraryStore;
    media: LibraryMediaBackend;
    publicKeysByKeyId?: Readonly<Record<string, string>>;
    chunkSizeBytes?: number;
  }) {
    this.store = opts.store;
    this.media = opts.media;
    this.publicKeysByKeyId = opts.publicKeysByKeyId ?? {};
    this.chunkSizeBytes = opts.chunkSizeBytes ?? 64 * 1024;
  }

  /**
   * Historical included JSON excerpts cannot enter the customer reader.
   * Haydock C002 is read directly from the full local corpus.
   */
  async installIncluded(
    entry: IncludedBundleEntry,
    _onProgress?: (p: DownloadProgress) => void,
  ): Promise<InstalledEditionRecord> {
    // The existing included JSON is a historical excerpt; Haydock reads the corpus directly.
    throw new Error(`Bundled sample ${entry.editionId} is not a reviewed complete edition`);
  }

  /**
   * Downloads a signed edition from the Bookstore API with Ed25519 manifest
   * signature verification, HTTP Range (206) resume, and SHA-256 verification
   * prior to atomic commit.
   */
  async installRemote(
    editionId: string,
    fetcher: RemoteEditionFetcher,
    onProgress?: (p: DownloadProgress) => void,
    signal?: AbortSignal,
  ): Promise<InstalledEditionRecord> {
    const checkAborted = () => {
      if (signal?.aborted) {
        const err = new Error(`Download cancelled for ${editionId}`);
        err.name = 'AbortError';
        throw err;
      }
    };
    checkAborted();
    onProgress?.({ editionId, phase: 'verifying', bytesReceived: 0, bytesTotal: 0 });
    const signed = await fetcher.fetchManifest(editionId);
    checkAborted();
    const sigOk = await verifyManifestSignature(signed, this.publicKeysByKeyId);
    if (!sigOk) {
      throw new Error(`Signature verification failed for edition ${editionId}`);
    }
    const { payload } = signed;
    if (payload.editionId !== editionId) {
      throw new Error(`Manifest editionId mismatch: expected ${editionId}, got ${payload.editionId}`);
    }

    if (!hasFullTextProof(payload)) {
      throw new Error('Signed manifest has no complete-work review for these bytes');
    }
    const total = payload.byteLength;
    const assembled = new Uint8Array(total);
    let offset = 0;

    while (offset < total) {
      checkAborted();
      const end = Math.min(offset + this.chunkSizeBytes - 1, total - 1);
      onProgress?.({ editionId, phase: 'downloading', bytesReceived: offset, bytesTotal: total });
      const chunk = await fetcher.fetchContentChunk(editionId, offset, end);
      checkAborted();
      if (chunk.bytes.byteLength === 0) {
        throw new Error(`Unexpected empty chunk at byte ${offset} for ${editionId}`);
      }
      if (chunk.status === 200 && offset === 0 && chunk.bytes.byteLength === total) {
        assembled.set(chunk.bytes, 0);
        offset = total;
        break;
      }
      if (offset + chunk.bytes.byteLength > total) {
        throw new Error(`Downloaded bytes exceeded declared byteLength for ${editionId}`);
      }
      assembled.set(chunk.bytes, offset);
      offset += chunk.bytes.byteLength;
    }

    onProgress?.({ editionId, phase: 'installing', bytesReceived: total, bytesTotal: total });
    const actualHash = await sha256Hex(assembled);
    if (actualHash !== payload.sha256) {
      throw new Error(`SHA-256 mismatch for ${editionId}: expected ${payload.sha256}, got ${actualHash}`);
    }

    const parsed = validateEditionContent(JSON.parse(new TextDecoder().decode(assembled)));
    if (parsed.editionId !== editionId || parsed.workId !== payload.workId ||
        parsed.catalogueId !== payload.catalogueId || parsed.version !== payload.version) {
      throw new Error('Downloaded edition identity does not match signed manifest');
    }
    if (await sha256Hex(new TextEncoder().encode(canonicalJson(parsed))) !== actualHash) {
      throw new Error('Reviewed package must use canonical edition JSON');
    }
    const existing = await this.media.getEdition(editionId);
    if (existing) {
      const oldDigest = await sha256Hex(new TextEncoder().encode(canonicalJson(existing)));
      if (oldDigest !== actualHash) {
        const archiveKey = `archive:${editionId}:${oldDigest}`;
        if (!await this.media.getEdition(archiveKey)) await this.media.putEdition(archiveKey, existing);
      }
    }
    await this.media.putEdition(editionId, parsed);
    const record: InstalledEditionRecord = {
      editionId: parsed.editionId,
      workId: parsed.workId,
      catalogueId: parsed.catalogueId,
      title: parsed.title,
      author: parsed.author,
      version: parsed.version,
      sha256: actualHash,
      fullTextReviewedSha256: payload.fullTextReviewedSha256,
      byteLength: total,
      access: payload.access,
      installedAt: new Date().toISOString(),
      source: 'bookstore',
    };
    await this.store.markInstalled(record);
    onProgress?.({ editionId, phase: 'installed', bytesReceived: total, bytesTotal: total });
    return record;
  }

  /** Removes downloaded text bytes while keeping bookmarks, notes, and voice memos. */
  async uninstallEdition(editionId: string): Promise<void> {
    await this.media.deleteEdition(editionId);
    await this.store.removeInstalled(editionId);
  }
}

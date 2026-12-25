/**
 * Shared public assets. Native shells use files in the org namespace; Android
 * uses a real persisted SAF grant if selected. Web storage is origin scoped.
 * Every read/write is versioned by a unique generation so concurrent apps
 * cannot publish incomplete data or overwrite another app's open download.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import { orgNamespace } from './root.ts';

export type SharedAssetBucket = 'kokoro-82m' | 'zim' | 'models';
export interface SharedAssetDescriptor {
  bucket: SharedAssetBucket;
  assetId: string;
  version: string;
  byteLength: number;
  sha256?: string;
  updatedAt: string;
}
// L.31: a pinned, interoperable file identity, independent of the inference engine.
export interface SharedModelFile {
  repo: string;
  path: string;
  sha256: string;
  byteLength: number;
}
export interface SharedAssetLocation {
  orgRoot: string;
  bucket: SharedAssetBucket;
  relativePath: string;
  mode: 'desktop-org-shared' | 'android-saf-shared' | 'app-private-fallback' | 'browser-directory-shared' | 'web-origin-idb';
  safTreeUri?: string | null;
}
/** §L.49.4: where models can be looked for and saved right now. */
export type SharedLocationState = 'shared' | 'ask' | 'ask-again' | 'lost' | 'private-only';
export interface SharedLocationReport {
  state: SharedLocationState;
  mode: SharedAssetLocation['mode'];
  /** Desktop only: the shared folder when it cannot be created or written (§L.49.8 S17). */
  unwritablePath: string | null;
}
export type SharedAssetScope = 'private';
/** §L.49.8 S12, also the exact text the Android folder picker rejects with. */
export const WRONG_FOLDER_NAME = 'That folder is not named mba.robin. Choose or make a folder named mba.robin.';
/** §L.49.4 step 6: the shared folder stopped being usable; nothing was written anywhere in its place. */
export class SharedFolderLostError extends Error {
  constructor() { super('The shared folder is no longer available.'); this.name = 'SharedFolderLostError'; }
}
interface NativeRecord { descriptor: SharedAssetDescriptor; generation: string }
type NativeReply = {
  mode?: SharedAssetLocation['mode']; path?: string; safTreeUri?: string; record?: NativeRecord | null; bytes?: number[];
  cancelled?: boolean; present?: boolean; lost?: boolean; damaged?: boolean; writable?: boolean; sharedRoot?: string;
};
const IDB_NAME = 'mba.robin.shared-assets.v1';
const META_STORE = 'meta';
const BLOB_STORE = 'blobs';
const SETTINGS_STORE = 'settings';
const DIRECTORY_KEY = 'mba.robin-directory';
// A JSON IPC chunk is bounded even when the numeric array expands on the wire.
const CHUNK = 256 * 1024;
let confirmedSafUri: string | null = null;

function validate(bucket: SharedAssetBucket, assetId: string): void {
  if (!['kokoro-82m', 'zim', 'models'].includes(bucket) ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(assetId) || assetId.includes('..')) {
    throw new Error('Invalid shared asset path');
  }
}
function generation(): string {
  const random = crypto.getRandomValues(new Uint8Array(16));
  return Date.now().toString().padStart(16, '0') + '-' +
    Array.from(random, byte => byte.toString(16).padStart(2, '0')).join('');
}
async function sha(bytes: Uint8Array): Promise<string | undefined> {
  // Tauri also verifies on the native side; secure browser origins use WebCrypto.
  if (!globalThis.crypto?.subtle) return undefined;
  const view = bytes.buffer instanceof ArrayBuffer ? new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength) : Uint8Array.from(bytes);
  const digest = await crypto.subtle.digest('SHA-256', view);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
async function native(op: string, bucket: SharedAssetBucket, assetId: string,
  args: Record<string, unknown> = {}): Promise<NativeReply> {
  validate(bucket, assetId);
  const reply = await invoke<NativeReply>('shared_asset_command', { request: { op, bucket, assetId, ...args } });
  if (reply.lost === true && op !== 'location') throw new SharedFolderLostError();
  return reply;
}
/** §L.47.11: the largest step of a streamed model write (desktop raw body; Android base64). */
const DESKTOP_STEP = 4_194_304;
const ANDROID_STEP = 1_048_576;
/**
 * Regroups arriving chunks into steps of exactly `stepBytes` (the last may be
 * shorter). Holds one step and the chunk being read, never the whole file.
 */
export async function* stepsOf(chunks: AsyncIterable<Uint8Array>, stepBytes: number): AsyncGenerator<Uint8Array> {
  let step = new Uint8Array(stepBytes);
  let filled = 0;
  for await (const chunk of chunks) {
    let at = 0;
    while (at < chunk.length) {
      const take = Math.min(stepBytes - filled, chunk.length - at);
      step.set(chunk.subarray(at, at + take), filled);
      filled += take;
      at += take;
      if (filled === stepBytes) {
        yield step;
        step = new Uint8Array(stepBytes);
        filled = 0;
      }
    }
  }
  if (filled) yield step.subarray(0, filled);
}
function toBase64(bytes: Uint8Array): string {
  let text = '';
  // 32,766 is a multiple of 3, so the pieces join into one valid base64 string.
  for (let at = 0; at < bytes.length; at += 32766) text += btoa(String.fromCharCode(...bytes.subarray(at, at + 32766)));
  return text;
}
function scoped(isPrivate: boolean): { scope?: SharedAssetScope } { return isPrivate ? { scope: 'private' } : {}; }

/** Synchronous description, not proof of a grant; use getLocation for the actual mode. */
export function resolveSharedAssetLocation(
  bucket: SharedAssetBucket, assetId: string,
  opts?: { platform?: 'desktop' | 'android' | 'web'; safTreeUri?: string | null },
): SharedAssetLocation {
  validate(bucket, assetId);
  const orgRoot = orgNamespace();
  const relativePath = bucket === 'models' && /^[a-f0-9]{64}$/.test(assetId)
    ? orgRoot + '/models/sha256/' + assetId
    : orgRoot + '/shared-assets/' + bucket + '/' + assetId;
  if (opts?.platform === 'desktop') return { orgRoot, bucket, relativePath, mode: 'desktop-org-shared' };
  if (opts?.platform === 'android') return {
    orgRoot, bucket, relativePath,
    mode: confirmedSafUri ? 'android-saf-shared' : 'app-private-fallback',
    safTreeUri: confirmedSafUri,
  };
  return { orgRoot, bucket, relativePath, mode: 'web-origin-idb' };
}
/** Previous localStorage-only setter cannot create a real Android permission. */
export function setAndroidSafSharedTreeUri(uri: string | null): void {
  if (uri !== confirmedSafUri) throw new Error('Select the Android shared folder using the system folder picker.');
}
export function getAndroidSafSharedTreeUri(): string | null { return confirmedSafUri; }

function openSharedIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('Persistent browser storage unavailable')); return; }
    const req = indexedDB.open(IDB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE);
      if (!db.objectStoreNames.contains(BLOB_STORE)) db.createObjectStore(BLOB_STORE);
      if (!db.objectStoreNames.contains(SETTINGS_STORE)) db.createObjectStore(SETTINGS_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open shared assets IndexedDB'));
  });
}

// Chromium File System Access: a real OS directory, not OPFS. The handle is
// origin-scoped but the selected mba.robin directory is visible to every app
// which the user authorizes to open it. Safari/Firefox keep the IDB fallback.
type GrantedDirectory = FileSystemDirectoryHandle & {
  queryPermission(options: {mode: 'readwrite'}): Promise<PermissionState>;
  requestPermission(options: {mode: 'readwrite'}): Promise<PermissionState>;
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
};
type DirectoryPicker = (options: {id: string; mode: 'readwrite'}) => Promise<GrantedDirectory>;
function directoryPicker(): DirectoryPicker | undefined {
  const w = globalThis as typeof globalThis & {showDirectoryPicker?: DirectoryPicker};
  return w.showDirectoryPicker?.bind(w);
}
async function savedDirectory(): Promise<GrantedDirectory | null> {
  if (!directoryPicker()) return null;
  const db = await openSharedIdb();
  try {
    return await new Promise((resolve,reject) => {
      const req = db.transaction(SETTINGS_STORE,'readonly').objectStore(SETTINGS_STORE).get(DIRECTORY_KEY);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } finally { db.close(); }
}
async function saveDirectory(handle: GrantedDirectory): Promise<void> {
  const db = await openSharedIdb();
  try {
    await new Promise<void>((resolve,reject) => {
      const tx = db.transaction(SETTINGS_STORE,'readwrite');
      tx.objectStore(SETTINGS_STORE).put(handle,DIRECTORY_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
// The handle last read from this site's settings, kept so that a permission
// prompt can be raised from a click without an asynchronous read first.
let rememberedDirectory: GrantedDirectory | null = null;
type DirectoryGrant = { handle: GrantedDirectory | null; state: 'shared' | 'ask' | 'ask-again' | 'private-only' };
/** §L.49.5: a remembered folder whose permission was reset reports `ask-again`, never "absent". */
async function grantedDirectory(): Promise<DirectoryGrant> {
  if (!directoryPicker()) return { handle: null, state: 'private-only' };
  const handle = await savedDirectory();
  rememberedDirectory = handle && handle.name.toLowerCase() === 'mba.robin' ? handle : null;
  if (!rememberedDirectory) return { handle: null, state: 'ask' };
  const permission = await rememberedDirectory.queryPermission({mode:'readwrite'});
  if (permission === 'granted') return { handle: rememberedDirectory, state: 'shared' };
  return { handle: null, state: permission === 'prompt' ? 'ask-again' : 'ask' };
}
async function pickDirectory(): Promise<void> {
  const picker = directoryPicker();
  if (!picker) throw new Error('This browser does not support user-granted shared folders');
  // Call the picker directly from the interaction, before any await consumes
  // transient activation. A previously chosen id lets Chromium remember it.
  const handle = await picker({id:'mba-robin-shared-assets',mode:'readwrite'});
  if (handle.name.toLowerCase() !== 'mba.robin') throw new Error(WRONG_FOLDER_NAME);
  if (await handle.queryPermission({mode:'readwrite'}) !== 'granted')
    throw new Error('Read and write access to mba.robin are required.');
  await saveDirectory(handle);
}
function isNotFound(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'NotFoundError';
}
async function assetDirectory(root: GrantedDirectory, bucket: SharedAssetBucket, assetId: string, create: true): Promise<GrantedDirectory>;
async function assetDirectory(root: GrantedDirectory, bucket: SharedAssetBucket, assetId: string, create: false): Promise<GrantedDirectory | null>;
async function assetDirectory(root: GrantedDirectory, bucket: SharedAssetBucket, assetId: string, create: boolean): Promise<GrantedDirectory | null> {
  try {
    let directory: FileSystemDirectoryHandle = root;
    for (const name of ['shared-assets',bucket,assetId]) directory = await directory.getDirectoryHandle(name,{create});
    return directory as GrantedDirectory;
  } catch (e) {
    if (!create && isNotFound(e)) return null;
    throw e;
  }
}
async function readDirectoryRecord(dir: GrantedDirectory, bucket: SharedAssetBucket, assetId: string): Promise<NativeRecord | null> {
  const markers: string[] = [];
  for await (const [name, entry] of dir.entries())
    if (entry.kind === 'file' && /^[0-9]{16}-[0-9a-fA-F]{32}\.json$/.test(name)) markers.push(name);
  markers.sort().reverse();
  for (const name of markers) {
    const id = name.slice(0,-5);
    try {
      const marker = await (await dir.getFileHandle(name)).getFile();
      // In-progress writes and incomplete markers from another app are ignored.
      const descriptor = JSON.parse(await marker.text()) as SharedAssetDescriptor & {unpublished?: boolean};
      if (!descriptor || typeof descriptor !== 'object') continue;
      if (descriptor.unpublished) return null;
      if (descriptor.bucket !== bucket || descriptor.assetId !== assetId || !descriptor.sha256) continue;
      const data = await (await dir.getFileHandle(id+'.bin')).getFile();
      if (data.size !== descriptor.byteLength) continue;
      if (await sha(new Uint8Array(await data.arrayBuffer())) === descriptor.sha256)
        return {descriptor,generation:id};
    } catch (e) {
      if (!(e instanceof SyntaxError) && !isNotFound(e)) throw e;
    }
  }
  return null;
}
async function directoryWrite(dir: GrantedDirectory, name: string, data: Uint8Array | string): Promise<void> {
  const handle = await dir.getFileHandle(name,{create:true});
  const writer = await handle.createWritable();
  try {
    if (typeof data === 'string') await writer.write(data);
    else for (let offset=0; offset<data.length; offset+=CHUNK) {
      const chunk=data.subarray(offset,offset+CHUNK);
      await writer.write(chunk.buffer instanceof ArrayBuffer
        ? new Uint8Array(chunk.buffer,chunk.byteOffset,chunk.byteLength)
        : Uint8Array.from(chunk));
    }
    await writer.close();
  } catch (e) {
    await writer.abort().catch(() => {});
    throw e;
  }
}
async function directoryPut(root: GrantedDirectory, descriptor: SharedAssetDescriptor, bytes: Uint8Array): Promise<void> {
  if (!descriptor.sha256) throw new Error('SHA-256 verification requires a secure browser origin');
  const dir = await assetDirectory(root,descriptor.bucket,descriptor.assetId,true);
  const id = generation();
  // createWritable writes a temporary copy then commits at close. Immutable
  // generation is discoverable only after SHA and byte count verification.
  await directoryWrite(dir,id+'.bin',bytes);
  const file = await (await dir.getFileHandle(id+'.bin')).getFile();
  if (file.size !== descriptor.byteLength || await sha(new Uint8Array(await file.arrayBuffer())) !== descriptor.sha256)
    throw new Error('Shared asset integrity verification failed');
  await directoryWrite(dir,id+'.json',JSON.stringify(descriptor));
}

// Admin-Manual shared model layout: all apps address verified model bytes by
// digest and file name. The HF repo index is discovery metadata, not trust.
function modelFileName(model: SharedModelFile): string {
  const segment = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
  const repo = model.repo.split('/');
  const path = model.path.split('/');
  const name = path[path.length - 1];
  if (repo.length !== 2 || !repo.every(part => segment.test(part)) ||
      !path.every(part => segment.test(part)) ||
      ['meta.json', '.complete'].includes(name.toLowerCase()) ||
      !/^[a-f0-9]{64}$/.test(model.sha256) ||
      !Number.isSafeInteger(model.byteLength) || model.byteLength <= 0) {
    throw new Error('Invalid shared model manifest');
  }
  return name;
}
async function matchesModel(model: SharedModelFile, bytes: Uint8Array): Promise<boolean> {
  return bytes.byteLength === model.byteLength && await sha(bytes) === model.sha256;
}
async function modelDirectory(root: GrantedDirectory, names: string[], create: boolean): Promise<GrantedDirectory | null> {
  try {
    let dir: FileSystemDirectoryHandle = root;
    for (const name of names) dir = await dir.getDirectoryHandle(name, {create});
    return dir as GrantedDirectory;
  } catch (error) {
    if (!create && isNotFound(error)) return null;
    throw error;
  }
}
type DirectoryModel = { bytes: Uint8Array | null; damaged: boolean };
/** §L.49.6: `damaged` means a `.complete` marker stands beside a file that fails the pinned size or SHA-256. */
async function directoryModelBytes(root: GrantedDirectory, model: SharedModelFile): Promise<DirectoryModel> {
  const name = modelFileName(model);
  const dir = await modelDirectory(root, ['models', 'sha256', model.sha256], false);
  if (!dir) return { bytes: null, damaged: false };
  try {
    // A sibling's staging file or absent completion marker cannot be used.
    await dir.getFileHandle('.complete');
  } catch (error) {
    if (isNotFound(error)) return { bytes: null, damaged: false };
    throw error;
  }
  try {
    const file = await (await dir.getFileHandle(name)).getFile();
    if (file.size !== model.byteLength) return { bytes: null, damaged: true };
    const bytes = new Uint8Array(await file.arrayBuffer());
    return await matchesModel(model, bytes) ? { bytes, damaged: false } : { bytes: null, damaged: true };
  } catch (error) {
    if (isNotFound(error)) return { bytes: null, damaged: true };
    throw error;
  }
}
async function directoryModelIndex(root: GrantedDirectory, model: SharedModelFile): Promise<void> {
  const dir = (await modelDirectory(root, ['models', 'hf'], true))!;
  const name = model.repo.replace('/', '__') + '.json';
  type FileIndex = {sha256: string; bytes: number};
  let files: Record<string, FileIndex> = {};
  try {
    const index = JSON.parse(await (await (await dir.getFileHandle(name)).getFile()).text()) as {
      repo?: string; files?: Record<string, FileIndex>;
    };
    if (index?.repo === model.repo && index.files && typeof index.files === 'object' && !Array.isArray(index.files)) {
      files = index.files;
    } else {
      throw new Error('Existing shared model index has an incompatible repository or format');
    }
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
  // Merge immediately before atomic createWritable publication. Independent
  // model files remain intact and addressable even if another writer races.
  await directoryWrite(dir, name, JSON.stringify({
    repo: model.repo, files: {...files, [model.path]: {sha256: model.sha256, bytes: model.byteLength}},
  }));
}
async function directoryModelPut(root: GrantedDirectory, model: SharedModelFile, bytes: Uint8Array): Promise<void> {
  const name = modelFileName(model);
  if (!(await directoryModelBytes(root, model)).bytes) {
    const dir = (await modelDirectory(root, ['models', 'sha256', model.sha256], true))!;
    // File System Access commits a staged copy on close(). The bytes have
    // already passed SHA-256 validation and are checked again after closing.
    await directoryWrite(dir, name, bytes);
    const file = await (await dir.getFileHandle(name)).getFile();
    if (file.size !== model.byteLength || !await matchesModel(model, new Uint8Array(await file.arrayBuffer()))) {
      throw new Error('Shared model integrity verification failed');
    }
    await directoryWrite(dir, 'meta.json', JSON.stringify({
      bytes: model.byteLength, fileName: name, completeAt: Date.now(),
    }));
    await directoryWrite(dir, '.complete', '1');
  }
  await directoryModelIndex(root, model);
}

export class SharedAssetStore {
  private privateOnly = false;
  private damaged = new Set<string>();
  /** §L.49.4: `private-chosen` and `private-only` never look in, or write to, the shared folder. */
  setPrivateOnly(value: boolean): void { this.privateOnly = value; }
  /** True when the latest shared lookup of this file found a marked-complete copy that failed its check (§L.49.6). */
  modelDamaged(model: SharedModelFile): boolean { return this.damaged.has(model.sha256); }
  private isPrivate(scope?: SharedAssetScope): boolean { return scope === 'private' || this.privateOnly; }
  private noteDamage(model: SharedModelFile, isPrivate: boolean, damaged: boolean): void {
    if (isPrivate) return;
    if (damaged) this.damaged.add(model.sha256); else this.damaged.delete(model.sha256);
  }
  private async idbAsset(key: string): Promise<[SharedAssetDescriptor | null, Uint8Array | null]> {
    const db = await openSharedIdb();
    try {
      return await new Promise<[SharedAssetDescriptor | null, Uint8Array | null]>((resolve,reject) => {
        const tx = db.transaction([META_STORE,BLOB_STORE],'readonly');
        const meta = tx.objectStore(META_STORE).get(key);
        const blob = tx.objectStore(BLOB_STORE).get(key);
        tx.oncomplete = () => resolve([meta.result ?? null, blob.result ?? null]);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  }
  /**
   * The one verified lookup (§L.49.6). Nothing is returned unless its length
   * and SHA-256 equal the pinned values; a copy that fails is looked up once
   * more, because another app may be replacing a damaged file (§L.49.9).
   */
  private async locateModel(model: SharedModelFile, scope?: SharedAssetScope): Promise<Uint8Array | null> {
    modelFileName(model);
    const isPrivate = this.isPrivate(scope);
    for (let attempt = 0; attempt < 2; attempt++) {
      if (isTauri()) {
        const meta = await native('model-meta', 'models', model.sha256, {model, ...scoped(isPrivate)});
        if (!meta.present) { this.noteDamage(model, isPrivate, meta.damaged === true); return null; }
        const bytes = new Uint8Array(model.byteLength);
        for (let offset = 0; offset < bytes.length; offset += CHUNK) {
          const size = Math.min(CHUNK, bytes.length - offset);
          const reply = await native('model-read', 'models', model.sha256, {model, offset, size, ...scoped(isPrivate)});
          if (!reply.bytes || reply.bytes.length !== size) throw new Error('Shared model read was incomplete');
          bytes.set(reply.bytes, offset);
        }
        if (await matchesModel(model, bytes)) { this.noteDamage(model, isPrivate, false); return bytes; }
      } else if (isPrivate) {
        // Origin-local store of this site only; no other app or site can read it.
        const [, bytes] = await this.idbAsset(this.keyOf('models', model.sha256));
        return bytes && await matchesModel(model, bytes) ? bytes : null;
      } else {
        const root = (await grantedDirectory()).handle;
        if (!root) return null;
        const found = await directoryModelBytes(root, model);
        if (found.bytes) { this.noteDamage(model, false, false); return found.bytes; }
        if (!found.damaged) { this.noteDamage(model, false, false); return null; }
      }
    }
    this.noteDamage(model, isPrivate, true);
    return null;
  }
  /** Resolve only verified local bytes; no network or model execution. */
  async getModelBytes(model: SharedModelFile): Promise<Uint8Array | null> { return this.locateModel(model); }
  /** §L.49.4 step 2(c): the app-private copy, readable while the location is `shared`. */
  async getPrivateModelBytes(model: SharedModelFile): Promise<Uint8Array | null> { return this.locateModel(model, 'private'); }
  /** Where a verified copy is, without keeping its bytes: the shared folder first, then the private store. */
  async modelPresence(model: SharedModelFile): Promise<'shared' | 'private' | null> {
    modelFileName(model);
    const check = async (isPrivate: boolean): Promise<boolean> => {
      // The native side verifies size and SHA-256 itself, so no bytes cross for this answer.
      if (isTauri()) return (await native('model-meta', 'models', model.sha256, {model, ...scoped(isPrivate)})).present === true;
      return await this.locateModel(model, isPrivate ? 'private' : undefined) !== null;
    };
    if (!this.privateOnly && await check(false)) return 'shared';
    return await check(true) ? 'private' : null;
  }
  /** Publish verified model bytes into the organization registry, or into the private store when private. */
  /**
   * §L.49.9: every publication ends by reading the repository's `hf` index and
   * writing back the merged content. Publications started together (the files
   * of one voice are saved beside the reading) would each merge into the same
   * snapshot and the last would drop the others' lines, so this store runs its
   * publications one after another. Nothing waits on the queue but the saves.
   */
  private publications: Promise<void> = Promise.resolve();
  putModelBytes(model: SharedModelFile, bytes: Uint8Array, onProgress?: (savedBytes: number) => void): Promise<void> {
    const run = this.publications.then(async () => {
      onProgress?.(0);
      await this.publishModel(model, bytes);
      onProgress?.(bytes.length);
    });
    this.publications = run.catch(() => undefined);
    return run;
  }
  /**
   * §L.47.11: write a model file as it arrives, in the application only. Each
   * step is awaited before more is read, so the page never holds the file.
   * When a verified copy is already there, `chunks` is not read.
   */
  putModelStream(model: SharedModelFile, chunks: AsyncIterable<Uint8Array>, onProgress: (savedBytes: number) => void): Promise<void> {
    const run = this.publications.then(() => this.streamModel(model, chunks, onProgress));
    this.publications = run.catch(() => undefined);
    return run;
  }
  private async streamModel(model: SharedModelFile, chunks: AsyncIterable<Uint8Array>, onProgress: (savedBytes: number) => void): Promise<void> {
    modelFileName(model);
    if (!isTauri()) throw new Error('Streamed model writes need the application');
    const isPrivate = this.privateOnly;
    const session = generation();
    const reply = await native('model-begin', 'models', model.sha256, {model, generation: session, ...scoped(isPrivate)});
    if (!reply.present) {
      const android = /Android/.test(navigator.userAgent);
      const finish = () => native('model-finish', 'models', model.sha256, {model, generation: session, ...scoped(isPrivate)});
      let offset = 0;
      try {
        for await (const step of stepsOf(chunks, android ? ANDROID_STEP : DESKTOP_STEP)) {
          if (android) {
            await native('model-write', 'models', model.sha256, {model, generation: session, offset, base64: toBase64(step), ...scoped(isPrivate)});
          } else {
            await invoke('shared_model_write', step, { headers: { 'x-sm-generation': session, 'x-sm-offset': String(offset) } });
          }
          offset += step.length;
          onProgress(offset);
        }
      } catch (error) {
        // §L.47.11: a download that stops part-way is a file that fails the check. Ending the
        // write session lets the application discard what it staged; the first error is the one reported.
        await finish().catch(() => undefined);
        throw error;
      }
      await finish();
    }
    this.noteDamage(model, isPrivate, false);
  }
  /**
   * §L.63.1 (Android): the copy of a voice kept in the application goes into
   * the shared folder natively; its bytes never reach the page. It is not part
   * of the publication queue, so a download can be saved while it runs.
   */
  async copyModelToShared(model: SharedModelFile): Promise<void> {
    modelFileName(model);
    if (!isTauri()) throw new Error('Copying a kept model needs the application');
    const reply = await native('model-copy', 'models', model.sha256, {model, generation: generation()});
    if (reply.present !== true) throw new Error('The voice was not copied to the shared folder');
    this.noteDamage(model, false, false);
  }
  private async publishModel(model: SharedModelFile, bytes: Uint8Array): Promise<void> {
    modelFileName(model);
    if (!await matchesModel(model, bytes)) throw new Error('Shared model SHA-256 or byte count mismatch');
    const isPrivate = this.privateOnly;
    if (isTauri()) {
      const session = generation();
      const reply = await native('model-begin', 'models', model.sha256, {model, generation: session, ...scoped(isPrivate)});
      if (!reply.present) {
        for (let offset = 0; offset < bytes.length; offset += CHUNK) {
          await native('model-write', 'models', model.sha256, {
            model, generation: session, offset, bytes: Array.from(bytes.subarray(offset, offset + CHUNK)), ...scoped(isPrivate),
          });
        }
        await native('model-finish', 'models', model.sha256, {model, generation: session, ...scoped(isPrivate)});
      }
      this.noteDamage(model, isPrivate, false);
      return;
    }
    if (isPrivate) {
      await this.putAsset({
        bucket: 'models', assetId: model.sha256, version: model.repo + '/' + model.path,
        byteLength: model.byteLength, sha256: model.sha256, updatedAt: new Date().toISOString(),
      }, bytes, 'private');
      return;
    }
    const root = (await grantedDirectory()).handle;
    // Never a silent write to browser storage in place of the shared folder (§L.49.5).
    if (!root) throw new SharedFolderLostError();
    await directoryModelPut(root, model, bytes);
    this.noteDamage(model, false, false);
  }
  /** §L.49.4 location state as this platform reports it; `private-chosen` is the listener's choice, layered by the caller. */
  async getLocationReport(): Promise<SharedLocationReport> {
    if (!isTauri()) {
      const { state } = await grantedDirectory();
      return { state, mode: state === 'shared' ? 'browser-directory-shared' : 'web-origin-idb', unwritablePath: null };
    }
    const reply = await native('location', 'models', 'model');
    if (!reply.mode || !reply.path) throw new Error('Native shared storage returned no path');
    confirmedSafUri = reply.safTreeUri ?? null;
    if (reply.mode === 'desktop-org-shared') {
      return { state: 'shared', mode: reply.mode, unwritablePath: reply.writable === false ? (reply.sharedRoot ?? reply.path) : null };
    }
    if (reply.mode === 'android-saf-shared') return { state: 'shared', mode: reply.mode, unwritablePath: null };
    return { state: reply.lost === true ? 'lost' : 'ask', mode: reply.mode, unwritablePath: null };
  }
  /** §L.49.5 card S4: ask the browser again for the remembered folder. Call it straight from the click. */
  async requestSavedPermission(): Promise<SharedLocationReport> {
    const handle = isTauri() ? null : rememberedDirectory;
    // No asynchronous step may come before this request: the browser only shows the prompt inside the click.
    if (handle) await handle.requestPermission({mode:'readwrite'});
    return this.getLocationReport();
  }

  private keyOf(bucket: SharedAssetBucket, assetId: string): string {
    validate(bucket, assetId);
    return bucket + '/' + assetId;
  }
  async getLocation(bucket: SharedAssetBucket, assetId: string): Promise<SharedAssetLocation> {
    if (!isTauri()) {
      const location = resolveSharedAssetLocation(bucket,assetId);
      return (await grantedDirectory()).handle ? {...location,mode:'browser-directory-shared'} : location;
    }
    const result = await native('location', bucket, assetId);
    if (!result.mode || !result.path) throw new Error('Native shared storage returned no path');
    confirmedSafUri = result.safTreeUri ?? null;
    return {orgRoot: orgNamespace(), bucket, relativePath: result.path, mode: result.mode, safTreeUri: confirmedSafUri};
  }
  canRequestSharedFolder(): boolean { return isTauri() || Boolean(directoryPicker()); }
  async requestSharedFolder(): Promise<SharedAssetLocation> {
    if (isTauri()) await native('choose','models','model');
    else await pickDirectory();
    return this.getLocation('models','model');
  }
  async requestAndroidSharedFolder(): Promise<SharedAssetLocation> { return this.requestSharedFolder(); }
  async getMeta(bucket: SharedAssetBucket, assetId: string, scope?: SharedAssetScope): Promise<SharedAssetDescriptor | null> {
    const k = this.keyOf(bucket, assetId);
    const isPrivate = this.isPrivate(scope);
    if (isTauri()) return (await native('meta', bucket, assetId, scoped(isPrivate))).record?.descriptor ?? null;
    const root = isPrivate ? null : (await grantedDirectory()).handle;
    if (root) {
      const dir = await assetDirectory(root,bucket,assetId,false);
      return dir ? (await readDirectoryRecord(dir,bucket,assetId))?.descriptor ?? null : null;
    }
    const db = await openSharedIdb();
    try {
      return await new Promise((resolve, reject) => {
        const req = db.transaction(META_STORE, 'readonly').objectStore(META_STORE).get(k);
        req.onsuccess = () => resolve((req.result as SharedAssetDescriptor | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });
    } finally { db.close(); }
  }
  async putAsset(descriptor: SharedAssetDescriptor, bytes: Uint8Array, scope?: SharedAssetScope): Promise<void> {
    const {bucket, assetId} = descriptor;
    const k = this.keyOf(bucket, assetId);
    const isPrivate = this.isPrivate(scope);
    if (descriptor.byteLength !== bytes.byteLength) throw new Error('Shared asset byte count mismatch');
    if (descriptor.sha256 && !/^[a-f0-9]{64}$/.test(descriptor.sha256)) throw new Error('Invalid SHA-256');
    const actual = await sha(bytes);
    if (actual && descriptor.sha256 && actual !== descriptor.sha256) throw new Error('Shared asset SHA-256 mismatch');
    const verified = {...descriptor, sha256: actual ?? descriptor.sha256};
    if (isTauri()) {
      const session = generation();
      await native('begin', bucket, assetId, { generation: session, ...scoped(isPrivate) });
      for (let offset = 0; offset < bytes.length; offset += CHUNK) {
        await native('write', bucket, assetId, {generation: session, offset, bytes: Array.from(bytes.subarray(offset,offset+CHUNK)), ...scoped(isPrivate)});
      }
      await native('finish', bucket, assetId, {generation: session, descriptor: verified, ...scoped(isPrivate)});
      return;
    }
    if (!actual) throw new Error('SHA-256 verification requires a secure browser origin');
    const root = isPrivate ? null : (await grantedDirectory()).handle;
    if (root) { await directoryPut(root,verified,bytes); return; }
    const db = await openSharedIdb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([META_STORE, BLOB_STORE], 'readwrite');
        tx.objectStore(META_STORE).put(verified, k);
        tx.objectStore(BLOB_STORE).put(bytes, k);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Shared asset write aborted'));
      });
    } finally { db.close(); }
  }
  async getAssetBytes(bucket: SharedAssetBucket, assetId: string, scope?: SharedAssetScope): Promise<Uint8Array | null> {
    const k = this.keyOf(bucket, assetId);
    const isPrivate = this.isPrivate(scope);
    let record: SharedAssetDescriptor | null;
    let result: Uint8Array | null;
    const browserRoot = isTauri() || isPrivate ? null : (await grantedDirectory()).handle;
    if (isTauri()) {
      const entry = (await native('meta', bucket, assetId, scoped(isPrivate))).record;
      if (!entry) return null;
      record = entry.descriptor;
      result = new Uint8Array(record.byteLength);
      for (let offset = 0; offset < result.length; offset += CHUNK) {
        const size = Math.min(CHUNK, result.length-offset);
        const data = (await native('read', bucket, assetId, {generation: entry.generation, offset, size, ...scoped(isPrivate)})).bytes;
        if (!data || data.length !== size) throw new Error('Shared asset read was incomplete');
        result.set(data, offset);
      }
    } else if (browserRoot) {
      const root = browserRoot;
      const dir = await assetDirectory(root,bucket,assetId,false);
      const entry = dir ? await readDirectoryRecord(dir,bucket,assetId) : null;
      if (!dir || !entry) return null;
      record = entry.descriptor;
      result = new Uint8Array(await (await (await dir.getFileHandle(entry.generation+'.bin')).getFile()).arrayBuffer());
    } else {
      [record, result] = await this.idbAsset(k);
    }
    if (!record || !result || record.byteLength !== result.byteLength || !record.sha256) return null;
    const hash = await sha(result);
    if (!hash && !isTauri()) throw new Error('SHA-256 verification requires a secure browser origin');
    return hash && hash !== record.sha256 ? null : result;
  }
  async deleteAsset(bucket: SharedAssetBucket, assetId: string): Promise<void> {
    const k = this.keyOf(bucket,assetId);
    if (isTauri()) {
      // Unpublish, keeping prior immutable generations (non-destructive).
      await native('unpublish',bucket,assetId,{generation:generation()});
      return;
    }
    const root = (await grantedDirectory()).handle;
    if (root) {
      const dir = await assetDirectory(root,bucket,assetId,true);
      await directoryWrite(dir,generation()+'.json',JSON.stringify({unpublished:true}));
      return;
    }
    const db = await openSharedIdb();
    try {
      await new Promise<void>((resolve,reject) => {
        const tx=db.transaction([META_STORE,BLOB_STORE],'readwrite');
        tx.objectStore(META_STORE).delete(k); tx.objectStore(BLOB_STORE).delete(k);
        tx.oncomplete=()=>resolve(); tx.onerror=()=>reject(tx.error); tx.onabort=()=>reject(tx.error);
      });
    } finally {db.close();}
  }
}

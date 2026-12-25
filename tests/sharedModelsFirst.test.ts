// DOCS/ARCHITECTURE.md §L.49 (CHECKLIST SMF1 to SMF3): models are looked for in
// the shared mba.robin folder first, and downloads go there. The browser paths
// run here against an in-memory folder tree and an in-memory IndexedDB stand-in;
// the installed-app paths are native and are accepted on real devices (SMF6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { SharedAssetStore, SharedFolderLostError, WRONG_FOLDER_NAME, type SharedLocationReport, type SharedModelFile } from '../src/core/storage/sharedAssets.ts';
import { NOTE_WRONG_FOLDER, KokoroTtsController, megabytes, downloadOfferText, optionSuffix, NOTE_SEARCHING, NOTE_DOWNLOADING, NOTE_PREPARING } from '../src/core/tts/kokoroEngine.ts';
import { KOKORO_MODEL, KOKORO_FULL_MODEL } from '../src/core/tts/kokoroAssets.ts';

// ── stand-ins ────────────────────────────────────────────────────────────────
type Permission = 'granted' | 'prompt' | 'denied';
const notFound = () => new DOMException('not found', 'NotFoundError');
class MemoryFile {
  kind = 'file' as const;
  data = new Uint8Array(0);
  name: string;
  constructor(name: string) { this.name = name; }
  async getFile() {
    const data = this.data;
    return { size: data.byteLength, arrayBuffer: async () => data.slice().buffer, // A real folder answers slowly enough for writers started together to overlap.
      text: async () => { await new Promise(resolve => setTimeout(resolve, 5)); return new TextDecoder().decode(data); } };
  }
  async createWritable() {
    const parts: Uint8Array[] = [];
    return {
      write: async (chunk: Uint8Array | string) => { parts.push(typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk.slice()); },
      close: async () => {
        const out = new Uint8Array(parts.reduce((n, part) => n + part.byteLength, 0));
        let at = 0;
        for (const part of parts) { out.set(part, at); at += part.byteLength; }
        this.data = out;
      },
      abort: async () => {},
    };
  }
}
class MemoryFolder {
  kind = 'directory' as const;
  children = new Map<string, MemoryFolder | MemoryFile>();
  permission: Permission = 'granted';
  name: string;
  constructor(name: string) { this.name = name; }
  async queryPermission() { return this.permission; }
  async requestPermission() { this.permission = 'granted'; return this.permission; }
  async getDirectoryHandle(name: string, options?: { create?: boolean }) {
    const found = this.children.get(name);
    if (found instanceof MemoryFolder) return found;
    if (!options?.create) throw notFound();
    const made = new MemoryFolder(name);
    this.children.set(name, made);
    return made;
  }
  async getFileHandle(name: string, options?: { create?: boolean }) {
    const found = this.children.get(name);
    if (found instanceof MemoryFile) return found;
    if (!options?.create) throw notFound();
    const made = new MemoryFile(name);
    this.children.set(name, made);
    return made;
  }
  async *entries() { yield* this.children.entries(); }
  at(first: string, ...rest: string[]): MemoryFolder | MemoryFile | undefined {
    let node = this.children.get(first);
    for (const part of rest) node = node instanceof MemoryFolder ? node.children.get(part) : undefined;
    return node;
  }
}
/** The few IndexedDB calls the store makes, kept in plain maps. */
function installMemoryIndexedDb(): Map<string, Map<string, unknown>> {
  const stores = new Map<string, Map<string, unknown>>();
  const later = (fn: () => void) => queueMicrotask(fn);
  const db = {
    objectStoreNames: { contains: (name: string) => stores.has(name) },
    createObjectStore: (name: string) => { stores.set(name, new Map()); },
    close: () => {},
    transaction: () => {
      const tx: { oncomplete?: () => void; onerror?: () => void; onabort?: () => void; error: null; objectStore: (name: string) => unknown } = {
        error: null,
        objectStore: (name: string) => ({
          get: (key: string) => {
            const req: { result?: unknown; onsuccess?: () => void; onerror?: () => void } = {};
            later(() => { req.result = stores.get(name)!.get(key); req.onsuccess?.(); });
            return req;
          },
          put: (value: unknown, key: string) => { stores.get(name)!.set(key, value); },
          delete: (key: string) => { stores.get(name)!.delete(key); },
        }),
      };
      later(() => later(() => tx.oncomplete?.()));
      return tx;
    },
  };
  (globalThis as Record<string, unknown>).indexedDB = {
    open: () => {
      const req: { result: typeof db; onupgradeneeded?: () => void; onsuccess?: () => void; onerror?: () => void } = { result: db };
      later(() => { if (!stores.size) req.onupgradeneeded?.(); req.onsuccess?.(); });
      return req;
    },
  };
  return stores;
}
function sha256(bytes: Uint8Array): string { return createHash('sha256').update(bytes).digest('hex'); }
function pinned(text: string): { model: SharedModelFile; bytes: Uint8Array } {
  const bytes = new TextEncoder().encode(text);
  return { model: { repo: 'owner/repo', path: 'onnx/model.bin', sha256: sha256(bytes), byteLength: bytes.byteLength }, bytes };
}
const globals = globalThis as Record<string, unknown>;

// ── SMF1: the store ──────────────────────────────────────────────────────────
test('§L.49.4/§L.49.5/§L.49.6 store: shared folder first, damage reported, permission reset reported, never a silent switch', async () => {
  const stores = installMemoryIndexedDb();
  const folder = new MemoryFolder('mba.robin');
  let picked: MemoryFolder = folder;
  globals.showDirectoryPicker = async () => picked;
  try {
    const store = new SharedAssetStore();
    const { model, bytes } = pinned('the voice model');

    // No folder chosen yet: a shared folder is possible, so the answer is `ask`, not browser storage.
    assert.deepEqual(await store.getLocationReport(), { state: 'ask', mode: 'web-origin-idb', unwritablePath: null } satisfies SharedLocationReport);
    assert.equal(await store.getModelBytes(model), null);
    await assert.rejects(store.putModelBytes(model, bytes), SharedFolderLostError);
    assert.equal(stores.get('blobs')!.size, 0, 'nothing may be written to browser storage in place of the shared folder');

    // A folder with another name is refused with S12 and nothing is remembered.
    picked = new MemoryFolder('Downloads');
    await assert.rejects(store.requestSharedFolder(), { message: WRONG_FOLDER_NAME });
    assert.equal((await store.getLocationReport()).state, 'ask');

    picked = folder;
    await store.requestSharedFolder();
    assert.deepEqual(await store.getLocationReport(), { state: 'shared', mode: 'browser-directory-shared', unwritablePath: null });

    // Publication: the file, meta.json, the marker written last, and the index line.
    assert.equal(await store.modelPresence(model), null);
    await store.putModelBytes(model, bytes);
    assert.ok(folder.at('models', 'sha256', model.sha256, 'model.bin'));
    assert.ok(folder.at('models', 'sha256', model.sha256, 'meta.json'));
    assert.ok(folder.at('models', 'sha256', model.sha256, '.complete'));
    assert.ok(folder.at('models', 'hf', 'owner__repo.json'));
    assert.deepEqual(await store.getModelBytes(model), bytes);
    assert.equal(await store.modelPresence(model), 'shared');
    assert.equal(store.modelDamaged(model), false);

    // No marker: a download in progress, or one that died. Not found, and not "damaged".
    const digestFolder = folder.at('models', 'sha256', model.sha256) as MemoryFolder;
    const marker = digestFolder.children.get('.complete')!;
    digestFolder.children.delete('.complete');
    assert.equal(await store.getModelBytes(model), null);
    assert.equal(store.modelDamaged(model), false);
    digestFolder.children.set('.complete', marker);

    // Marked complete but truncated: never returned, reported damaged, replaced by a verified copy.
    (digestFolder.children.get('model.bin') as MemoryFile).data = bytes.slice(0, 4);
    assert.equal(await store.getModelBytes(model), null);
    assert.equal(store.modelDamaged(model), true);
    // Same size, wrong content.
    (digestFolder.children.get('model.bin') as MemoryFile).data = bytes.map(() => 0x41);
    assert.equal(await store.getModelBytes(model), null);
    assert.equal(store.modelDamaged(model), true);
    await store.putModelBytes(model, bytes);
    assert.equal(store.modelDamaged(model), false);
    assert.deepEqual(await store.getModelBytes(model), bytes);

    // The files of one voice are saved together: every one of them keeps its line in the index (§L.49.9).
    const together = ['config', 'tokenizer', 'weights', 'voice'].map(part => {
      const made = pinned('one voice, ' + part);
      return { bytes: made.bytes, model: { ...made.model, path: 'voice/' + part + '.bin' } };
    });
    await Promise.all(together.map(part => store.putModelBytes(part.model, part.bytes)));
    const index = JSON.parse(new TextDecoder().decode((folder.at('models', 'hf', 'owner__repo.json') as MemoryFile).data)) as { files: Record<string, unknown> };
    for (const part of together) assert.ok(index.files[part.model.path], 'index line for ' + part.model.path);
    assert.ok(index.files[model.path]);

    // Bytes that are not the pinned ones are refused outright.
    await assert.rejects(store.putModelBytes(model, new TextEncoder().encode('something else')));

    // The browser reset the permission: `ask-again`, and neither reads nor writes fall through to browser storage.
    folder.permission = 'prompt';
    assert.deepEqual(await store.getLocationReport(), { state: 'ask-again', mode: 'web-origin-idb', unwritablePath: null });
    assert.equal(await store.getModelBytes(model), null);
    await assert.rejects(store.putModelBytes(model, bytes), SharedFolderLostError);
    assert.equal(stores.get('blobs')!.size, 0);
    assert.equal((await store.requestSavedPermission()).state, 'shared');
    assert.deepEqual(await store.getModelBytes(model), bytes);

    // Private only: the folder is neither read nor written; the copy is found privately while the location is shared.
    const other = pinned('a privately kept model');
    const before = JSON.stringify([...digestFolder.children.keys()]);
    store.setPrivateOnly(true);
    assert.equal(await store.getModelBytes(model), null, 'the shared copy is not looked at when private');
    await store.putModelBytes(other.model, other.bytes);
    assert.equal(folder.at('models', 'sha256', other.model.sha256), undefined);
    assert.equal(JSON.stringify([...digestFolder.children.keys()]), before);
    assert.deepEqual(await store.getModelBytes(other.model), other.bytes);
    store.setPrivateOnly(false);
    assert.equal(await store.getModelBytes(other.model), null);
    assert.deepEqual(await store.getPrivateModelBytes(other.model), other.bytes);
    assert.equal(await store.modelPresence(other.model), 'private');
  } finally {
    delete globals.showDirectoryPicker;
    delete globals.indexedDB;
  }
});

test('§L.49.2 store: a browser without a folder picker is private-only', async () => {
  installMemoryIndexedDb();
  try {
    const store = new SharedAssetStore();
    assert.deepEqual(await store.getLocationReport(), { state: 'private-only', mode: 'web-origin-idb', unwritablePath: null });
    assert.equal(store.canRequestSharedFolder(), false);
  } finally { delete globals.indexedDB; }
});

// ── SMF2: the controller ─────────────────────────────────────────────────────
const FILES = [...KOKORO_MODEL.files, KOKORO_MODEL.voices!.af_heart];
interface Scene {
  report: SharedLocationReport;
  shared?: Set<string>;
  kept?: Set<string>;
  damaged?: Set<string>;
  lostOnRead?: boolean;
  pickerFails?: string;
}
function standIn(scene: Scene) {
  const calls = { lookups: 0, puts: [] as string[], privateOnly: false };
  const store = {
    getLocationReport: async () => scene.report,
    setPrivateOnly: (value: boolean) => { calls.privateOnly = value; },
    canRequestSharedFolder: () => scene.report.state !== 'private-only',
    getModelBytes: async (file: SharedModelFile) => {
      calls.lookups++;
      if (scene.lostOnRead) throw new SharedFolderLostError();
      return scene.shared?.has(file.sha256) ? new Uint8Array(8) : null;
    },
    getPrivateModelBytes: async (file: SharedModelFile) => { calls.lookups++; return scene.kept?.has(file.sha256) ? new Uint8Array(8) : null; },
    getMeta: async () => { calls.lookups++; return null; },
    getAssetBytes: async () => null,
    modelDamaged: (file: SharedModelFile) => scene.damaged?.has(file.sha256) ?? false,
    modelPresence: async () => null,
    putModelBytes: async (file: SharedModelFile) => { calls.puts.push(file.sha256); },
    requestSharedFolder: async () => { if (scene.pickerFails) throw new Error(scene.pickerFails); return {}; },
    requestSavedPermission: async () => scene.report,
  };
  return { calls, controller: new KokoroTtsController({ sharedAssets: store as unknown as SharedAssetStore }) };
}
async function prepared(scene: Scene, setup?: () => void) {
  const memory = new Map<string, string>();
  globals.localStorage = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value); }, removeItem: (key: string) => { memory.delete(key); } };
  const realFetch = globalThis.fetch;
  let fetches = 0;
  globalThis.fetch = (async () => { fetches++; throw new Error('no network in this test'); }) as typeof fetch;
  try {
    setup?.();
    const made = standIn(scene);
    await made.controller.ensureVoiceReady();
    await new Promise(resolve => setTimeout(resolve, 0));
    return { ...made, state: made.controller.snapshot(), fetches: () => fetches, memory };
  } finally {
    globalThis.fetch = realFetch;
    delete globals.localStorage;
  }
}
const at = (state: SharedLocationReport['state'], mode: SharedLocationReport['mode'], unwritablePath: string | null = null): SharedLocationReport => ({ state, mode, unwritablePath });
const small = new Set(KOKORO_MODEL.files.filter(file => file.byteLength < 1_000_000).map(file => file.sha256));
const large = KOKORO_MODEL.files.find(file => file.byteLength > 1_000_000)!;

// §L.57.4 P1 and P2, for the compact voice's 93 MB.
const P1 = 'Get the voice once (93 MB). It is kept in one place for all our apps on this device, so none of them downloads it again, and it works without a connection.';
const P2 = 'Get the voice once (93 MB). After that it works without a connection.';
const P3_SHARED = 'Part of the voice is already on this device. Get the remaining 93 MB. It is kept in one place for all our apps on this device, so none of them downloads it again.';

test('§L.57.4 sizes and wording helpers', () => {
  assert.equal(megabytes(92_887_010), 93);
  assert.equal(megabytes(1_000_000), 1);
  assert.equal(megabytes(1_000_001), 2);
  assert.equal(FILES.reduce((n, file) => n + file.byteLength, 0), 92_887_010);
  assert.equal(downloadOfferText(92_887_010, false, true), P1);
  assert.equal(downloadOfferText(92_887_010, false, false), P2);
  assert.equal(downloadOfferText(522_240, true, false), 'Part of the voice is already on this device. Get the remaining 1 MB.');
  assert.equal(downloadOfferText(522_240, true, true), 'Part of the voice is already on this device. Get the remaining 1 MB. It is kept in one place for all our apps on this device, so none of them downloads it again.');
  assert.equal(optionSuffix(['shared', 'older'], 0), ' · ready');
  assert.equal(optionSuffix(['private', 'private'], 0), ' · ready');
  assert.equal(optionSuffix(['shared', null], 92_361_116), ' · 93 MB to get');
  assert.equal(NOTE_SEARCHING, 'Looking for the voice on this device…');   // N1
  assert.equal(NOTE_DOWNLOADING, 'Getting the voice… {a} of {n} MB');       // N2
  assert.equal(NOTE_PREPARING, 'Getting the voice ready…');                 // N4
});

test('§L.49.4 step 1: while a folder card is due, nothing is looked up and nothing is fetched', async () => {
  // §L.57.2(1): `ask` shows its card in the application; on the web it does not (tested below).
  for (const state of ['ask', 'ask-again', 'lost'] as const) {
    const run = await prepared({ report: at(state, state === 'ask-again' ? 'web-origin-idb' : 'app-private-fallback') });
    assert.equal(run.state.modelStatus, 'awaiting-shared-folder', state);
    assert.equal(run.state.locationState, state);
    assert.equal(run.state.statusNote, null);
    assert.equal(run.calls.lookups, 0);
    assert.equal(run.fetches(), 0);
    assert.equal(run.calls.privateOnly, false);
  }
});

test('§L.49.4 step 5: the offer names the size still to fetch and the destination, and fetches nothing until Download', async () => {
  const kept = await prepared({ report: at('ask', 'app-private-fallback') }, () => (globals.localStorage as Storage).setItem('sanctissimissa.kokoro.privateApproved.v1', '1'));
  assert.equal(kept.state.locationState, 'private-chosen');
  assert.equal(kept.calls.privateOnly, true);
  assert.equal(kept.state.modelStatus, 'awaiting-model-consent');
  assert.equal(kept.state.statusNote, P2);
  assert.equal(kept.state.modelSuffixes?.[KOKORO_MODEL.id], ' · 93 MB to get');
  assert.equal(kept.fetches(), 0);

  const browser = await prepared({ report: at('private-only', 'web-origin-idb') });
  assert.equal(browser.state.statusNote, P2);

  const shared = await prepared({ report: at('shared', 'android-saf-shared') });
  assert.equal(shared.state.statusNote, P1);
  assert.equal(shared.calls.privateOnly, false);

  const partial = await prepared({ report: at('shared', 'desktop-org-shared'), shared: small });
  assert.equal(partial.state.statusNote, P3_SHARED);
  assert.equal(partial.fetches(), 0);
});

test('§L.49.6 a damaged shared copy is named before the offer; §L.49.8 S16 and S17', async () => {
  const damaged = await prepared({ report: at('shared', 'desktop-org-shared'), damaged: new Set([large.sha256]) });
  assert.equal(damaged.state.modelStatus, 'awaiting-model-consent');
  assert.equal(damaged.state.statusNote, `A saved copy of the voice was damaged, so it wasn't used. ${P1}`);

  const nav = globalThis.navigator as unknown as Record<string, unknown>;
  Object.defineProperty(nav, 'onLine', { value: false, configurable: true });
  try {
    const offline = await prepared({ report: at('shared', 'desktop-org-shared') });
    assert.equal(offline.state.modelStatus, 'error');
    assert.equal(offline.state.statusNote, "The voice isn't on this device yet and there is no connection. Connect once to get it.");
    assert.equal(offline.fetches(), 0);
  } finally { delete nav.onLine; }

  const unwritable = await prepared({ report: at('shared', 'desktop-org-shared', '/x/mba.robin') });
  assert.equal(unwritable.state.modelStatus, 'error');
  assert.equal(unwritable.state.statusNote, "The voice couldn't be saved on this computer, so it will be downloaded again next time.");
});

test('§L.49.4 step 3: a voice found only in the private store is copied to the shared folder, with no download', async () => {
  const everything = new Set(FILES.map(file => file.sha256));
  const run = await prepared({ report: at('shared', 'android-saf-shared'), kept: everything });
  assert.deepEqual([...run.calls.puts].sort(), [...everything].sort(), 'each of the five files is published once');
  assert.equal(run.fetches(), 0);
  // With the location private, nothing is copied anywhere.
  const kept = await prepared({ report: at('private-only', 'web-origin-idb'), kept: everything });
  assert.equal(kept.calls.puts.length, 0);
  assert.equal(kept.fetches(), 0);
});

test('§L.49.4 step 6: a folder lost during the search shows the folder card and writes nothing privately', async () => {
  const run = await prepared({ report: at('shared', 'android-saf-shared'), lostOnRead: true });
  assert.equal(run.state.modelStatus, 'awaiting-shared-folder');
  assert.equal(run.state.locationState, 'lost');
  assert.equal(run.calls.puts.length, 0);
  assert.equal(run.fetches(), 0);
});

// ── L63.4: a voice kept in the app is copied to the shared folder ─────────────
const COPYING = 'Sharing the voice with our other apps…'; // N9
/** Where the controller holds the large file to be: the suffix no longer tells the two places apart (§L.57.5). */
const heldIn = (controller: KokoroTtsController) => (controller as unknown as { sources: Map<string, string> }).sources.get(fullFile.sha256);
const fullFile = KOKORO_FULL_MODEL.files.find(file => file.path.startsWith('onnx/'))!;
/**
 * The installed Android application, stood in at its edge: the real store and
 * controller run, and `invoke` answers as the native side does. Only the large
 * file goes through it; the small files are simply in the shared folder.
 */
async function inApplication(copy: (attempt: number) => Promise<Record<string, unknown>>, report: SharedLocationReport,
  body: (run: { calls: string[]; controller: KokoroTtsController; fetches: () => number }) => Promise<void>) {
  const before = { isTauri: globals.isTauri, window: globals.window, Worker: globals.Worker, localStorage: globals.localStorage, fetch: globalThis.fetch };
  const calls: string[] = [];
  let copies = 0;
  let copied = false;
  let fetches = 0;
  const memory = new Map<string, string>();
  globals.localStorage = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value); }, removeItem: (key: string) => { memory.delete(key); } };
  globalThis.fetch = (async () => { fetches++; throw new Error('no network in this test'); }) as typeof fetch;
  globals.isTauri = true;
  globals.window = {
    addEventListener: () => {},
    __TAURI_INTERNALS__: {
      invoke: async (command: string, args: { request: { op: string; scope?: string; assetId?: string; path?: string; generation?: string } }) => {
        const { request } = args;
        if (command === 'kokoro_native_control') { calls.push(request.op); return { threads: 1, loadMs: 1 }; }
        assert.equal(command, 'shared_asset_command');
        if (request.op === 'model-meta') {
          const here = request.assetId === fullFile.sha256 && (request.scope === 'private' || copied);
          return { present: here, damaged: false };
        }
        calls.push(request.op);
        if (request.op === 'model-copy') {
          assert.equal(request.assetId, fullFile.sha256);
          assert.equal(request.scope, undefined);
          assert.equal(request.path, undefined, 'the page names no path');
          assert.match(request.generation ?? '', /^[0-9]{16}-[0-9a-f]{32}$/);
          const reply = await copy(++copies);
          if (reply.present === true) copied = true;
          return reply;
        }
        throw new Error('unexpected ' + request.op);
      },
    },
  };
  globals.Worker = class {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    postMessage(message: { id: number }) { queueMicrotask(() => this.onmessage?.({ data: { id: message.id, ok: true } })); }
    terminate() {}
  };
  class Store extends SharedAssetStore {
    override async getLocationReport() { return report; }
    override async getMeta() { return null; }
    override async getModelBytes() { return new Uint8Array(8); }
    override async getPrivateModelBytes() { return new Uint8Array(8); }
    override async modelPresence(file: SharedModelFile) { return file.path.startsWith('onnx/') ? super.modelPresence(file) : 'shared' as const; }
  }
  try {
    await body({ calls, controller: new KokoroTtsController({ sharedAssets: new Store() }), fetches: () => fetches });
  } finally {
    globalThis.fetch = before.fetch;
    for (const key of ['isTauri', 'window', 'Worker', 'localStorage'] as const) if (before[key] === undefined) delete globals[key]; else globals[key] = before[key];
  }
}
const settled = () => new Promise(resolve => setTimeout(resolve, 5));

test('§L.63.3 a voice kept only in the app is copied once, natively, after the engine has loaded it', async () => {
  let finish: (reply: Record<string, unknown>) => void = () => {};
  await inApplication(() => new Promise(resolve => { finish = resolve; }), at('shared', 'android-saf-shared'), async ({ calls, controller, fetches }) => {
    await controller.ensureVoiceReady();
    await settled();
    assert.equal(controller.snapshot().modelStatus, 'ready', 'the reading does not wait for the copy');
    assert.deepEqual(calls, ['load', 'model-copy'], 'one copy, after the load, and no model-read');
    assert.equal(controller.snapshot().statusNote, COPYING);
    assert.equal(heldIn(controller), 'private');
    // Playing again while it runs starts no second copy.
    await controller.ensureVoiceReady();
    finish({ present: true });
    await settled();
    assert.equal(heldIn(controller), 'shared');
    assert.equal(controller.snapshot().modelSuffixes?.[KOKORO_FULL_MODEL.id], ' · ready');
    assert.notEqual(controller.snapshot().statusNote, COPYING);
    assert.deepEqual(calls, ['load', 'model-copy']);
    assert.equal(fetches(), 0);
  });
});

test('§L.63.4 a copy that fails leaves the voice ready and is tried again at the next preparation', async () => {
  await inApplication(async attempt => { if (attempt === 1) throw new Error('No space left on device'); return { present: true }; }, at('shared', 'android-saf-shared'), async ({ calls, controller }) => {
    await controller.ensureVoiceReady();
    await settled();
    assert.equal(controller.snapshot().modelStatus, 'ready');
    assert.notEqual(controller.snapshot().statusNote, COPYING);
    assert.equal(heldIn(controller), 'private');
    // The engine is let go, as when the app is opened again.
    (controller as unknown as { closeWorker(error: Error): void }).closeWorker(new Error('closed'));
    await controller.ensureVoiceReady();
    await settled();
    assert.deepEqual(calls, ['load', 'model-copy', 'load', 'model-copy']);
    assert.equal(heldIn(controller), 'shared');
    assert.equal(controller.snapshot().modelSuffixes?.[KOKORO_FULL_MODEL.id], ' · ready');
  });
});

test('§L.63.4 a folder lost during the copy shows the folder card, and the voice stays ready', async () => {
  let finish: (reply: Record<string, unknown>) => void = () => {};
  await inApplication(() => new Promise(resolve => { finish = resolve; }), at('shared', 'android-saf-shared'), async ({ controller }) => {
    await controller.ensureVoiceReady();
    finish({ lost: true });
    await settled();
    assert.equal(controller.snapshot().locationState, 'lost');
    assert.equal(controller.snapshot().modelAvailability, 'permission');
    assert.equal(controller.snapshot().modelStatus, 'ready');
  });
});

test('§L.63.3 with the location private nothing is copied', async () => {
  await inApplication(async () => ({ present: true }), at('private-only', 'app-private-fallback'), async ({ calls, controller }) => {
    await controller.ensureVoiceReady();
    await settled();
    assert.equal(controller.snapshot().modelStatus, 'ready');
    assert.deepEqual(calls, ['load']);
  });
});

test('§L.63.3 a copy that ends after another folder was chosen says nothing about that folder', async () => {
  const finish: ((reply: Record<string, unknown>) => void)[] = [];
  await inApplication(() => new Promise(resolve => { finish.push(resolve); }), at('shared', 'android-saf-shared'), async ({ calls, controller }) => {
    await controller.ensureVoiceReady();
    const store = (controller as unknown as { sharedAssets: SharedAssetStore }).sharedAssets;
    store.requestSharedFolder = async () => ({}) as never;
    await controller.chooseSharedFolder();
    await settled();
    assert.equal(calls.filter(op => op === 'model-copy').length, 2, 'the new folder gets a copy of its own');
    finish[0]({ present: true });
    await settled();
    assert.equal(heldIn(controller), 'private');
    finish[1]({ present: true });
    await settled();
    assert.equal(heldIn(controller), 'shared');
    assert.equal(controller.snapshot().modelSuffixes?.[KOKORO_FULL_MODEL.id], ' · ready');
  });
});

// ── SMF3 and L57.3: the card and the layout rule (the node test runner cannot load .tsx) ─
test('§L.57.4/§L.57.5 card wording is exact, superseded wording is gone, and the title sits on its own line', () => {
  const card = readFileSync(new URL('../src/ui/tts/VoiceGateCard.tsx', import.meta.url), 'utf8');
  const engine = readFileSync(new URL('../src/core/tts/kokoroEngine.ts', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/ui/library/library.css', import.meta.url), 'utf8');
  for (const wanted of [
    'Hear this read aloud', 'Get the voice and listen', 'Not now',
    'Our apps keep one voice on this device and share it, so it is only ever downloaded once. To look for it, Android asks you to allow one folder. It opens next: tap Use this folder, then Allow.',
    "choose: 'Continue'", 'Keep the voice in this app only', 'Keep the voice in this browser only',
    "The shared voice can\\'t be reached",
    'The folder our apps share was moved or is no longer allowed. Allow it again: it opens next. Tap Use this folder, then Allow.',
    'Allow the shared voice again', 'Your browser needs your OK again to use the voice folder you chose.', "choose: 'Allow'",
    'Share the voice with our apps on this computer', "Choose the folder our apps share. It is named mba.robin; make it if it isn\\'t there.", "choose: 'Choose folder'",
    'Kept in one place for all our apps on this device', 'Kept in this app only', 'Kept in this browser only', 'Share it with our other apps',
    'Get the voice now ({controller.downloadMegabytes} MB)?', "You're on mobile data or a metered connection.", 'Get it now', 'Wait for Wi-Fi',
    '<summary>Voice options</summary>', 'Voice size <select', 'The larger voice reads faster on this device.',
    'aria-label="Voice download"', 'aria-label="Shared voice"', 'aria-label="Voice download progress"',
    '<details className="voice-gate-options">',
  ]) assert.ok(card.includes(wanted), `card must say: ${wanted}`);
  for (const gone of [
    'Look in the shared folder first', 'Another app may already have put this voice', 'Allow the shared folder again',
    'The shared folder is no longer available', 'Keep it in this app only', 'Keep it in this browser only',
    ' is not on this device yet', '>Download</button>', 'Shared folder: mba.robin', '(not shared)', 'Use shared folder',
    'On-device audio model', 'Metered network detected', 'Download now', 'The full voice file',
    'Choose the shared mba.robin folder', 'Use private storage instead', 'Use browser storage instead', 'Choose shared folder',
    'mba.robin shared storage', 'This browser origin only', 'Private app storage (not shared)', 'Download missing files',
    'Checking local files', 'Verified installed', 'Download required', 'Storage permission required',
  ]) assert.ok(!card.includes(gone), `card must no longer say: ${gone}`);
  assert.ok(!/<details[^>]*\bopen\b/.test(card), 'Voice options is closed until the listener opens it');
  for (const gone of [
    'Select the shared mba.robin folder to reuse Kokoro assets across apps.',
    'Shared folder not granted. Choose the mba.robin folder or explicitly use non-shared storage.',
    'The selected model or voice is not installed. Download only the missing verified files?',
    'Kokoro files missing or damaged. Connect to download the verified assets.',
    'Download the verified Kokoro assets to enable on-device audio.',
    'Checking verified shared model assets…', 'Downloading verified Kokoro assets…', 'Initializing on-device Kokoro inference…',
    'Download {n} MB into', 'Found in the shared folder', 'Copying {label}', '{label}', '{place}', '{path}', '{message}',
    'Kokoro audio failed', 'Retry Kokoro playback', 'Kokoro audio is still being prepared', 'Tap Play to start audio',
  ]) assert.ok(!engine.includes(gone), `controller must no longer say: ${gone}`);
  assert.equal(css.split('.voice-gate-copy > strong { display: block; margin-bottom: 2px; }').length - 1, 1);
});

// ── L57.5: §L.57.10 acceptance ───────────────────────────────────────────────
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
/** What reaches the screen from a source file: JSX text, accessible names, and quoted sentences (a capital or a space marks one; code values have neither). */
function shownText(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter(line => !/^\s*(\/\/|import )/.test(line)).map(line => line.replace(/\s\/\/ .*$/, '')).join('\n');
  const found: string[] = [];
  for (const match of code.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) if (/^[A-Z ]|\s/.test(match[1])) found.push(match[1]);
  for (const match of code.matchAll(/aria-label="([^"]*)"/g)) found.push(match[1]);
  for (const match of code.matchAll(/>([^<>{}=;]*[A-Za-z][^<>{}=;]*)</g)) found.push(match[1].trim());
  return found;
}
test('§L.57.10(1) no sentence about the voice shows a technical word', () => {
  const p5 = 'pick the one named mba.robin.';
  const p9 = 'It is named mba.robin; make it if it isn';
  for (const path of ['src/core/tts/kokoroEngine.ts', 'src/ui/tts/VoiceGateCard.tsx', 'src/ui/tts/AudioMiniPlayer.tsx']) {
    const shown = shownText(read(path)).filter(text => !/^(Kokoro|Shared storage|Invalid|Model file|Streaming|SHA-256|Secure-context)/.test(text) || path !== 'src/core/tts/kokoroEngine.ts');
    assert.ok(shown.length > 5, `${path}: the reader of shown text found too little`);
    for (const text of shown) {
      for (const word of ['Kokoro', 'model', 'asset', 'verified', 'on-device', 'Supertonic']) assert.ok(!text.toLowerCase().includes(word.toLowerCase()), `${path} shows "${word}": ${text}`);
      if (text.includes('mba.robin')) assert.ok(text.includes(p5) || text.includes(p9), `${path} shows the folder's name outside P5 and P9: ${text}`);
    }
  }
  const assets = read('src/core/tts/kokoroAssets.ts');
  assert.ok(assets.includes("label: 'English voice · larger'") && assets.includes("label: 'English voice · smaller'"));
  assert.ok(!/label: '[^']*Kokoro/.test(assets));
  const guide = read('src/ui/MassReferenceView.tsx');
  assert.ok(guide.includes('Map, with English read aloud on your device and an Ordinary Form comparison for every article.'));
  const library = read('src/ui/library/LibraryView.tsx').replace(/\s+/g, ' ');
  assert.ok(library.includes('Every English book can be read aloud on your device, with each word lit as it is spoken.'));
  for (const page of [guide, library]) assert.ok(!page.includes('Kokoro') && !page.includes('on-device'));
});

test('§L.57.10(2) on the web with nothing saved, Listen offers P2 with no folder card, and "Not now" leaves no card and no request', async () => {
  const run = await prepared({ report: at('ask', 'web-origin-idb') });
  assert.equal(run.state.modelStatus, 'awaiting-model-consent', 'the offer, not the folder card');
  assert.equal(run.state.statusNote, P2);
  assert.equal(run.calls.privateOnly, true, "the browser's own storage is used");
  assert.equal(run.fetches(), 0);
  run.controller.declineModelDownload();
  assert.equal(run.controller.snapshot().modelStatus, 'idle');
  assert.equal(run.controller.snapshot().statusNote, null);
  assert.equal(run.fetches(), 0);
  assert.equal(run.memory.size, 0, '"Not now" stores nothing');
  // A folder the listener chose earlier is still honoured with its card.
  const again = await prepared({ report: at('ask-again', 'web-origin-idb') });
  assert.equal(again.state.modelStatus, 'awaiting-shared-folder');
});

test('§L.57.4 closing the folder picker leaves the offer and its size on screen; the wrong folder shows P5', async () => {
  const closed = await prepared({ report: at('ask', 'web-origin-idb'), pickerFails: 'The user aborted a request.' });
  assert.equal(closed.state.statusNote, P2);
  await closed.controller.chooseSharedFolder();
  assert.equal(closed.controller.snapshot().modelStatus, 'awaiting-model-consent');
  assert.equal(closed.controller.snapshot().statusNote, P2, 'the size is still shown beside the button that accepts it');
  const wrong = await prepared({ report: at('ask', 'web-origin-idb'), pickerFails: WRONG_FOLDER_NAME });
  await wrong.controller.chooseSharedFolder();
  assert.equal(wrong.controller.snapshot().statusNote, NOTE_WRONG_FOLDER);
});

test('§L.57.10(3) with the shared folder empty the offer is P1', async () => {
  const run = await prepared({ report: at('shared', 'desktop-org-shared') });
  assert.equal(run.state.modelStatus, 'awaiting-model-consent');
  assert.equal(run.state.statusNote, P1);
});

test('§L.57.10(4) a failed request shows N13, a file that is not the pinned one N14, and neither names a file', async () => {
  const memory = new Map<string, string>();
  globals.localStorage = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value); }, removeItem: (key: string) => { memory.delete(key); } };
  const realFetch = globalThis.fetch;
  try {
    for (const [answer, wanted] of [
      [async () => { throw new Error('onnx/model_quantized.onnx: HTTP 503'); }, "The voice couldn't be downloaded. Check your connection and press Listen again."],
      [async () => new Response(new Uint8Array(8)), "The download didn't arrive intact, so it wasn't used. Press Listen to try again."],
    ] as const) {
      globalThis.fetch = answer as unknown as typeof fetch;
      const { controller } = standIn({ report: at('private-only', 'web-origin-idb') });
      await controller.ensureVoiceReady();
      controller.approveModelDownload();
      for (let i = 0; i < 50 && controller.snapshot().modelStatus !== 'error'; i++) await new Promise(resolve => setTimeout(resolve, 5));
      const note = controller.snapshot().statusNote ?? '';
      assert.equal(note, wanted);
      assert.ok(!/onnx|\.json|\.bin|HTTP|SHA/.test(note));
    }
  } finally { globalThis.fetch = realFetch; delete globals.localStorage; }
});

test('§L.57.10(3) with the shared folder holding the voice, nothing is offered or fetched', async () => {
  const run = await prepared({ report: at('shared', 'desktop-org-shared'), shared: new Set(FILES.map(file => file.sha256)) });
  assert.notEqual(run.state.modelStatus, 'awaiting-model-consent');
  assert.notEqual(run.state.modelStatus, 'awaiting-shared-folder');
  assert.equal(run.fetches(), 0);
});

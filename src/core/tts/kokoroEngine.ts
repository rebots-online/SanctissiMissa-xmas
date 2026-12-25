import { useEffect, useState } from 'react';
import { SharedAssetStore, SharedFolderLostError, type SharedModelFile } from '../storage/sharedAssets.ts';
import { decideVoiceDownloadAction, detectNetworkMetering } from './meteredGate.ts';
import { MODEL_FILES, VOICE_FILES, KOKORO_MODEL, TTS_MODELS, type KokoroVoiceId } from './kokoroAssets.ts';
import { compatibleModels, requiredModelFiles, type RegisteredModelDescriptor } from '../model-store/registry.ts';
import type { SpeakSectionRequest, TtsPlaybackState, TtsModelLocationState, KaraokeWordSpan } from './types.ts';
import { activeWordAtTime, tokenizeEnglishLines } from './wordTiming.ts';
import { hasInitialMarks } from '../text/initialMark.ts';

export const ALLOWED_RATES = [0.75, 1.0, 1.25, 1.5, 2.0] as const;
export const ALLOWED_SLEEP_MINUTES = [null, 10, 20, 30] as const;
const CELLULAR_CONSENT_KEY = 'sanctissimissa.kokoro.cellularApproved.v1';
const WAIT_WIFI_KEY = 'sanctissimissa.kokoro.waitForWifi.v1';
const VOICE_KEY = 'sanctissimissa.kokoro.voice.v1';
const MODEL_KEY = 'sanctissimissa.tts.model.v1';
// Compatibility only: old app generations remain readable. New acquisitions
// are stored in the organization-wide model registry (architecture L.31).
const BUCKET = 'kokoro-82m';
const SAMPLE_RATE = 24000;
// The listener's "keep it in this app / this browser only" choice (§L.49.4 `private-chosen`).
const PRIVATE_KEY = 'sanctissimissa.kokoro.privateApproved.v1';

// §L.49.8 wording, closed and exact. {label} is the model record's label, {n}
// whole megabytes, rounded up. The three progress lines are the only ones;
// §L.47 replaces NOTE_DOWNLOADING and NOTE_PREPARING with its own (M1 to M4).
export const NOTE_SEARCHING = 'Looking for {label} on this device…';            // S18
export const NOTE_DOWNLOADING = 'Downloading {label}…';                          // S19
export const NOTE_PREPARING = 'Preparing the voice…';                            // S20
const NOTE_FOUND_SHARED = 'Found in the shared folder. No download needed.';     // S6
const OFFER = 'Download {n} MB into {where}?';                                   // S7
const OFFER_PARTIAL = 'Part of it is already here. Download the missing {n} MB into {where}?'; // S8
const NOTE_COPYING = 'Copying {label} to the shared folder…';                    // S9
const NOTE_DAMAGED = 'A copy in the shared folder is damaged and was not used.'; // S10
const SUFFIX_SHARED = ' · in shared folder';                                     // S13
const SUFFIX_PRIVATE = ' · in this app';                                         // S14
const SUFFIX_DOWNLOAD = ' · download {n} MB';                                    // S15
const NOTE_OFFLINE = '{label} is not on this device and there is no connection.'; // S16
const NOTE_UNWRITABLE = 'The shared folder cannot be written: {path}';           // S17
export type DownloadDestination = 'the shared mba.robin folder' | 'this app only' | 'this browser only';
/** Where a needed file was found (§L.49.4 step 2), or that it was just fetched. */
export type ModelFileSource = 'shared' | 'older' | 'private' | 'download';

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => key in values ? String(values[key]) : whole);
}
/** §L.49.8 {n}: bytes ÷ 1,000,000, rounded up. */
export function megabytes(bytes: number): number { return Math.ceil(bytes / 1_000_000); }
/** §L.49.8 S7, or S8 when part of the model is already on the device. */
export function downloadOfferText(missingBytes: number, anyFound: boolean, where: DownloadDestination): string {
  return fill(anyFound ? OFFER_PARTIAL : OFFER, { n: megabytes(missingBytes), where });
}
/** §L.49.4 "Choosing": the one closed suffix of a model's option. */
export function optionSuffix(sources: readonly (ModelFileSource | null)[], missingBytes: number): string {
  if (missingBytes > 0 || sources.includes(null)) return fill(SUFFIX_DOWNLOAD, { n: megabytes(missingBytes) });
  return sources.every(source => source === 'shared' || source === 'older') ? SUFFIX_SHARED : SUFFIX_PRIVATE;
}
// The older `shared-assets/kokoro-82m` layout names files by an asset id, not by SHA-256.
function olderAssetId(file: SharedModelFile): string | null {
  return [...MODEL_FILES, ...Object.values(VOICE_FILES)].find(asset => asset.sha256 === file.sha256)?.assetId ?? null;
}

function stored(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function store(key: string, value: string | null): void {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* private browser */ }
}
function errorMessage(error: unknown) { return error instanceof Error ? error.message : String(error); }
function voiceId(): KokoroVoiceId {
  const value = stored(VOICE_KEY);
  return value && Object.hasOwn(VOICE_FILES, value) ? value as KokoroVoiceId : 'af_heart';
}
function exactBuffer(bytes: Uint8Array): ArrayBuffer {
  if (bytes.buffer instanceof ArrayBuffer && bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) return bytes.buffer;
  return Uint8Array.from(bytes).buffer;
}
async function validBytes(bytes: Uint8Array, file: SharedModelFile) {
  if (bytes.byteLength !== file.byteLength) return false;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', exactBuffer(bytes)));
  return Array.from(hash, b => b.toString(16).padStart(2, '0')).join('') === file.sha256;
}
interface WorkerReply { id: number; ok: boolean; error?: string; samples?: Float32Array; sampleRate?: number }
interface AudioPiece { samples: Float32Array; first: number; last: number; }
interface Pending { resolve(value: WorkerReply): void; reject(error: Error): void }

export class KokoroTtsController {
  private readonly sharedAssets: SharedAssetStore;
  private state: TtsPlaybackState;
  private listeners = new Set<() => void>();
  private jumpCallback: (() => void) | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private worker: Worker | null = null;
  private pending = new Map<number, Pending>();
  private workerId = 0;
  private generation = 0;
  private prepare: Promise<boolean> | null = null;
  private loadedVoices = new Set<KokoroVoiceId>();
  private audio: HTMLAudioElement | null = null;
  private audioUrl: string | null = null;
  private currentEnglishText = '';
  private request: SpeakSectionRequest | null = null;
  private selectionRequired = false;
  private playbackRequested = false;
  private synthesizingGen: number | null = null;
  private abort: AbortController | null = null;
  private approvedModelId: string | null = null;
  private location: TtsModelLocationState = 'private-only';
  private unwritablePath: string | null = null;
  private sources = new Map<string, ModelFileSource>();
  private held = new Map<string, Uint8Array>();
  private saving = new Set<string>();
  private afterSaving: string | null = null;

  constructor(opts?: { sharedAssets?: SharedAssetStore; modelBaseUrl?: string }) {
    this.sharedAssets = opts?.sharedAssets ?? new SharedAssetStore();
    this.state = {
      activeNodeKey: null, title: '', sourceLabel: '', status: 'idle', words: [],
      currentWordIndex: -1, activeWord: null, rate: 1, sleepTimerMinutes: null,
      sleepEndsAtMs: null, elapsedMs: 0, durationMs: 0, modelStatus: 'unloaded',
      modelProgress: 0, voiceId: voiceId(), statusNote: null,
      selectedModelId: KOKORO_MODEL.id, modelAvailability: 'checking',
    };
    const remembered = stored(MODEL_KEY);
    if (remembered && this.models.some(model => model.id === remembered)) this.state.selectedModelId = remembered;
    if (typeof window !== 'undefined') window.addEventListener('online', () => {
      if (this.request && this.state.modelStatus === 'deferred-wait-wifi' && detectNetworkMetering() !== 'metered') this.resumeRequest();
    });
  }
  get models() { return compatibleModels(TTS_MODELS, KOKORO_MODEL.engineId, 'tts', 'en'); }
  selectModel(id: string): void {
    if (!this.models.some(model => model.id === id)) return;
    store(MODEL_KEY, id);
    this.emit({ selectedModelId: id });
    // Selection alone never authorizes network acquisition.
  }
  private get descriptor() { return this.models.find(model => model.id === this.state.selectedModelId) ?? KOKORO_MODEL; }
  approveModelDownload(): void {
    this.approvedModelId = this.state.selectedModelId;
    if (this.request) this.resumeRequest(); else void this.ensureVoiceReady();
  }
  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  snapshot(): TtsPlaybackState { return { ...this.state }; }
  private emit(patch: Partial<TtsPlaybackState>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }
  private closeWorker(error: Error): void {
    this.worker?.terminate();
    this.worker = null;
    this.loadedVoices.clear();
    for (const waiter of this.pending.values()) waiter.reject(error);
    this.pending.clear();
  }
  private rpc(message: Record<string, unknown>, transfer: Transferable[] = []): Promise<WorkerReply> {
    if (!this.worker) {
      const worker = new Worker(new URL('./kokoro.worker.ts', import.meta.url), { type: 'module' });
      this.worker = worker;
      worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
        const waiter = this.pending.get(data.id);
        if (!waiter) return;
        this.pending.delete(data.id);
        if (data.ok) waiter.resolve(data); else waiter.reject(new Error(data.error || 'Kokoro inference failed'));
      };
      worker.onerror = e => this.closeWorker(new Error(e.message || 'Kokoro worker failed'));
      worker.onmessageerror = () => this.closeWorker(new Error('Kokoro worker message could not be decoded'));
    }
    const id = ++this.workerId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try { this.worker!.postMessage({ ...message, id }, transfer); }
      catch (error) { this.pending.delete(id); reject(error); }
    });
  }
  /** §L.49.4 step 2: the first source that verifies, in order; never the network. */
  private async cacheBytes(file: SharedModelFile): Promise<{ bytes: Uint8Array; source: ModelFileSource } | null> {
    const older = olderAssetId(file);
    const fromOlder = async (scope?: 'private'): Promise<Uint8Array | null> => {
      if (!older) return null;
      const meta = await this.sharedAssets.getMeta(BUCKET, older, scope);
      if (!meta || meta.byteLength !== file.byteLength) return null;
      const bytes = await this.sharedAssets.getAssetBytes(BUCKET, older, scope);
      return bytes && await validBytes(bytes, file) ? bytes : null;
    };
    if (this.location !== 'private-chosen' && this.location !== 'private-only') {
      const shared = await this.sharedAssets.getModelBytes(file);       // (a) models/sha256
      if (shared) return { bytes: shared, source: 'shared' };
      const legacy = await fromOlder();                                 // (b) shared-assets/kokoro-82m
      if (legacy) return { bytes: legacy, source: 'older' };
    }
    const kept = await this.sharedAssets.getPrivateModelBytes(file) ?? await fromOlder('private'); // (c)
    return kept ? { bytes: kept, source: 'private' } : null;
  }
  private async downloadFile(file: SharedModelFile, signal: AbortSignal, onProgress: (n: number) => void): Promise<{ bytes: Uint8Array; source: ModelFileSource }> {
    // Recheck immediately before each network acquisition: a sibling app may
    // have completed the same verified file since the preparation scan.
    const existing = await this.cacheBytes(file);
    if (existing) return existing;
    const response = await fetch(`https://huggingface.co/${this.descriptor.source.repo}/resolve/${this.descriptor.source.revision}/${file.path}`, { signal });
    if (!response.ok) throw new Error(`${file.path}: HTTP ${response.status}`);
    const bytes = new Uint8Array(file.byteLength);
    if (!response.body) throw new Error('Streaming model download is not supported by this browser');
    const reader = response.body.getReader();
    let received = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (received + value.byteLength > bytes.byteLength) throw new Error('Model file exceeds verified length');
        bytes.set(value, received); received += value.byteLength; onProgress(received);
      }
    } finally { reader.releaseLock(); }
    if (received !== bytes.length || !(await validBytes(bytes, file))) throw new Error(`SHA-256 verification failed for ${file.path}`);
    // Verified here; where it is saved is decided in useAtOnce alone.
    return { bytes, source: 'download' };
  }
  /**
   * §L.49.4 steps 3 and 5: a verified file is used at once, and its saving
   * runs beside the reading. This is the only caller of saveBeside; §L.47.11
   * replaces this one decision when Listen is built.
   */
  private useAtOnce(file: SharedModelFile, bytes: Uint8Array, source: ModelFileSource): void {
    this.held.set(file.sha256, bytes);
    this.sources.set(file.sha256, source);
    if (source === 'download' || (this.location === 'shared' && (source === 'older' || source === 'private'))) this.saveBeside(file, bytes);
  }
  private saveBeside(file: SharedModelFile, bytes: Uint8Array): void {
    // The caller hands its buffer to the engine, so the save keeps its own copy.
    if (this.saving.has(file.sha256)) return;
    const copy = bytes.slice();
    const toShared = this.location === 'shared';
    const from = this.sources.get(file.sha256);
    this.saving.add(file.sha256);
    void this.sharedAssets.putModelBytes(file, copy).then(
      () => { this.sources.set(file.sha256, toShared ? 'shared' : 'private'); },
      error => {
        // Not shown: without a .complete marker the file is never used from the
        // folder and is offered again next time (§L.49.4 step 5). A lost folder is shown.
        if (from === 'download' && this.sources.get(file.sha256) === 'download') this.sources.delete(file.sha256);
        if (error instanceof SharedFolderLostError) void this.folderLost();
      },
    ).finally(() => {
      this.saving.delete(file.sha256);
      if (this.saving.size) return;
      const copying = fill(NOTE_COPYING, { label: this.descriptor.label });
      this.emit({ modelSuffixes: { ...this.state.modelSuffixes, [this.descriptor.id]: this.suffixOf(this.descriptor) },
        ...(this.state.statusNote === copying ? { statusNote: this.afterSaving } : {}) });
    });
  }
  private suffixOf(model: RegisteredModelDescriptor): string {
    const files = requiredModelFiles(model, this.state.voiceId);
    const sources = files.map(file => this.sources.get(file.sha256) ?? null);
    return optionSuffix(sources, files.reduce((n, file, i) => n + (sources[i] ? 0 : file.byteLength), 0));
  }
  /** §L.49.4 step 6: stop, show the folder card, and write nothing to the private store in its place. */
  private async folderLost(): Promise<void> {
    this.abort?.abort();
    try { await this.storageStatus(); } catch { /* the card below still tells the listener what to do */ }
    if (!this.selectionRequired) { this.location = 'lost'; this.selectionRequired = true; this.emit({ locationState: 'lost' }); }
    this.emit({ modelAvailability: 'permission', statusNote: null,
      ...(this.state.modelStatus === 'ready' ? {} : { modelStatus: 'awaiting-shared-folder' as const }) });
  }
  private async storageStatus(): Promise<void> {
    const report = await this.sharedAssets.getLocationReport();
    const undecided = report.state === 'ask' || report.state === 'ask-again' || report.state === 'lost';
    this.location = undecided && stored(PRIVATE_KEY) === '1' ? 'private-chosen' : report.state;
    this.sharedAssets.setPrivateOnly(this.location === 'private-chosen' || this.location === 'private-only');
    this.selectionRequired = this.location === 'ask' || this.location === 'ask-again' || this.location === 'lost';
    this.unwritablePath = report.unwritablePath;
    this.emit({ locationState: this.location, storageMode: report.mode, canChooseSharedFolder: this.sharedAssets.canRequestSharedFolder() });
  }
  async chooseSharedFolder(): Promise<void> {
    try {
      if (this.prepare) throw new Error('Stop the current download before changing storage.');
      // First thing, with nothing awaited before it: the browser shows its prompt only inside the click.
      if (this.location === 'ask-again') await this.sharedAssets.requestSavedPermission();
      else await this.sharedAssets.requestSharedFolder();
      await this.storageStatus();
      if (this.location !== 'shared') return;
      store(PRIVATE_KEY, null);
      this.invalidate();
      this.closeWorker(new Error('Shared storage changed'));
      this.emit({ modelStatus: 'unloaded', modelAvailability: 'checking', statusNote: null });
      if (this.request) this.resumeRequest(); else void this.ensureVoiceReady();
    } catch (error) { this.emit({ statusNote: errorMessage(error) }); }
  }
  usePrivateStorage(): void {
    store(PRIVATE_KEY, '1');
    this.selectionRequired = false;
    this.emit({ statusNote: null });
    if (this.request) this.resumeRequest(); else void this.ensureVoiceReady();
  }
  async ensureVoiceReady(forceCellularConsent = false): Promise<void> { await this.ensureReady(forceCellularConsent); }
  private ensureReady(forceCellularConsent = false): Promise<boolean> {
    if (this.prepare) return this.prepare;
    const task = this.doPrepare(forceCellularConsent);
    this.prepare = task;
    void task.finally(() => { if (this.prepare === task) this.prepare = null; });
    return task;
  }
  private async doPrepare(forceCellularConsent: boolean): Promise<boolean> {
    const abort = new AbortController();
    this.abort = abort;
    // The one model record: label, file list and sizes come from it and nowhere else.
    const model = this.descriptor;
    const label = model.label;
    try {
      if (!crypto.subtle) throw new Error('Secure-context SHA-256 is unavailable; use localhost, HTTPS, or the installed app.');
      await this.storageStatus();
      if (this.selectionRequired) {
        // §L.49.4 step 1: the card, and nothing else. No lookup, no network, no private download.
        this.emit({ modelAvailability: 'permission', modelStatus: 'awaiting-shared-folder', statusNote: null });
        return false;
      }
      if (forceCellularConsent) { store(CELLULAR_CONSENT_KEY, '1'); store(WAIT_WIFI_KEY, null); }
      const voice = this.state.voiceId as KokoroVoiceId;
      const needInit = !this.worker;
      const voiceFile = model.voices?.[voice];
      const files = [...(needInit ? model.files : []), ...(voiceFile && !this.loadedVoices.has(voice) ? [voiceFile] : [])];
      if (!files.length) { this.emit({ modelAvailability: 'installed', modelStatus: 'ready', modelProgress: 1, statusNote: null }); return true; }
      this.emit({ modelAvailability: 'checking', modelStatus: 'downloading', modelProgress: 0, statusNote: fill(NOTE_SEARCHING, { label }) });
      const total = files.reduce((n, file) => n + file.byteLength, 0);
      let checked = 0;
      let damaged = false;
      for (const file of files) {
        this.sources.delete(file.sha256);
        const found = await this.cacheBytes(file);
        if (abort.signal.aborted) return false;
        if (this.sharedAssets.modelDamaged(file)) damaged = true;
        if (found) { this.useAtOnce(file, found.bytes, found.source); checked += found.bytes.byteLength; this.emit({ modelProgress: checked / total }); }
      }
      const suffixes: Record<string, string> = { ...this.state.modelSuffixes, [model.id]: this.suffixOf(model) };
      for (const other of this.models) if (other.id !== model.id) {
        const wanted = requiredModelFiles(other, voice);
        const where: (ModelFileSource | null)[] = [];
        for (const file of wanted) where.push(await this.sharedAssets.modelPresence(file));
        if (abort.signal.aborted) return false;
        suffixes[other.id] = optionSuffix(where, wanted.reduce((n, file, i) => n + (where[i] ? 0 : file.byteLength), 0));
      }
      this.emit({ modelSuffixes: suffixes });
      const missing = files.filter(file => !this.held.has(file.sha256));
      const alreadyCached = !missing.length;
      this.emit({ modelAvailability: alreadyCached ? 'installed' : 'available' });
      if (!alreadyCached) {
        if (this.unwritablePath) { this.emit({ modelStatus: 'error', statusNote: fill(NOTE_UNWRITABLE, { path: this.unwritablePath }) }); return false; }
        if (detectNetworkMetering() === 'offline') { this.emit({ modelStatus: 'error', statusNote: fill(NOTE_OFFLINE, { label }) }); return false; }
        if (this.approvedModelId !== this.state.selectedModelId) {
          const where: DownloadDestination = this.location === 'shared' ? 'the shared mba.robin folder'
            : this.state.storageMode === 'web-origin-idb' ? 'this browser only' : 'this app only';
          const offer = downloadOfferText(missing.reduce((n, file) => n + file.byteLength, 0), missing.length < files.length, where);
          this.emit({ modelStatus: 'awaiting-model-consent', statusNote: damaged ? `${NOTE_DAMAGED} ${offer}` : offer });
          return false;
        }
      }
      const decision = decideVoiceDownloadAction({
        alreadyCached,
        network: detectNetworkMetering(), cellularApproved: forceCellularConsent || stored(CELLULAR_CONSENT_KEY) === '1',
        waitForWifi: stored(WAIT_WIFI_KEY) === '1',
      });
      if (decision === 'prompt-cellular-consent') { this.emit({ modelStatus: 'awaiting-cellular-consent', statusNote: null }); return false; }
      if (decision === 'deferred-wait-wifi') { this.emit({ modelStatus: decision, statusNote: 'Waiting for Wi-Fi. No audio is playing.' }); return false; }
      if (decision === 'offline-unavailable') { this.emit({ modelStatus: 'error', statusNote: fill(NOTE_OFFLINE, { label }) }); return false; }
      for (const file of missing) {
        const got = await this.downloadFile(file, abort.signal, n => this.emit({ modelProgress: (checked + n) / total, statusNote: fill(NOTE_DOWNLOADING, { label }) }));
        if (abort.signal.aborted) return false;
        this.useAtOnce(file, got.bytes, got.source); checked += got.bytes.length;
      }
      // Decided before the engine takes the buffers: what the status line says once ready (§L.49.4 steps 3 and 4).
      const copyingIn = this.location === 'shared' && files.some(file => { const from = this.sources.get(file.sha256); return from === 'older' || from === 'private'; });
      this.afterSaving = files.every(file => { const from = this.sources.get(file.sha256); return from === 'shared' || from === 'older'; }) ? NOTE_FOUND_SHARED : null;
      this.emit({ modelProgress: 1, statusNote: NOTE_PREPARING });
      if (needInit) {
        const assets: Record<string, ArrayBuffer> = {};
        for (const file of model.files) assets[file.path] = exactBuffer(this.held.get(file.sha256)!);
        for (const file of model.files) this.held.delete(file.sha256);
        await this.rpc({ kind: 'init', assets }, Object.values(assets));
      }
      if (voiceFile && !this.loadedVoices.has(voice)) {
        const bytes = exactBuffer(this.held.get(voiceFile.sha256)!);
        this.held.delete(voiceFile.sha256);
        await this.rpc({ kind: 'voice', voice, bytes }, [bytes]);
        this.loadedVoices.add(voice);
      }
      if (abort.signal.aborted) return false;
      this.emit({ modelAvailability: 'installed', modelStatus: 'ready',
        statusNote: copyingIn && this.saving.size ? fill(NOTE_COPYING, { label }) : this.afterSaving });
      return true;
    } catch (error) {
      if (error instanceof SharedFolderLostError) { await this.folderLost(); return false; }
      if (!abort.signal.aborted) { this.closeWorker(new Error('Kokoro initialization failed')); this.emit({ modelAvailability: 'unavailable', modelStatus: 'error', statusNote: errorMessage(error) }); }
      return false;
    } finally { this.held.clear(); if (this.abort === abort) this.abort = null; }
  }
  approveCellularDownload(): void { store(CELLULAR_CONSENT_KEY, '1'); store(WAIT_WIFI_KEY, null); this.approveModelDownload(); }
  deferUntilWifi(): void {
    store(WAIT_WIFI_KEY, '1');
    this.emit({ modelStatus: 'deferred-wait-wifi', statusNote: 'Waiting for Wi-Fi. No audio is playing.' });
  }

  private stopTimer(): void { if (this.timer !== null) { clearInterval(this.timer); this.timer = null; } }
  private releaseAudio(): void {
    this.stopTimer();
    if (this.audio) { this.audio.onended = null; this.audio.onerror = null; this.audio.pause(); this.audio.removeAttribute('src'); this.audio.load(); this.audio = null; }
    if (this.audioUrl) { URL.revokeObjectURL(this.audioUrl); this.audioUrl = null; }
  }
  private invalidate(): number {
    this.abort?.abort();
    if (this.pending.size) this.closeWorker(new Error('Kokoro generation cancelled'));
    this.releaseAudio();
    this.playbackRequested = false;
    return ++this.generation;
  }
  speakSection(req: SpeakSectionRequest): void {
    this.invalidate();
    this.request = req;
    this.currentEnglishText = req.englishText;
    this.jumpCallback = req.onJumpToPassage ?? null;
    const words = tokenizeEnglishLines(req.englishText, 1, hasInitialMarks(req.nodeKey));
    if (!words.length) { this.stop(); return; }
    this.emit({ activeNodeKey: req.nodeKey, title: req.title, sourceLabel: req.sourceLabel, status: 'loading',
      words: [], currentWordIndex: -1, activeWord: null, elapsedMs: 0, durationMs: 0, statusNote: null });
    this.resumeRequest();
  }
  private resumeRequest(): void {
    const req = this.request;
    if (!req) return;
    this.playbackRequested = true;
    if (this.synthesizingGen === this.generation) { this.emit({ status: 'loading' }); return; }
    const gen = ++this.generation;
    this.synthesizingGen = gen;
    this.emit({ status: 'loading' });
    void this.synthesize(req, gen).finally(() => { if (this.synthesizingGen === gen) this.synthesizingGen = null; });
  }
  private async synthesize(req: SpeakSectionRequest, gen: number): Promise<void> {
    try {
      // Wait for a cancelled previous initialization to finish before starting again.
      if (this.prepare) await this.prepare;
      if (gen !== this.generation) return;
      if (!await this.ensureReady() || gen !== this.generation) { if (gen === this.generation) this.emit({ status: 'paused' }); return; }
      const words = tokenizeEnglishLines(req.englishText, 1, hasInitialMarks(req.nodeKey));
      const lines = req.englishText.split('\n');
      const pieces: AudioPiece[] = [];
      this.emit({ statusNote: 'Generating Kokoro audio…' });
      // Preserve original punctuation and character offsets. Bounded chunks prevent
      // phoneme tokenizer truncation; no rubric or verse/dialogue prefix is spoken.
      for (let first = 0; first < words.length;) {
        let last = first;
        const line = lines[words[first].line];
        while (last + 1 < words.length && words[last + 1].line === words[first].line &&
          words[last + 1].end - words[first].start <= 130 &&
          !/[.!?]/.test(line.slice(words[last].end, words[last + 1].start))) last++;
        const following = words[last + 1];
        const end = following?.line === words[first].line ? following.start : line.length;
        let text = line.slice(words[first].start, end).trim();
        if (!/[.!?,;:]$/.test(text)) text += '.';
        if (gen !== this.generation) return;
        const result = await this.rpc({kind: 'generate', text, voice: this.state.voiceId});
        if (gen !== this.generation) return;
        if (!result.samples?.length || result.sampleRate !== SAMPLE_RATE) throw new Error('Invalid Kokoro waveform');
        pieces.push({ samples: result.samples, first, last });
        first = last + 1;
        this.emit({ statusNote: `Generating Kokoro audio… ${first} / ${words.length} words` });
      }
      if (gen !== this.generation) return;
      const sampleCount = pieces.reduce((n, piece) => n + piece.samples.length, 0);
      if (!sampleCount) throw new Error('No audio generated');
      const durationMs = sampleCount * 1000 / SAMPLE_RATE;
      const spans: KaraokeWordSpan[] = [];
      // Estimated within each actual PCM segment (Kokoro exposes no word timestamps).
      let sampleOffset = 0;
      const pcm = new Float32Array(sampleCount);
      for (const piece of pieces) {
        pcm.set(piece.samples, sampleOffset);
        const group = words.slice(piece.first, piece.last + 1);
        const weight = group.reduce((n, w) => n + w.endMs - w.startMs, 0);
        let cursor = sampleOffset * 1000 / SAMPLE_RATE;
        const scale = piece.samples.length * 1000 / SAMPLE_RATE / weight;
        for (const w of group) {
          const endMs = cursor + (w.endMs - w.startMs) * scale;
          spans.push({ ...w, startMs: cursor, endMs });
          cursor = endMs;
        }
        sampleOffset += piece.samples.length;
      }
      this.attachAudio(pcm, spans, durationMs);
      this.emit({ status: 'paused', statusNote: 'Kokoro audio ready. Word highlights are approximate.' });
      if (this.playbackRequested && this.state.sleepEndsAtMs !== null && Date.now() >= this.state.sleepEndsAtMs) {
        this.emit({ sleepTimerMinutes: null, sleepEndsAtMs: null, statusNote: 'Sleep timer ended.' });
      } else if (this.playbackRequested) await this.play();
    } catch (error) {
      if (gen === this.generation) this.emit({ status: 'paused', statusNote: `Kokoro audio failed: ${errorMessage(error)}` });
    }
  }
  private attachAudio(samples: Float32Array, words: KaraokeWordSpan[], durationMs: number): void {
    this.releaseAudio();
    // 16-bit mono PCM WAV. Native WebViews play the same actual model waveform.
    const bytes = new ArrayBuffer(44 + samples.length * 2);
    const v = new DataView(bytes);
    const tag = (offset: number, text: string) => { for (let i = 0; i < text.length; i++) v.setUint8(offset + i, text.charCodeAt(i)); };
    tag(0, 'RIFF'); v.setUint32(4, bytes.byteLength - 8, true); tag(8, 'WAVE'); tag(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, SAMPLE_RATE, true); v.setUint32(28, SAMPLE_RATE * 2, true);
    v.setUint16(32, 2, true); v.setUint16(34, 16, true); tag(36, 'data'); v.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
    this.audioUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
    const audio = new Audio(this.audioUrl); audio.preload = 'auto'; audio.playbackRate = this.state.rate;
    this.audio = audio;
    audio.onended = () => { if (this.audio !== audio) return; this.stopTimer(); this.sync(); this.emit({ status: 'paused' }); };
    audio.onerror = () => { if (this.audio !== audio) return; this.stopTimer(); this.emit({ status: 'paused', statusNote: 'Audio output failed. Retry Kokoro playback.' }); };
    this.emit({ words, elapsedMs: 0, durationMs, activeWord: null, currentWordIndex: -1 });
  }
  private sync(): void {
    if (!this.audio) return;
    const elapsedMs = Math.min(this.state.durationMs, this.audio.currentTime * 1000);
    const activeWord = activeWordAtTime(this.state.words, elapsedMs);
    this.emit({ elapsedMs, activeWord, currentWordIndex: activeWord?.index ?? -1 });
  }
  private async play(): Promise<void> {
    const audio = this.audio;
    if (!audio) return;
    if (audio.ended) audio.currentTime = 0;
    try {
      await audio.play();
      if (audio !== this.audio) { audio.pause(); return; }
      this.emit({ status: 'playing', statusNote: null });
      this.stopTimer();
      this.timer = setInterval(() => {
        if (this.state.sleepEndsAtMs !== null && Date.now() >= this.state.sleepEndsAtMs) {
          this.pause(); this.emit({ sleepTimerMinutes: null, sleepEndsAtMs: null, statusNote: 'Sleep timer ended.' });
        } else this.sync();
      }, 60);
    } catch (error) {
      if (audio === this.audio) this.emit({ status: 'paused', statusNote: `Tap Play to start audio. ${errorMessage(error)}` });
    }
  }
  togglePlayPause(): void {
    if (!this.request) return;
    if (this.state.status === 'loading') { this.pause(); return; }
    if (this.state.status === 'playing') { this.pause(); return; }
    if (this.audio) { this.playbackRequested = true; void this.play(); }
    else this.resumeRequest();
  }
  pause(): void {
    this.playbackRequested = false;
    if (this.state.status === 'loading') {
      // Let the current model download/inference finish; do not autoplay.
      this.emit({ status: 'paused', statusNote: 'Paused; Kokoro audio is still being prepared.' });
      return;
    }
    this.audio?.pause(); this.stopTimer(); this.sync(); this.emit({ status: 'paused' });
  }
  stop(): void {
    this.invalidate(); this.request = null; this.jumpCallback = null;
    this.emit({ activeNodeKey: null, title: '', sourceLabel: '', status: 'idle', words: [], activeWord: null, currentWordIndex: -1,
      elapsedMs: 0, durationMs: 0, sleepTimerMinutes: null, sleepEndsAtMs: null, statusNote: null,
      modelStatus: this.worker ? this.state.modelStatus : 'unloaded' });
  }
  seekBy(deltaSeconds: number): void {
    if (!this.audio) return;
    this.audio.currentTime = Math.max(0, Math.min(this.state.durationMs / 1000, this.audio.currentTime + deltaSeconds));
    this.sync();
  }
  setRate(rate: number): void {
    const safeRate = Math.max(0.75, Math.min(2, rate));
    if (this.audio) this.audio.playbackRate = safeRate;
    this.emit({ rate: safeRate });
  }
  setVoice(value: KokoroVoiceId): void {
    if (!Object.hasOwn(VOICE_FILES, value) || value === this.state.voiceId) return;
    store(VOICE_KEY, value);
    this.emit({ voiceId: value, elapsedMs: 0, durationMs: 0, words: [], currentWordIndex: -1, activeWord: null });
    if (this.request) { this.invalidate(); this.resumeRequest(); }
  }
  cycleRate(): void {
    this.setRate(ALLOWED_RATES[(ALLOWED_RATES.indexOf(this.state.rate as typeof ALLOWED_RATES[number]) + 1) % ALLOWED_RATES.length]);
  }
  cycleSleepTimer(): void {
    const idx = ALLOWED_SLEEP_MINUTES.indexOf(this.state.sleepTimerMinutes as typeof ALLOWED_SLEEP_MINUTES[number]);
    const next = ALLOWED_SLEEP_MINUTES[(idx + 1) % ALLOWED_SLEEP_MINUTES.length];
    this.emit({ sleepTimerMinutes: next, sleepEndsAtMs: next ? Date.now() + next * 60000 : null });
  }
  jumpToPassage(): void {
    if (this.jumpCallback) { this.jumpCallback(); return; }
    if (typeof document !== 'undefined' && this.state.activeNodeKey) {
      document.querySelector(`section[data-nodekey="${CSS.escape(this.state.activeNodeKey)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
  /** §L.45.2: true only for the reader whose handle started the reading in progress. */
  ownsPassage(handle: () => void): boolean { return this.request !== null && this.jumpCallback === handle; }
  /** §L.45.7: a departing owner gives up the reading without touching playback. */
  releasePassage(handle: () => void): void { if (this.jumpCallback === handle) this.jumpCallback = null; }
  getActiveEnglishText(): string { return this.currentEnglishText; }
}
let singleton: KokoroTtsController | null = null;
export function getKokoroTts(): KokoroTtsController { return singleton ??= new KokoroTtsController(); }
export function useKokoroTts(controller: KokoroTtsController = getKokoroTts()) {
  const [state, setState] = useState<TtsPlaybackState>(() => controller.snapshot());
  useEffect(() => controller.subscribe(() => setState(controller.snapshot())), [controller]);
  return { state, controller };
}

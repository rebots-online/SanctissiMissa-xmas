import { useEffect, useState } from 'react';
import { SharedAssetStore, SharedFolderLostError, WRONG_FOLDER_NAME, type SharedModelFile } from '../storage/sharedAssets.ts';
import { decideVoiceDownloadAction, detectNetworkMetering } from './meteredGate.ts';
import { MODEL_FILES, VOICE_FILES, KOKORO_MODEL, KOKORO_FULL_MODEL, TTS_MODELS, type KokoroVoiceId } from './kokoroAssets.ts';
import { usesNativeKokoro, prefersFullModel, loadNative, unloadNative, synthesizeNative } from './nativeKokoro.ts';
import { compatibleModels, requiredModelFiles, type RegisteredModelDescriptor } from '../model-store/registry.ts';
import type { SpeakSectionRequest, TtsPlaybackState, TtsModelLocationState, KaraokeWordSpan } from './types.ts';
import { activeWordAtTime, tokenizeEnglishLines } from './wordTiming.ts';
import { playAhead } from './playAhead.ts';
import { hasInitialMarks } from '../text/initialMark.ts';
import { debugEvent } from '../diagnostics/store.ts';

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

// §L.57 wording, closed and exact: every sentence says "the voice" and names no
// file, folder or product. {n} is whole megabytes rounded up, {a} rounded down.
export const NOTE_SEARCHING = 'Looking for the voice on this device…';           // N1
export const NOTE_DOWNLOADING = 'Getting the voice… {a} of {n} MB';              // N2
export const NOTE_CHECKING = 'Checking the voice…';                              // N3
export const NOTE_PREPARING = 'Getting the voice ready…';                        // N4
export const NOTE_LOADING = 'Loading the voice… {a} of {n} MB';                  // N5
export const NOTE_SAVING = 'Saving the voice for next time… {a} of {n} MB. Keep this page open until this finishes.'; // N6
export const NOTE_NOT_SAVED = 'The voice works now but couldn\'t be saved on this device. It will need to be downloaded again next time.'; // N7
export const NOTE_FOUND_SHARED = 'The voice is already on this device, shared between our apps. Nothing to download.'; // N8
const OFFER = 'Get the voice once ({n} MB).';                                    // P1, P2
const OFFER_PARTIAL = 'Part of the voice is already on this device. Get the remaining {n} MB.'; // P3
const OFFER_SHARED = ' It is kept in one place for all our apps on this device, so none of them downloads it again'; // P1, P3
const OFFER_OFFLINE = ', and it works without a connection.';                    // P1
const OFFER_PRIVATE = ' After that it works without a connection.';              // P2
export const NOTE_COPYING = 'Sharing the voice with our other apps…';            // N9
export const NOTE_DAMAGED = 'A saved copy of the voice was damaged, so it wasn\'t used.'; // N10
const SUFFIX_READY = ' · ready';                                                 // L.57.5
const SUFFIX_DOWNLOAD = ' · {n} MB to get';                                      // L.57.5
export const NOTE_OFFLINE = 'The voice isn\'t on this device yet and there is no connection. Connect once to get it.'; // N11
export const NOTE_UNWRITABLE = 'The voice couldn\'t be saved on this computer, so it will be downloaded again next time.'; // N12
export const NOTE_NOT_DOWNLOADED = 'The voice couldn\'t be downloaded. Check your connection and press Listen again.'; // N13
export const NOTE_NOT_INTACT = 'The download didn\'t arrive intact, so it wasn\'t used. Press Listen to try again.'; // N14
export const NOTE_NOT_STARTED = 'The voice couldn\'t start on this device. Press Listen to try again.'; // N15
export const NOTE_TAP_PLAY = 'Tap Play to start the reading.';                   // N16
export const NOTE_NO_SOUND = 'The sound couldn\'t play. Tap Play to try again.'; // N17
export const NOTE_PAUSED_PREPARING = 'Paused. The rest of the reading is still being prepared.'; // N18
export const NOTE_STOP_FIRST = 'Stop the current download before changing where the voice is kept.'; // N19
export const NOTE_SECURE_PAGE = 'Reading aloud needs a secure page. Open the site with https, or use the installed app.'; // N20
/** P5 (was S12): the picked folder is not the one our apps share. */
export const NOTE_WRONG_FOLDER = 'That isn\'t the folder our apps share. Press Continue again and tap Use this folder on the folder that opens. If another folder opens, go to Documents and pick the one named mba.robin.';
/** A fetched file whose size or SHA-256 is not the pinned one (N14). */
class NotIntactError extends Error {}
/** Where a needed file was found (§L.49.4 step 2), or that it was just fetched. */
export type ModelFileSource = 'shared' | 'older' | 'private' | 'download';

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => key in values ? String(values[key]) : whole);
}
/** §L.49.8 {n}: bytes ÷ 1,000,000, rounded up. */
export function megabytes(bytes: number): number { return Math.ceil(bytes / 1_000_000); }
/** §L.57.4 P1 (saved for all our apps) or P2 (saved privately); P3 when part of the voice is already on the device. */
export function downloadOfferText(missingBytes: number, anyFound: boolean, shared: boolean): string {
  const n = megabytes(missingBytes);
  if (anyFound) return fill(OFFER_PARTIAL, { n }) + (shared ? `${OFFER_SHARED}.` : '');
  return fill(OFFER, { n }) + (shared ? OFFER_SHARED + OFFER_OFFLINE : OFFER_PRIVATE);
}
/** §L.57.1 rule 5: the raw text goes to the diagnostics log, never to the listener. */
function logRaw(operation: string, error: unknown): void {
  debugEvent('tts', operation, error instanceof Error ? error.message : String(error), 'error');
}
/** §L.47.13 {a}: bytes ÷ 1,000,000, rounded down. */
function megabytesSoFar(bytes: number): number { return Math.floor(bytes / 1_000_000); }
/**
 * §L.47.2 the automatic choice, made once and only while the listener has
 * stored none: what is already on the device first, the full model before the
 * compact one; with neither here, the full model where it is the faster one.
 */
export function chooseModelId(stored: string | null, fullPresent: boolean, compactPresent: boolean, prefersFull: boolean): string {
  if (stored === KOKORO_FULL_MODEL.id || stored === KOKORO_MODEL.id) return stored;
  if (fullPresent) return KOKORO_FULL_MODEL.id;
  if (compactPresent) return KOKORO_MODEL.id;
  return prefersFull ? KOKORO_FULL_MODEL.id : KOKORO_MODEL.id;
}
/** The one large file of a model record: the network itself. */
function isModelFile(file: SharedModelFile): boolean { return file.path.startsWith('onnx/'); }
/** §L.57.5: the one closed suffix of an option under "Voice size". */
export function optionSuffix(sources: readonly (ModelFileSource | null)[], missingBytes: number): string {
  if (missingBytes > 0 || sources.includes(null)) return fill(SUFFIX_DOWNLOAD, { n: megabytes(missingBytes) });
  return SUFFIX_READY;
}
// The older `shared-assets/kokoro-82m` layout names files by an asset id, not by SHA-256.
function olderAssetId(file: SharedModelFile): string | null {
  return [...MODEL_FILES, ...Object.values(VOICE_FILES)].find(asset => asset.sha256 === file.sha256)?.assetId ?? null;
}

// §L.47.13 W1 to W4: what the listener is told while a reading is prepared and played.
const NOTE_W1 = 'Preparing the reading…';
const noteW2 = (p: number) => `Preparing the reading so it plays without pauses… ${p}%`;
const noteW3 = (p: number) => `Catching up so the reading plays without pauses… ${p}%`;
const noteW4 = (n: number, m: number) => `Reading… ${n} of ${m} words prepared`;
const NOTE_DONE = 'Word highlights are approximate.';
/** §L.61.1: how long a start may stay unanswered before the listener is told (S1). */
export const SOUND_START_LIMIT_MS = 10000;
export const NOTE_SOUND_START = 'Sound could not start. Press play to try again.'; // S1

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
interface WorkerReply { id: number; ok: boolean; error?: string; samples?: Int16Array; sampleRate?: number; ids?: number[]; style?: Float32Array }
/** One piece's player (§L.47.9). `currentTime` is in seconds. */
export interface KokoroPieceAudio {
  play(): Promise<void>;
  pause(): void;
  currentTime: number;
  playbackRate: number;
  onended: (() => void) | null;
  onerror: (() => void) | null;
  release(): void;
}
/** What the controller needs from outside itself; injected in tests (§L.47.15). `now` is in milliseconds. */
export interface KokoroPorts {
  ready(): Promise<boolean>;
  makePiece(text: string, voice: KokoroVoiceId): Promise<Int16Array>;
  createAudio(samples: Int16Array, rate: number): KokoroPieceAudio;
  now(): number;
  /** Runs `run` after `ms`; the returned function cancels it (§L.61.1). */
  after(ms: number, run: () => void): () => void;
}
interface MadePiece { text: string; first: number; last: number; samples: Int16Array; audio: KokoroPieceAudio; startMs: number; durationMs: number; generated: boolean }
interface Pending { resolve(value: WorkerReply): void; reject(error: Error): void }

export class KokoroTtsController {
  private readonly sharedAssets: SharedAssetStore;
  private state: TtsPlaybackState;
  private listeners = new Set<() => void>();
  private jumpCallback: (() => void) | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private cancelSoundStart: (() => void) | null = null;
  /** The piece whose start is being waited for (§L.61.1). */
  private soundStartFor: KokoroPieceAudio | null = null;
  /** Pieces whose start was given up after the wait and not asked for again. */
  private soundStartGivenUp = new Set<KokoroPieceAudio>();
  private worker: Worker | null = null;
  private pending = new Map<number, Pending>();
  private workerId = 0;
  private generation = 0;
  private prepare: Promise<boolean> | null = null;
  private loadedVoices = new Set<KokoroVoiceId>();
  /** Always the audio of the piece at `current`, or null when no piece exists. */
  private audio: KokoroPieceAudio | null = null;
  private readonly ports: KokoroPorts;
  private pieces: MadePiece[] = [];
  private plan: { text: string; first: number; last: number }[] = [];
  private current = 0;
  private currentEnded = false;
  private workMs = 0;
  private stalled = false;
  private failed = false;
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
  /** One entry per save running beside the reading: a file's SHA-256, or a native copy's key (§L.63.3). */
  private saving = new Set<string>();
  /** Counts the folder choices, so that a copy into an earlier folder says nothing about a later one (§L.63.3). */
  private folderChoice = 0;
  private afterSaving: string | null = null;
  private readonly native = usesNativeKokoro();
  private autoChosen = false;
  private missingBytes = 0;
  private notSaved: string | null = null;
  private unloading: Promise<void> = Promise.resolve();

  constructor(opts?: { sharedAssets?: SharedAssetStore; modelBaseUrl?: string; ports?: Partial<KokoroPorts> }) {
    this.sharedAssets = opts?.sharedAssets ?? new SharedAssetStore();
    this.ports = {
      ready: () => this.ensureReady(),
      makePiece: async (text, voice) => {
        const result = await this.rpc({ kind: 'generate', text, voice });
        if (this.native) {
          // §L.47.6: the worker did the text step only; the application makes the sound.
          if (!result.ids?.length || !result.style?.length) throw new Error('Invalid Kokoro waveform');
          return synthesizeNative(result.ids, result.style);
        }
        if (!result.samples?.length || result.sampleRate !== SAMPLE_RATE) throw new Error('Invalid Kokoro waveform');
        return result.samples;
      },
      createAudio: (samples, rate) => {
        // 16-bit mono PCM WAV, one per piece (§L.47.8). Native WebViews play the same model waveform.
        const buffer = new ArrayBuffer(44 + samples.length * 2);
        const v = new DataView(buffer);
        const tag = (offset: number, text: string) => { for (let i = 0; i < text.length; i++) v.setUint8(offset + i, text.charCodeAt(i)); };
        tag(0, 'RIFF'); v.setUint32(4, buffer.byteLength - 8, true); tag(8, 'WAVE'); tag(12, 'fmt ');
        v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, SAMPLE_RATE, true); v.setUint32(28, SAMPLE_RATE * 2, true);
        v.setUint16(32, 2, true); v.setUint16(34, 16, true); tag(36, 'data'); v.setUint32(40, samples.length * 2, true);
        new Int16Array(buffer, 44, samples.length).set(samples);
        const url = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
        const element = new Audio(url); element.preload = 'auto'; element.playbackRate = rate;
        let ended: (() => void) | null = null;
        let failed: (() => void) | null = null;
        return {
          play: () => element.play(),
          pause: () => element.pause(),
          get currentTime() { return element.currentTime; },
          set currentTime(value: number) { element.currentTime = value; },
          get playbackRate() { return element.playbackRate; },
          set playbackRate(value: number) { element.playbackRate = value; },
          get onended() { return ended; },
          set onended(handler: (() => void) | null) { ended = handler; element.onended = handler ? () => handler() : null; },
          get onerror() { return failed; },
          set onerror(handler: (() => void) | null) { failed = handler; element.onerror = handler ? () => handler() : null; },
          release: () => { element.onended = null; element.onerror = null; element.pause(); element.removeAttribute('src'); element.load(); URL.revokeObjectURL(url); },
        };
      },
      now: () => performance.now(),
      after: (ms, run) => { const id = setTimeout(run, ms); return () => clearTimeout(id); },
      ...opts?.ports,
    };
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
    const changed = id !== this.state.selectedModelId;
    store(MODEL_KEY, id);
    this.emit({ selectedModelId: id });
    // Selection alone never authorizes network acquisition.
    if (!changed) return;
    // §L.47.10: changing model cancels the making and discards all pieces; the engine of the other model goes.
    this.invalidate();
    this.closeWorker(new Error('Kokoro model changed'));
    if (this.native) this.unloading = unloadNative().catch(() => undefined);
    // §L.47.12: choosing a model leads to the ordinary offer for it. The look is local; the
    // download still waits for its own approval, which the other model's approval never gives.
    this.emit({ modelStatus: 'unloaded', modelAvailability: 'checking', statusNote: null });
    void (this.prepare ?? Promise.resolve(false)).finally(() => {
      if (this.state.selectedModelId !== id) return;
      if (this.request) this.resumeRequest(); else void this.ensureVoiceReady();
    });
  }
  /** §L.47.12: megabytes of the files still missing at the last preparation; 0 when none. */
  get downloadMegabytes(): number { return megabytes(this.missingBytes); }
  /** §L.57.2(1): the web version, where a folder is asked for only from "Voice options". */
  private get web(): boolean { return this.state.storageMode === 'web-origin-idb' || this.state.storageMode === 'browser-directory-shared'; }
  /** §L.47.2 "on the device": a verified copy in the store, or the older layout's record of the same file. */
  private async present(file: SharedModelFile): Promise<boolean> {
    if (await this.sharedAssets.modelPresence(file)) return true;
    const older = olderAssetId(file);
    if (!older) return false;
    const recorded = async (scope?: 'private') => (await this.sharedAssets.getMeta(BUCKET, older, scope))?.byteLength === file.byteLength;
    // As cacheBytes looks: the shared folder is not consulted while the location is private.
    if (this.location !== 'private-chosen' && this.location !== 'private-only' && await recorded()) return true;
    return recorded('private');
  }
  private get descriptor() { return this.models.find(model => model.id === this.state.selectedModelId) ?? KOKORO_MODEL; }
  /** §L.57.2(2) "Not now": the card closes; nothing is stored and nothing is fetched. The next Listen offers again. */
  declineModelDownload(): void {
    this.approvedModelId = null;
    this.emit({ modelStatus: 'idle', statusNote: null });
  }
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
  /**
   * §L.47.11 applications: the model file goes to the folder as it arrives.
   * The page holds one step at a time and never the file; `model-finish`
   * checks size and SHA-256 of what was written, and that is this file's check.
   */
  private async streamModelFile(file: SharedModelFile, signal: AbortSignal, onProgress: (n: number) => void, onChecking: () => void): Promise<ModelFileSource> {
    // Recheck immediately before the network, as downloadFile does.
    const existing = await this.sharedAssets.modelPresence(file);
    if (existing) return existing;
    const response = await fetch(`https://huggingface.co/${this.descriptor.source.repo}/resolve/${this.descriptor.source.revision}/${file.path}`, { signal });
    if (!response.ok) throw new Error(`${file.path}: HTTP ${response.status}`);
    if (!response.body) throw new Error('Streaming model download is not supported by this browser');
    const reader = response.body.getReader();
    async function* arriving(): AsyncGenerator<Uint8Array> {
      let received = 0;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) return;
          received += value.byteLength;
          if (received > file.byteLength) throw new NotIntactError('Model file exceeds verified length');
          yield value;
        }
      } finally { reader.releaseLock(); }
    }
    await this.sharedAssets.putModelStream(file, arriving(), saved => {
      onProgress(saved);
      if (saved >= file.byteLength) onChecking();
    });
    return this.location === 'shared' ? 'shared' : 'private';
  }
  private async downloadFile(file: SharedModelFile, signal: AbortSignal, onProgress: (n: number) => void, onChecking: () => void = () => undefined): Promise<{ bytes: Uint8Array; source: ModelFileSource }> {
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
        if (received + value.byteLength > bytes.byteLength) throw new NotIntactError('Model file exceeds verified length');
        bytes.set(value, received); received += value.byteLength; onProgress(received);
      }
    } finally { reader.releaseLock(); }
    onChecking();
    if (received !== bytes.length || !(await validBytes(bytes, file))) throw new NotIntactError(`SHA-256 verification failed for ${file.path}`);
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
    ).finally(() => this.endSave(file.sha256, this.descriptor));
  }
  /** The end of a save or copy beside the reading: the selector's suffix, and the status line once the last one is done. */
  private endSave(key: string, model: RegisteredModelDescriptor): void {
    this.saving.delete(key);
    if (this.saving.size) return;
        this.emit({ modelSuffixes: { ...this.state.modelSuffixes, [model.id]: this.suffixOf(model), [this.descriptor.id]: this.suffixOf(this.descriptor) },
      ...(this.state.statusNote === NOTE_COPYING ? { statusNote: this.afterSaving } : {}) });
  }
  /**
   * §L.63.3: a voice found only in the application's own store is copied to
   * the shared folder by the application itself, beside the reading. A failure
   * is not shown; the next preparation that loads the engine tries again.
   */
  private copyBeside(model: RegisteredModelDescriptor, file: SharedModelFile): void {
    const choice = this.folderChoice;
    const key = `copy-${choice}-${file.sha256}`;
    if (this.saving.has(key)) return;
    this.saving.add(key);
    const sameFolder = () => this.location === 'shared' && this.folderChoice === choice;
    void this.sharedAssets.copyModelToShared(file).then(
      () => { if (sameFolder()) this.sources.set(file.sha256, 'shared'); },
      error => { if (error instanceof SharedFolderLostError && sameFolder()) void this.folderLost(); },
    ).finally(() => this.endSave(key, model));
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
      if (this.prepare) { this.emit({ statusNote: NOTE_STOP_FIRST }); return; }
      // First thing, with nothing awaited before it: the browser shows its prompt only inside the click.
      if (this.location === 'ask-again') await this.sharedAssets.requestSavedPermission();
      else await this.sharedAssets.requestSharedFolder();
      await this.storageStatus();
      if (this.location !== 'shared') return;
      this.folderChoice++;
      store(PRIVATE_KEY, null);
      this.invalidate();
      this.closeWorker(new Error('Shared storage changed'));
      this.emit({ modelStatus: 'unloaded', modelAvailability: 'checking', statusNote: null });
      if (this.request) this.resumeRequest(); else void this.ensureVoiceReady();
    } catch (error) {
      // P5 for the wrong folder. A closed picker or any other failure says nothing new: the note on
      // screen stays (it may be the download offer with its size), and the failure is logged.
      logRaw('choose-shared-folder', error);
      if (errorMessage(error).includes(WRONG_FOLDER_NAME)) this.emit({ statusNote: NOTE_WRONG_FOLDER });
    }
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
    this.notSaved = null;
    try {
      if (!crypto.subtle) { this.emit({ modelAvailability: 'unavailable', modelStatus: 'error', statusNote: NOTE_SECURE_PAGE }); return false; }
      await this.storageStatus();
      // §L.57.2(1): on the web an undecided folder never stops Listen; the browser's own storage is used.
      if (this.location === 'ask' && this.web) { this.sharedAssets.setPrivateOnly(true); this.selectionRequired = false; }
      if (this.selectionRequired) {
        // §L.49.4 step 1: the card, and nothing else. No lookup, no network, no private download.
        this.emit({ modelAvailability: 'permission', modelStatus: 'awaiting-shared-folder', statusNote: null });
        return false;
      }
      if (forceCellularConsent) { store(CELLULAR_CONSENT_KEY, '1'); store(WAIT_WIFI_KEY, null); }
      const voice = this.state.voiceId as KokoroVoiceId;
      const remembered = stored(MODEL_KEY);
      if (!(remembered && this.models.some(candidate => candidate.id === remembered)) && !this.autoChosen) {
        // §L.47.2: once, with no network, and never stored: only the listener's own choice is remembered.
        this.autoChosen = true;
        const here = async (candidate: RegisteredModelDescriptor): Promise<boolean> => {
          for (const file of requiredModelFiles(candidate, voice)) if (!await this.present(file)) return false;
          return true;
        };
        const id = chooseModelId(null, await here(KOKORO_FULL_MODEL), await here(KOKORO_MODEL), prefersFullModel());
        if (abort.signal.aborted) return false;
        if (id !== this.state.selectedModelId) this.emit({ selectedModelId: id });
      }
      // The one model record: label, file list and sizes come from it and nowhere else.
      const model = this.descriptor;
      const needInit = !this.worker;
      const voiceFile = model.voices?.[voice];
      const files = [...(needInit ? model.files : []), ...(voiceFile && !this.loadedVoices.has(voice) ? [voiceFile] : [])];
      if (!files.length) { this.emit({ modelAvailability: 'installed', modelStatus: 'ready', modelProgress: 1, statusNote: null }); return true; }
      this.emit({ modelAvailability: 'checking', modelStatus: 'downloading', modelProgress: 0, statusNote: NOTE_SEARCHING });
      const total = files.reduce((n, file) => n + file.byteLength, 0);
      const megabytesInAll = megabytes(total);
      let checked = 0;
      let damaged = false;
      // Found on the device; for the application's model file that is without its bytes (§L.47.11).
      const have = new Set<string>();
      for (const file of files) {
        this.sources.delete(file.sha256);
        if (this.native && isModelFile(file)) {
          let where: ModelFileSource | null = await this.sharedAssets.modelPresence(file);
          if (!where) {
            // The older layout: it must be in models/sha256 before the application can open it.
            const older = await this.cacheBytes(file);
            if (older) { await this.sharedAssets.putModelBytes(file, older.bytes); where = older.source; }
          }
          if (abort.signal.aborted) return false;
          if (this.sharedAssets.modelDamaged(file)) damaged = true;
          if (where) { this.sources.set(file.sha256, where); have.add(file.sha256); checked += file.byteLength; this.emit({ modelProgress: checked / total }); }
          continue;
        }
        const found = await this.cacheBytes(file);
        if (abort.signal.aborted) return false;
        if (this.sharedAssets.modelDamaged(file)) damaged = true;
        if (found) {
          this.useAtOnce(file, found.bytes, found.source); have.add(file.sha256); checked += found.bytes.byteLength;
          this.emit({ modelProgress: checked / total,
            ...(this.native ? {} : { statusNote: fill(NOTE_LOADING, { a: megabytesSoFar(checked), n: megabytesInAll }) }) });
        }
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
      const missing = files.filter(file => !have.has(file.sha256));
      const alreadyCached = !missing.length;
      const missingTotal = missing.reduce((n, file) => n + file.byteLength, 0);
      this.missingBytes = missingTotal;
      this.emit({ modelAvailability: alreadyCached ? 'installed' : 'available' });
      if (!alreadyCached) {
        if (this.unwritablePath) { logRaw('shared-folder-unwritable', this.unwritablePath); this.emit({ modelStatus: 'error', statusNote: NOTE_UNWRITABLE }); return false; }
        if (detectNetworkMetering() === 'offline') { this.emit({ modelStatus: 'error', statusNote: NOTE_OFFLINE }); return false; }
        if (this.approvedModelId !== this.state.selectedModelId) {
          const offer = downloadOfferText(missingTotal, missing.length < files.length, this.location === 'shared');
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
      if (decision === 'offline-unavailable') { this.emit({ modelStatus: 'error', statusNote: NOTE_OFFLINE }); return false; }
      let arrived = 0;
      const arriving = (n: number) => this.emit({ modelProgress: (checked + n) / total,
        statusNote: fill(NOTE_DOWNLOADING, { a: megabytesSoFar(arrived + n), n: megabytes(missingTotal) }) });
      const checking = () => this.emit({ statusNote: NOTE_CHECKING });
      for (const file of missing) try {
        if (this.native && isModelFile(file)) {
          const where = await this.streamModelFile(file, abort.signal, arriving, checking);
          if (abort.signal.aborted) return false;
          this.sources.set(file.sha256, where);
        } else {
          const got = await this.downloadFile(file, abort.signal, arriving, checking);
          if (abort.signal.aborted) return false;
          if (!this.native && isModelFile(file) && got.source === 'download') {
            // §L.47.11 web version: saved first, from the one buffer, and handed to the engine afterwards.
            const toShared = this.location === 'shared';
            const saving = (saved: number) => this.emit({ statusNote: fill(NOTE_SAVING, { a: megabytesSoFar(saved), n: megabytes(file.byteLength) }) });
            try {
              await this.sharedAssets.putModelBytes(file, got.bytes, saving);
              this.sources.set(file.sha256, toShared ? 'shared' : 'private');
            } catch (error) {
              if (error instanceof SharedFolderLostError) throw error;
              logRaw('save-voice', error);
              this.notSaved = NOTE_NOT_SAVED;
            }
            if (abort.signal.aborted) return false;
            this.held.set(file.sha256, got.bytes);
          } else this.useAtOnce(file, got.bytes, got.source);
        }
        checked += file.byteLength; arrived += file.byteLength;
      } catch (error) {
        // N13 or N14: a file that did not arrive, or did not arrive intact. Neither names the file.
        if (error instanceof SharedFolderLostError || abort.signal.aborted) throw error;
        logRaw('get-voice', error);
        this.closeWorker(new Error('Kokoro initialization failed'));
        const intact = error instanceof NotIntactError || /SHA-256|integrity|verified length|mismatch/i.test(errorMessage(error));
        this.emit({ modelAvailability: 'unavailable', modelStatus: 'error', statusNote: intact ? NOTE_NOT_INTACT : NOTE_NOT_DOWNLOADED });
        return false;
      }
      this.missingBytes = 0;
      // Decided before the engine takes the buffers: what the status line says once ready (§L.49.4 steps 3 and 4).
      const copyingIn = this.location === 'shared' && files.some(file => { const from = this.sources.get(file.sha256); return from === 'older' || from === 'private'; });
      this.afterSaving = files.every(file => { const from = this.sources.get(file.sha256); return from === 'shared' || from === 'older'; }) ? NOTE_FOUND_SHARED : null;
      this.emit({ modelProgress: 1, statusNote: NOTE_PREPARING });
      if (needInit) {
        const assets: Record<string, ArrayBuffer> = {};
        const modelFile = model.files.find(isModelFile)!;
        // §L.47.6: in the application the worker does the text step and never receives the model.
        const inWorker = this.native ? model.files.filter(file => !isModelFile(file)) : model.files;
        for (const file of inWorker) assets[file.path] = exactBuffer(this.held.get(file.sha256)!);
        for (const file of inWorker) this.held.delete(file.sha256);
        await this.rpc({ kind: 'init', mode: this.native ? 'text' : 'full',
          dtype: this.native || model.id === KOKORO_FULL_MODEL.id ? 'fp32' : 'q8', assets }, Object.values(assets));
        if (this.native) {
          await this.unloading;
          await loadNative(modelFile);
          if (this.location === 'shared' && this.sources.get(modelFile.sha256) === 'private') this.copyBeside(model, modelFile);
        }
      }
      if (voiceFile && !this.loadedVoices.has(voice)) {
        const bytes = exactBuffer(this.held.get(voiceFile.sha256)!);
        this.held.delete(voiceFile.sha256);
        await this.rpc({ kind: 'voice', voice, bytes }, [bytes]);
        this.loadedVoices.add(voice);
      }
      if (abort.signal.aborted) return false;
      // A file saved in step with its download has no later save to refresh the selector's suffix.
      if (!this.saving.size) this.emit({ modelSuffixes: { ...this.state.modelSuffixes, [model.id]: this.suffixOf(model) } });
      this.emit({ modelAvailability: 'installed', modelStatus: 'ready',
        statusNote: this.notSaved ?? (copyingIn && this.saving.size ? NOTE_COPYING : this.afterSaving) });
      return true;
    } catch (error) {
      if (error instanceof SharedFolderLostError) { await this.folderLost(); return false; }
      if (!abort.signal.aborted) { this.closeWorker(new Error('Kokoro initialization failed')); logRaw('start-voice', error); this.emit({ modelAvailability: 'unavailable', modelStatus: 'error', statusNote: NOTE_NOT_STARTED }); }
      return false;
    } finally { this.held.clear(); if (this.abort === abort) this.abort = null; }
  }
  approveCellularDownload(): void { store(CELLULAR_CONSENT_KEY, '1'); store(WAIT_WIFI_KEY, null); this.approveModelDownload(); }
  deferUntilWifi(): void {
    store(WAIT_WIFI_KEY, '1');
    this.emit({ modelStatus: 'deferred-wait-wifi', statusNote: 'Waiting for Wi-Fi. No audio is playing.' });
  }

  private stopTimer(): void { if (this.timer !== null) { clearInterval(this.timer); this.timer = null; } }
  /** §L.61.1: the wait for a start to answer is over. */
  private endSoundStart(): void { const cancel = this.cancelSoundStart; this.cancelSoundStart = null; this.soundStartFor = null; cancel?.(); }
  private releaseAudio(): void {
    this.stopTimer(); this.endSoundStart();
    for (const piece of this.pieces) { piece.audio.onended = null; piece.audio.onerror = null; piece.audio.pause(); piece.audio.release(); }
    this.pieces = []; this.plan = []; this.audio = null; this.current = 0; this.currentEnded = false;
    this.workMs = 0; this.stalled = false; this.failed = false; this.soundStartGivenUp.clear();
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
      if (!await this.ports.ready() || gen !== this.generation) { if (gen === this.generation) this.emit({ status: 'paused' }); return; }
      const words = tokenizeEnglishLines(req.englishText, 1, hasInitialMarks(req.nodeKey));
      const lines = req.englishText.split('\n');
      const voice = this.state.voiceId as KokoroVoiceId;
      this.releaseAudio();
      this.emit({ words: [], elapsedMs: 0, durationMs: 0, activeWord: null, currentWordIndex: -1 });
      // Preserve original punctuation and character offsets. Bounded chunks prevent
      // phoneme tokenizer truncation; no rubric, reference line or verse/dialogue prefix is spoken.
      const plan: { text: string; first: number; last: number }[] = [];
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
        plan.push({ text, first, last });
        first = last + 1;
      }
      this.plan = plan;
      if (this.state.status === 'loading') this.emit({ statusNote: NOTE_W1 });
      // §L.47.8: pieces are made one after another in passage order, always to the end.
      for (const { text, first, last } of plan) {
        if (gen !== this.generation) return;
        // §L.47.7: a sentence that occurs twice in a reading is made once.
        const earlier = this.pieces.find(piece => piece.text === text);
        let samples: Int16Array;
        if (earlier) samples = earlier.samples;
        else {
          const t0 = this.ports.now();
          samples = await this.ports.makePiece(text, voice);
          if (gen !== this.generation) return;
          if (!samples.length) throw new Error('Invalid Kokoro waveform');
          this.workMs += this.ports.now() - t0;
        }
        this.attachAudio(samples, text, first, last, words, !earlier);
        const all = this.pieces.length === plan.length;
        if (this.state.status === 'playing') this.emit({ statusNote: all ? NOTE_DONE : noteW4(this.state.words.length, words.length) });
        else if (this.playbackRequested && this.state.status === 'loading') {
          if (this.state.sleepEndsAtMs !== null && Date.now() >= this.state.sleepEndsAtMs) {
            this.playbackRequested = false;
            this.emit({ status: 'paused', sleepTimerMinutes: null, sleepEndsAtMs: null, statusNote: 'Sleep timer ended.' });
          } else void this.play();
        } else if (all && this.state.statusNote !== NOTE_SOUND_START) this.emit({ statusNote: NOTE_DONE }); // S1 stays until play is pressed (§L.61.1)
      }
    } catch (error) {
      if (gen !== this.generation) return;
      // §L.47.10: the sound already made stays playable.
      this.failed = true;
      logRaw('make-sound', error);
      const note = NOTE_NOT_STARTED;
      if (!this.pieces.length || this.state.status !== 'playing') this.emit({ status: 'paused', statusNote: note });
      else this.emit({ statusNote: note });
    }
  }
  /** Adds one piece: its own audio, and its words timed within its real duration (§L.47.8). */
  private attachAudio(samples: Int16Array, text: string, first: number, last: number, words: KaraokeWordSpan[], generated: boolean): void {
    const startMs = this.state.durationMs;
    const durationMs = samples.length * 1000 / SAMPLE_RATE;
    const audio = this.ports.createAudio(samples, this.state.rate);
    const index = this.pieces.length;
    this.pieces.push({ text, first, last, samples, audio, startMs, durationMs, generated });
    if (!this.audio) { this.audio = audio; this.current = index; }
    const tapToPlay = (target: KokoroPieceAudio) => (error: unknown) => {
      if (this.audio !== target) return;
      this.stopTimer(); logRaw('play', error); this.emit({ status: 'paused', statusNote: NOTE_TAP_PLAY });
    };
    audio.onended = () => {
      if (this.audio !== audio) return;
      const next = this.pieces[index + 1];
      if (next) {
        // §L.47.9: when a piece ends the next one starts at once.
        this.endSoundStart();
        this.current = index + 1; this.audio = next.audio; next.audio.currentTime = 0;
        if (this.state.status === 'playing') void next.audio.play().catch(tapToPlay(next.audio));
        this.sync();
        return;
      }
      this.currentEnded = true; this.stopTimer();
      const activeWord = activeWordAtTime(this.state.words, this.state.durationMs);
      const atEnd = { elapsedMs: this.state.durationMs, activeWord, currentWordIndex: activeWord?.index ?? -1 };
      if (this.failed || this.pieces.length === this.plan.length) { this.emit({ status: 'paused', ...atEnd }); return; }
      // A seek to the end while paused also ends the piece: the listener's pause stands (§L.47.10).
      if (this.state.status === 'paused') { this.emit(atEnd); return; }
      // The sound ran out: wait, and resume by the same rule.
      this.stalled = true;
      this.emit({ status: 'loading', ...atEnd, statusNote: noteW3(0) });
    };
    audio.onerror = () => { if (this.audio !== audio) return; this.stopTimer(); this.emit({ status: 'paused', statusNote: NOTE_NO_SOUND }); };
    // Estimated within each actual PCM piece (Kokoro exposes no word timestamps).
    const group = words.slice(first, last + 1);
    const weight = group.reduce((n, w) => n + w.endMs - w.startMs, 0);
    const scale = durationMs / weight;
    let cursor = startMs;
    const spans = group.map(w => {
      const endMs = cursor + (w.endMs - w.startMs) * scale;
      const span = { ...w, startMs: cursor, endMs };
      cursor = endMs;
      return span;
    });
    this.emit({ words: [...this.state.words, ...spans], durationMs: startMs + durationMs });
  }
  private sync(): void {
    const piece = this.pieces[this.current];
    if (!piece || !this.audio) return;
    const elapsedMs = Math.min(this.state.durationMs, piece.startMs + Math.min(piece.durationMs, this.audio.currentTime * 1000));
    const activeWord = activeWordAtTime(this.state.words, elapsedMs);
    this.emit({ elapsedMs, activeWord, currentWordIndex: activeWord?.index ?? -1 });
  }
  private async play(): Promise<void> {
    if (!this.pieces.length) return;
    const made = this.pieces.length;
    const allMade = this.failed || made === this.plan.length;
    // §L.47.9: start or resume only when every piece is made or enough sound is in hand.
    const generated = this.pieces.filter(piece => piece.generated);
    const madeTexts = new Set(this.pieces.map(piece => piece.text));
    const rest = this.plan.slice(made);
    const restGen = [...new Set(rest.map(entry => entry.text))].filter(text => !madeTexts.has(text));
    const decision = playAhead({
      workSec: this.workMs / 1000,
      madeSec: generated.reduce((n, piece) => n + piece.durationMs, 0) / 1000,
      madeChars: generated.reduce((n, piece) => n + piece.text.length, 0),
      restChars: rest.reduce((n, entry) => n + entry.text.length, 0),
      restGenChars: restGen.reduce((n, text) => n + text.length, 0),
      longestGenChars: restGen.reduce((n, text) => Math.max(n, text.length), 0),
      aheadSec: (this.state.durationMs - this.state.elapsedMs) / 1000,
      allMade,
    });
    let index = this.current;
    if (this.currentEnded) index = this.current + 1 < made ? this.current + 1 : allMade ? 0 : -1;
    if (!decision.ready || index < 0) {
      this.emit({ status: 'loading', statusNote: this.stalled ? noteW3(decision.percent) : noteW2(decision.percent) });
      return;
    }
    const audio = this.pieces[index].audio;
    if (index !== this.current || this.currentEnded) audio.currentTime = 0;
    this.current = index; this.currentEnded = false; this.stalled = false; this.audio = audio;
    // §L.61.1: a start that never answers is said in words.
    // A piece made meanwhile asks for the same start again: the wait already running is kept, not begun anew.
    let cancel = this.cancelSoundStart;
    if (!cancel || this.soundStartFor !== audio) {
      this.endSoundStart();
      const begun: () => void = this.ports.after(SOUND_START_LIMIT_MS, () => {
        if (this.cancelSoundStart !== begun) return;
        this.cancelSoundStart = null; this.soundStartFor = null;
        if (audio !== this.audio || !this.playbackRequested) return;
        this.soundStartGivenUp.add(audio);
        audio.pause(); this.playbackRequested = false; this.stopTimer();
        this.emit({ status: 'paused', statusNote: NOTE_SOUND_START });
      });
      cancel = begun;
      this.cancelSoundStart = begun; this.soundStartFor = audio;
    }
    const settled = () => { if (this.cancelSoundStart === cancel) this.endSoundStart(); };
    this.soundStartGivenUp.delete(audio);
    try {
      await audio.play();
      settled();
      // Paused, stopped or moved on while the player was starting: this start is void (§L.47.10).
      if (audio !== this.audio || !this.playbackRequested) { audio.pause(); return; }
      this.emit({ status: 'playing', statusNote: this.failed ? this.state.statusNote
        : this.pieces.length === this.plan.length ? NOTE_DONE
        : noteW4(this.state.words.length, this.plan[this.plan.length - 1].last + 1) });
      this.stopTimer();
      this.timer = setInterval(() => {
        if (this.state.sleepEndsAtMs !== null && Date.now() >= this.state.sleepEndsAtMs) {
          this.pause(); this.emit({ sleepTimerMinutes: null, sleepEndsAtMs: null, statusNote: 'Sleep timer ended.' });
        } else this.sync();
      }, 60);
    } catch (error) {
      settled();
      // §L.61.1: the start was given up after the wait; its late refusal is void and S1 stays.
      if (this.soundStartGivenUp.has(audio)) return;
      if (audio === this.audio) logRaw('play', error); this.emit({ status: 'paused', statusNote: NOTE_TAP_PLAY });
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
    this.playbackRequested = false; this.endSoundStart();
    if (this.state.status === 'loading') {
      // Let the current model download/inference finish; do not autoplay.
      this.emit({ status: 'paused', statusNote: NOTE_PAUSED_PREPARING });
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
    if (!this.audio || !this.pieces.length) return;
    this.sync();
    // §L.47.10: within the sound made so far, across pieces.
    const target = Math.max(0, Math.min(this.state.durationMs, this.state.elapsedMs + deltaSeconds * 1000));
    let index = this.pieces.length - 1;
    while (index > 0 && this.pieces[index].startMs > target) index--;
    const piece = this.pieces[index];
    if (piece.audio !== this.audio) {
      this.endSoundStart();
      this.audio.pause(); this.audio = piece.audio; this.current = index;
      if (this.state.status === 'playing') void piece.audio.play().catch(error => {
        if (this.audio !== piece.audio) return;
        this.stopTimer(); logRaw('play', error); this.emit({ status: 'paused', statusNote: NOTE_TAP_PLAY });
      });
    }
    // At the very end of the sound made so far the last piece is over: resuming goes on to the next piece, not back over this one.
    this.currentEnded = index === this.pieces.length - 1 && target - piece.startMs >= piece.durationMs;
    piece.audio.currentTime = Math.min(piece.durationMs, target - piece.startMs) / 1000;
    this.sync();
    if (this.state.status === 'loading' && this.playbackRequested) void this.play();
  }
  setRate(rate: number): void {
    const safeRate = Math.max(0.75, Math.min(2, rate));
    for (const piece of this.pieces) piece.audio.playbackRate = safeRate;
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

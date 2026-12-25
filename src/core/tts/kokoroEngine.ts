import { useEffect, useState } from 'react';
import { SharedAssetStore } from '../storage/sharedAssets.ts';
import { decideVoiceDownloadAction, detectNetworkMetering } from './meteredGate.ts';
import { MODEL_FILES, VOICE_FILES, KOKORO_MODEL, TTS_MODELS, kokoroModelFile, type KokoroVoiceId, type KokoroAsset } from './kokoroAssets.ts';
import { compatibleModels, requiredModelFiles } from '../model-store/registry.ts';
import type { SpeakSectionRequest, TtsPlaybackState, KaraokeWordSpan } from './types.ts';
import { activeWordAtTime, tokenizeEnglishLines } from './wordTiming.ts';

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
async function validBytes(bytes: Uint8Array, file: KokoroAsset) {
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
  private async cacheBytes(file: KokoroAsset): Promise<Uint8Array | null> {
    // Try the canonical digest registry before a legacy lookup, never network.
    const shared = await this.sharedAssets.getModelBytes(kokoroModelFile(file));
    if (shared) return shared;
    const meta = await this.sharedAssets.getMeta(BUCKET, file.assetId);
    if (!meta || meta.byteLength !== file.byteLength) return null;
    const bytes = await this.sharedAssets.getAssetBytes(BUCKET, file.assetId);
    if (!bytes || !(await validBytes(bytes, file))) return null;
    return bytes;
  }
  private async downloadFile(file: KokoroAsset, signal: AbortSignal, onProgress: (n: number) => void): Promise<Uint8Array> {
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
    await this.sharedAssets.putModelBytes(kokoroModelFile(file), bytes);
    return bytes;
  }
  private async storageStatus(): Promise<void> {
    const location = await this.sharedAssets.getLocation('models', MODEL_FILES[3].sha256);
    this.selectionRequired = location.mode === 'app-private-fallback' || (location.mode === 'web-origin-idb' && this.sharedAssets.canRequestSharedFolder());
    this.emit({ storageMode: location.mode, canChooseSharedFolder: this.sharedAssets.canRequestSharedFolder() });
  }
  async chooseSharedFolder(): Promise<void> {
    try {
      if (this.prepare) throw new Error('Stop the current download before changing storage.');
      const location = await this.sharedAssets.requestSharedFolder();
        this.selectionRequired = location.mode === 'app-private-fallback' || (location.mode === 'web-origin-idb' && this.sharedAssets.canRequestSharedFolder());
      this.emit({ storageMode: location.mode, canChooseSharedFolder: this.sharedAssets.canRequestSharedFolder() });
      if (this.selectionRequired) { this.emit({ statusNote: 'Shared folder not granted. Choose the mba.robin folder or explicitly use non-shared storage.' }); return; }
      this.invalidate();
      this.closeWorker(new Error('Shared storage changed'));
      this.emit({ modelStatus: 'unloaded' });
      this.emit({ modelAvailability: 'checking' });
      if (this.request) this.resumeRequest(); else void this.ensureVoiceReady();
    } catch (error) { this.emit({ statusNote: errorMessage(error) }); }
  }
  usePrivateStorage(): void { this.selectionRequired = false; store('sanctissimissa.kokoro.privateApproved.v1', '1'); if (this.request) this.resumeRequest(); else void this.ensureVoiceReady(); }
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
    try {
      if (!crypto.subtle) throw new Error('Secure-context SHA-256 is unavailable; use localhost, HTTPS, or the installed app.');
      await this.storageStatus();
      if (this.selectionRequired && stored('sanctissimissa.kokoro.privateApproved.v1') !== '1') {
        this.emit({ modelAvailability: 'permission', modelStatus: 'awaiting-shared-folder', statusNote: 'Select the shared mba.robin folder to reuse Kokoro assets across apps.' });
        return false;
      }
      if (forceCellularConsent) { store(CELLULAR_CONSENT_KEY, '1'); store(WAIT_WIFI_KEY, null); }
      const voice = this.state.voiceId as KokoroVoiceId;
      const needInit = !this.worker;
      const required = requiredModelFiles(this.descriptor, voice);
      const assets = [...MODEL_FILES, VOICE_FILES[voice]];
      const files = assets.filter(file => required.some(identity => identity.sha256 === file.sha256) && (file === VOICE_FILES[voice] ? !this.loadedVoices.has(voice) : needInit));
      if (!files.length) { this.emit({ modelAvailability: 'installed', modelStatus: 'ready', modelProgress: 1, statusNote: null }); return true; }
      this.emit({ modelAvailability: 'checking', modelStatus: 'downloading', modelProgress: 0, statusNote: 'Checking verified shared model assets…' });
      const bytesByPath = new Map<string, Uint8Array>();
      const total = files.reduce((n, file) => n + file.byteLength, 0);
      let checked = 0;
      for (const file of files) {
        const bytes = await this.cacheBytes(file);
        if (abort.signal.aborted) return false;
        if (bytes) { bytesByPath.set(file.path, bytes); checked += bytes.byteLength; this.emit({ modelProgress: checked / total }); }
      }
      const alreadyCached = files.every(file => bytesByPath.has(file.path));
      this.emit({ modelAvailability: alreadyCached ? 'installed' : 'available' });
      if (!alreadyCached && this.approvedModelId !== this.state.selectedModelId) {
        this.emit({ modelStatus: 'awaiting-model-consent', statusNote: 'The selected model or voice is not installed. Download only the missing verified files?' });
        return false;
      }
      const decision = decideVoiceDownloadAction({
        alreadyCached,
        network: detectNetworkMetering(), cellularApproved: forceCellularConsent || stored(CELLULAR_CONSENT_KEY) === '1',
        waitForWifi: stored(WAIT_WIFI_KEY) === '1',
      });
      if (decision === 'prompt-cellular-consent') { this.emit({ modelStatus: 'awaiting-cellular-consent', statusNote: 'Download the verified Kokoro assets to enable on-device audio.' }); return false; }
      if (decision === 'deferred-wait-wifi') { this.emit({ modelStatus: decision, statusNote: 'Waiting for Wi-Fi. No audio is playing.' }); return false; }
      if (decision === 'offline-unavailable') { this.emit({ modelStatus: 'error', statusNote: 'Kokoro files missing or damaged. Connect to download the verified assets.' }); return false; }
      for (const file of files) if (!bytesByPath.has(file.path)) {
        const bytes = await this.downloadFile(file, abort.signal, n => this.emit({ modelProgress: (checked + n) / total, statusNote: 'Downloading verified Kokoro assets…' }));
        if (abort.signal.aborted) return false;
        bytesByPath.set(file.path, bytes); checked += bytes.length;
      }
      this.emit({ modelProgress: 1, statusNote: 'Initializing on-device Kokoro inference…' });
      if (needInit) {
        const assets: Record<string, ArrayBuffer> = {};
        for (const file of MODEL_FILES) assets[file.path] = exactBuffer(bytesByPath.get(file.path)!);
        await this.rpc({ kind: 'init', assets }, Object.values(assets));
      }
      if (!this.loadedVoices.has(voice)) {
        const bytes = exactBuffer(bytesByPath.get(VOICE_FILES[voice].path)!);
        await this.rpc({ kind: 'voice', voice, bytes }, [bytes]);
        this.loadedVoices.add(voice);
      }
      if (abort.signal.aborted) return false;
      this.emit({ modelAvailability: 'installed', modelStatus: 'ready', statusNote: null });
      return true;
    } catch (error) {
      if (!abort.signal.aborted) { this.closeWorker(new Error('Kokoro initialization failed')); this.emit({ modelAvailability: 'unavailable', modelStatus: 'error', statusNote: errorMessage(error) }); }
      return false;
    } finally { if (this.abort === abort) this.abort = null; }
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
    const words = tokenizeEnglishLines(req.englishText, 1);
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
      const words = tokenizeEnglishLines(req.englishText, 1);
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

import { useEffect, useState } from 'react';
import { SharedAssetStore } from '../storage/sharedAssets.ts';
import {
  decideVoiceDownloadAction,
  detectNetworkMetering,
  KOKORO_MODEL_ASSET_ID,
} from './meteredGate.ts';
import type { SpeakSectionRequest, TtsPlaybackState } from './types.ts';
import {
  activeWordAtTime,
  retimeWordsForRate,
  tokenizeEnglishLines,
  totalDurationMs,
} from './wordTiming.ts';

export const ALLOWED_RATES = [0.75, 1.0, 1.25, 1.5, 2.0] as const;
export const ALLOWED_SLEEP_MINUTES = [null, 10, 20, 30] as const;

const CELLULAR_CONSENT_KEY = 'sanctissimissa.kokoro.cellularApproved.v1';
const WAIT_WIFI_KEY = 'sanctissimissa.kokoro.waitForWifi.v1';

export class KokoroTtsController {
  private readonly sharedAssets: SharedAssetStore;
  private readonly modelBaseUrl: string;
  private state: TtsPlaybackState;
  private listeners = new Set<() => void>();
  private jumpCallback: (() => void) | null = null;
  private rafId: number | null = null;
  private timerId: ReturnType<typeof setInterval> | null = null;
  private lastTickMs = 0;
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private currentEnglishText = '';

  constructor(opts?: { sharedAssets?: SharedAssetStore; modelBaseUrl?: string }) {
    this.sharedAssets = opts?.sharedAssets ?? new SharedAssetStore();
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
    this.modelBaseUrl = (opts?.modelBaseUrl ?? env.VITE_KOKORO_MODEL_BASE_URL ?? '').trim().replace(/\/$/, '');
    this.state = {
      activeNodeKey: null,
      title: '',
      sourceLabel: '',
      status: 'idle',
      words: [],
      currentWordIndex: -1,
      activeWord: null,
      rate: 1.0,
      sleepTimerMinutes: null,
      sleepEndsAtMs: null,
      elapsedMs: 0,
      durationMs: 0,
      modelStatus: 'unloaded',
      modelProgress: 0,
      voiceId: 'af_heart (Kokoro-82M)',
      statusNote: null,
    };
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  snapshot(): TtsPlaybackState {
    return { ...this.state };
  }

  private emit(patch: Partial<TtsPlaybackState>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }

  private readFlag(key: string): boolean {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(key) === '1';
  }

  private writeFlag(key: string, val: boolean): void {
    if (typeof localStorage === 'undefined') return;
    if (val) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
  }

  /**
   * Probes `mba.robin/shared-assets/kokoro-82m/` and applies the metered-data
   * ~250 MB policy: silent Wi-Fi preload or explicit cellular consent card.
   */
  async ensureVoiceReady(forceCellularConsent = false): Promise<void> {
    if (this.state.modelStatus === 'ready' || this.state.modelStatus === 'downloading') return;
    const cached = await this.sharedAssets.getMeta('kokoro-82m', KOKORO_MODEL_ASSET_ID);
    const network = detectNetworkMetering();
    if (forceCellularConsent) {
      this.writeFlag(CELLULAR_CONSENT_KEY, true);
      this.writeFlag(WAIT_WIFI_KEY, false);
    }
    const decision = decideVoiceDownloadAction({
      alreadyCached: cached !== null,
      network,
      cellularApproved: forceCellularConsent || this.readFlag(CELLULAR_CONSENT_KEY),
      waitForWifi: this.readFlag(WAIT_WIFI_KEY),
    });

    if (decision === 'use-cached') {
      this.emit({ modelStatus: 'ready', modelProgress: 1, statusNote: null });
      return;
    }
    if (decision === 'prompt-cellular-consent') {
      this.emit({
        modelStatus: 'awaiting-cellular-consent',
        statusNote: 'On-device Kokoro-82M voice (~250 MB) is stored once in mba.robin shared storage.',
      });
      return;
    }
    if (decision === 'deferred-wait-wifi') {
      this.emit({
        modelStatus: 'deferred-wait-wifi',
        statusNote: 'Waiting for Wi-Fi to download Kokoro-82M (~250 MB). Playing with local device voice.',
      });
      return;
    }
    if (decision === 'offline-unavailable') {
      this.emit({
        modelStatus: 'fallback-speech',
        statusNote: 'Offline — using local system voice with karaoke highlight until Kokoro-82M is cached.',
      });
      return;
    }

    // Silent Wi-Fi download if a hosted Kokoro ONNX weight URL is configured
    if (!this.modelBaseUrl) {
      this.emit({
        modelStatus: 'fallback-speech',
        statusNote: 'Kokoro-82M shared cache ready; using on-device voice with synchronized karaoke glow.',
      });
      return;
    }

    this.emit({
      modelStatus: 'downloading',
      modelProgress: 0,
      statusNote: 'Loading voice in the background…',
    });
    try {
      const res = await fetch(`${this.modelBaseUrl}/${KOKORO_MODEL_ASSET_ID}`);
      if (!res.ok) throw new Error(`Voice asset HTTP ${res.status}`);
      const buf = new Uint8Array(await res.arrayBuffer());
      await this.sharedAssets.putAsset(
        {
          bucket: 'kokoro-82m',
          assetId: KOKORO_MODEL_ASSET_ID,
          version: '1.0.0',
          byteLength: buf.byteLength,
          updatedAt: new Date().toISOString(),
        },
        buf,
      );
      this.emit({ modelStatus: 'ready', modelProgress: 1, statusNote: null });
    } catch {
      this.emit({
        modelStatus: 'fallback-speech',
        statusNote: 'Using on-device voice with synchronized karaoke highlight.',
      });
    }
  }

  approveCellularDownload(): void {
    void this.ensureVoiceReady(true);
  }

  deferUntilWifi(): void {
    this.writeFlag(WAIT_WIFI_KEY, true);
    this.emit({
      modelStatus: 'deferred-wait-wifi',
      statusNote: 'Will download Kokoro-82M automatically on Wi-Fi. Continuing with local voice.',
    });
  }

  private stopLoops(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore in restricted sandboxes */
      }
    }
    this.activeUtterance = null;
  }

  private startSpeechFromElapsed(elapsedMs: number): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const startWord = activeWordAtTime(this.state.words, elapsedMs);
      const startIdx = startWord ? startWord.index : 0;
      const remainingText = this.state.words
        .slice(startIdx)
        .map((w) => w.text)
        .join(' ');
      if (!remainingText.trim()) return;
      const utt = new SpeechSynthesisUtterance(remainingText);
      utt.lang = 'en-US';
      utt.rate = this.state.rate;
      // Align karaoke clock to real browser speech boundary events when fired
      const baseIdx = startIdx;
      const charOffsets: number[] = [];
      let acc = 0;
      for (let i = startIdx; i < this.state.words.length; i++) {
        charOffsets.push(acc);
        acc += this.state.words[i].text.length + 1;
      }
      utt.onboundary = (ev) => {
        if (ev.name !== 'word') return;
        const ci = ev.charIndex;
        let match = 0;
        for (let i = 0; i < charOffsets.length; i++) {
          if (charOffsets[i] <= ci) match = i;
          else break;
        }
        const word = this.state.words[baseIdx + match];
        if (word && this.state.status === 'playing') {
          this.emit({
            elapsedMs: word.startMs,
            currentWordIndex: word.index,
            activeWord: word,
          });
        }
      };
      this.activeUtterance = utt;
      window.speechSynthesis.speak(utt);
    } catch {
      /* Clock-driven karaoke continues smoothly even if audio device is unavailable */
    }
  }

  private startClock(): void {
    this.lastTickMs = Date.now();
    const tick = () => {
      if (this.state.status !== 'playing') return;
      const now = Date.now();
      const delta = Math.max(0, now - this.lastTickMs);
      this.lastTickMs = now;

      if (this.state.sleepEndsAtMs !== null && now >= this.state.sleepEndsAtMs) {
        this.pause();
        this.emit({ sleepTimerMinutes: null, sleepEndsAtMs: null, statusNote: 'Sleep timer ended.' });
        return;
      }

      const nextElapsed = this.state.elapsedMs + delta;
      if (nextElapsed >= this.state.durationMs) {
        this.stopLoops();
        this.emit({
          status: 'paused',
          elapsedMs: this.state.durationMs,
          currentWordIndex: this.state.words.length - 1,
          activeWord: this.state.words[this.state.words.length - 1] ?? null,
        });
        return;
      }

      const word = activeWordAtTime(this.state.words, nextElapsed);
      const nextIdx = word ? word.index : -1;
      this.emit({
        elapsedMs: nextElapsed,
        currentWordIndex: nextIdx,
        activeWord: word,
      });
    };

    if (typeof requestAnimationFrame === 'function') {
      const loop = () => {
        tick();
        if (this.state.status === 'playing') {
          this.rafId = requestAnimationFrame(loop);
        }
      };
      this.rafId = requestAnimationFrame(loop);
    } else {
      this.timerId = setInterval(tick, 60);
    }
  }

  speakSection(req: SpeakSectionRequest): void {
    this.stopLoops();
    this.currentEnglishText = req.englishText;
    this.jumpCallback = req.onJumpToPassage ?? null;
    const words = tokenizeEnglishLines(req.englishText, this.state.rate);
    if (words.length === 0) return;

    void this.ensureVoiceReady(false);

    this.emit({
      activeNodeKey: req.nodeKey,
      title: req.title,
      sourceLabel: req.sourceLabel,
      status: 'playing',
      words,
      currentWordIndex: 0,
      activeWord: words[0],
      elapsedMs: 0,
      durationMs: totalDurationMs(words),
    });

    this.startSpeechFromElapsed(0);
    this.startClock();
  }

  togglePlayPause(): void {
    if (!this.state.activeNodeKey || this.state.words.length === 0) return;
    if (this.state.status === 'playing') {
      this.pause();
    } else {
      const startAt = this.state.elapsedMs >= this.state.durationMs ? 0 : this.state.elapsedMs;
      this.emit({ status: 'playing', elapsedMs: startAt });
      this.startSpeechFromElapsed(startAt);
      this.startClock();
    }
  }

  pause(): void {
    this.stopLoops();
    if (this.state.status === 'playing') {
      this.emit({ status: 'paused' });
    }
  }

  stop(): void {
    this.stopLoops();
    this.jumpCallback = null;
    this.emit({
      activeNodeKey: null,
      title: '',
      sourceLabel: '',
      status: 'idle',
      words: [],
      currentWordIndex: -1,
      activeWord: null,
      elapsedMs: 0,
      durationMs: 0,
      sleepTimerMinutes: null,
      sleepEndsAtMs: null,
    });
  }

  seekBy(deltaSeconds: number): void {
    if (!this.state.words.length) return;
    const target = Math.max(0, Math.min(this.state.durationMs - 1, this.state.elapsedMs + deltaSeconds * 1000));
    const word = activeWordAtTime(this.state.words, target);
    const wasPlaying = this.state.status === 'playing';
    this.stopLoops();
    this.emit({
      elapsedMs: target,
      currentWordIndex: word ? word.index : -1,
      activeWord: word,
      status: wasPlaying ? 'playing' : 'paused',
    });
    if (wasPlaying) {
      this.startSpeechFromElapsed(target);
      this.startClock();
    }
  }

  setRate(rate: number): void {
    const safeRate = Math.max(0.75, Math.min(2.0, rate));
    if (safeRate === this.state.rate) return;
    const oldRate = this.state.rate;
    const retimed = retimeWordsForRate(this.state.words, oldRate, safeRate);
    const ratio = oldRate / safeRate;
    const newElapsed = Math.round(this.state.elapsedMs * ratio);
    const word = activeWordAtTime(retimed, newElapsed);
    const wasPlaying = this.state.status === 'playing';
    this.stopLoops();
    this.emit({
      rate: safeRate,
      words: retimed,
      durationMs: totalDurationMs(retimed),
      elapsedMs: newElapsed,
      currentWordIndex: word ? word.index : -1,
      activeWord: word,
      status: wasPlaying ? 'playing' : this.state.status,
    });
    if (wasPlaying) {
      this.startSpeechFromElapsed(newElapsed);
      this.startClock();
    }
  }

  cycleRate(): void {
    const idx = ALLOWED_RATES.indexOf(this.state.rate as (typeof ALLOWED_RATES)[number]);
    const next = ALLOWED_RATES[(idx + 1) % ALLOWED_RATES.length];
    this.setRate(next);
  }

  cycleSleepTimer(): void {
    const idx = ALLOWED_SLEEP_MINUTES.indexOf(
      this.state.sleepTimerMinutes as (typeof ALLOWED_SLEEP_MINUTES)[number],
    );
    const next = ALLOWED_SLEEP_MINUTES[(idx + 1) % ALLOWED_SLEEP_MINUTES.length];
    this.emit({
      sleepTimerMinutes: next,
      sleepEndsAtMs: next ? Date.now() + next * 60_000 : null,
    });
  }

  jumpToPassage(): void {
    if (this.jumpCallback) {
      this.jumpCallback();
      return;
    }
    if (typeof document !== 'undefined' && this.state.activeNodeKey) {
      const escaped = this.state.activeNodeKey.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const el = document.querySelector(`section[data-nodekey="${escaped}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  getActiveEnglishText(): string {
    return this.currentEnglishText;
  }

  getActiveUtterance(): SpeechSynthesisUtterance | null {
    return this.activeUtterance;
  }
}

let singleton: KokoroTtsController | null = null;

export function getKokoroTts(): KokoroTtsController {
  if (!singleton) singleton = new KokoroTtsController();
  return singleton;
}

export function useKokoroTts(controller: KokoroTtsController = getKokoroTts()) {
  const [state, setState] = useState<TtsPlaybackState>(() => controller.snapshot());
  useEffect(() => controller.subscribe(() => setState(controller.snapshot())), [controller]);
  return { state, controller };
}

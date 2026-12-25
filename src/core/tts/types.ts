import type { RegisteredModelAvailability } from '../model-store/registry.ts';

export type TtsVoiceModelStatus =
  | 'unloaded'
  | 'idle'
  | 'awaiting-model-consent'
  | 'awaiting-cellular-consent'
  | 'deferred-wait-wifi'
  | 'downloading'
  | 'ready'
  | 'awaiting-shared-folder'
  | 'error';

export interface KaraokeWordSpan {
  index: number;
  line: number;
  /** Raw character offset within `lines[line]` (start inclusive, end exclusive). */
  start: number;
  end: number;
  text: string;
  startMs: number;
  endMs: number;
}

export interface KaraokeHighlightRange {
  line: number;
  start: number;
  end: number;
}

export interface SpeakSectionRequest {
  nodeKey: string;
  title: string;
  sourceLabel: string;
  englishText: string;
  onJumpToPassage?: () => void;
}

/** §L.49.4 location state. `private-chosen` is the listener's own choice; the rest is what the platform reports. */
export type TtsModelLocationState = 'shared' | 'ask' | 'ask-again' | 'lost' | 'private-chosen' | 'private-only';

export interface TtsPlaybackState {
  activeNodeKey: string | null;
  title: string;
  sourceLabel: string;
  status: 'idle' | 'loading' | 'playing' | 'paused';
  words: KaraokeWordSpan[];
  currentWordIndex: number;
  activeWord: KaraokeWordSpan | null;
  rate: number;
  sleepTimerMinutes: number | null;
  sleepEndsAtMs: number | null;
  elapsedMs: number;
  durationMs: number;
  modelStatus: TtsVoiceModelStatus;
  modelProgress: number;
  selectedModelId: string;
  modelAvailability: RegisteredModelAvailability;
  voiceId: string;
  statusNote: string | null;
  storageMode?: string;
  canChooseSharedFolder?: boolean;
  /** §L.49.4: where models are looked for and saved now. */
  locationState?: TtsModelLocationState;
  /** §L.49.4: closed suffix (S13, S14 or S15) per registered model id; absent until that model has been looked for. */
  modelSuffixes?: Readonly<Record<string, string>>;
}


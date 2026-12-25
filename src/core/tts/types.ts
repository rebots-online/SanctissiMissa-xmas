import type { RegisteredModelAvailability } from '../model-store/registry.ts';

export type TtsVoiceModelStatus =
  | 'unloaded'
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
}


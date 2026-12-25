import type { LibraryMediaBackend } from './media.ts';
import type { LibraryStore } from './store.ts';
import type { LibraryRecordingMeta } from './types.ts';

export interface ActiveRecordingSession {
  stop(): Promise<{ blob: Blob; mimeType: string; durationSec: number }>;
  cancel(): void;
}

export interface RecordingMediaAdapter {
  isSupported(): boolean;
  start(): Promise<ActiveRecordingSession>;
}

export class BrowserRecordingAdapter implements RecordingMediaAdapter {
  isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined'
    );
  }

  async start(): Promise<ActiveRecordingSession> {
    if (!this.isSupported()) {
      throw new Error('Voice memo recording is not supported in this browser.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
    const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.start();

    const release = () => {
      for (const track of stream.getTracks()) track.stop();
    };

    return {
      stop: () =>
        new Promise((resolve, reject) => {
          recorder.onstop = () => {
            release();
            const finalMime = recorder.mimeType || mimeType || 'audio/webm';
            const blob = new Blob(chunks, { type: finalMime });
            const durationSec = Math.max(0.5, (Date.now() - startedAt) / 1000);
            resolve({ blob, mimeType: finalMime, durationSec });
          };
          recorder.onerror = () => {
            release();
            reject(new Error('Voice memo recording failed'));
          };
          recorder.stop();
        }),
      cancel: () => {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } finally {
          release();
        }
      },
    };
  }
}

export class RecordingController {
  private readonly store: LibraryStore;
  private readonly media: LibraryMediaBackend;
  private readonly adapter: RecordingMediaAdapter;
  private activeSession: ActiveRecordingSession | null = null;

  constructor(opts: {
    store: LibraryStore;
    media: LibraryMediaBackend;
    adapter?: RecordingMediaAdapter;
  }) {
    this.store = opts.store;
    this.media = opts.media;
    this.adapter = opts.adapter ?? new BrowserRecordingAdapter();
  }

  isSupported(): boolean {
    return this.adapter.isSupported();
  }

  isRecording(): boolean {
    return this.activeSession !== null;
  }

  async startRecording(): Promise<void> {
    if (this.activeSession) throw new Error('A voice memo recording is already in progress');
    this.activeSession = await this.adapter.start();
  }

  cancelRecording(): void {
    if (!this.activeSession) return;
    const session = this.activeSession;
    this.activeSession = null;
    session.cancel();
  }

  async stopAndSave(meta: {
    editionId: string;
    sectionId: string;
    blockId?: string;
    title: string;
  }): Promise<LibraryRecordingMeta> {
    if (!this.activeSession) throw new Error('No active voice memo recording');
    const session = this.activeSession;
    this.activeSession = null;
    const { blob, mimeType, durationSec } = await session.stop();
    const id = `rec-${crypto.randomUUID()}`;
    await this.media.putRecordingBlob(id, blob);
    const record: LibraryRecordingMeta = {
      id,
      editionId: meta.editionId,
      sectionId: meta.sectionId,
      blockId: meta.blockId,
      title: meta.title.trim() || 'Voice memo',
      mimeType,
      durationSec: Math.round(durationSec * 10) / 10,
      byteLength: blob.size,
      createdAt: new Date().toISOString(),
    };
    await this.store.addRecording(record);
    return record;
  }

  async deleteRecording(id: string): Promise<void> {
    await this.media.deleteRecordingBlob(id);
    await this.store.removeRecording(id);
  }
}

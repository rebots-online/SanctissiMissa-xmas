import type { SidecarDb } from '../accompaniment/store.ts';
import type {
  InstalledEditionRecord,
  LibraryBookmark,
  LibraryPersistedState,
  LibraryRecordingMeta,
  ReadingProgressRecord,
} from './types.ts';

export const LIBRARY_STATE_SETTING_KEY = 'library.state.v1';

export interface LibrarySettingsBackend {
  getSetting(key: string): string | null;
  setSetting(key: string, value: string): void;
  persist(): Promise<void>;
}

function emptyState(): LibraryPersistedState {
  return {
    schemaVersion: 1,
    installed: {},
    progress: {},
    bookmarks: [],
    recordings: [],
  };
}

function parseState(raw: string | null): LibraryPersistedState {
  if (!raw) return emptyState();
  try {
    const parsed = JSON.parse(raw) as Partial<LibraryPersistedState>;
    if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== 1) {
      return emptyState();
    }
    return {
      schemaVersion: 1,
      installed: parsed.installed && typeof parsed.installed === 'object' ? { ...parsed.installed } : {},
      progress: parsed.progress && typeof parsed.progress === 'object' ? { ...parsed.progress } : {},
      bookmarks: Array.isArray(parsed.bookmarks) ? [...parsed.bookmarks] : [],
      recordings: Array.isArray(parsed.recordings) ? [...parsed.recordings] : [],
    };
  } catch {
    return emptyState();
  }
}

function cloneState(s: LibraryPersistedState): LibraryPersistedState {
  return JSON.parse(JSON.stringify(s)) as LibraryPersistedState;
}

export class LibraryStore {
  private readonly backend: LibrarySettingsBackend | null;
  private state: LibraryPersistedState;
  private listeners = new Set<() => void>();

  constructor(backend: SidecarDb | LibrarySettingsBackend | null) {
    this.backend = backend;
    this.state = parseState(backend?.getSetting(LIBRARY_STATE_SETTING_KEY) ?? null);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  snapshot(): LibraryPersistedState {
    return cloneState(this.state);
  }

  installedList(): InstalledEditionRecord[] {
    return Object.values(this.state.installed).sort((a, b) => a.title.localeCompare(b.title));
  }

  getInstalled(editionId: string): InstalledEditionRecord | null {
    return this.state.installed[editionId] ?? null;
  }

  getProgress(editionId: string): ReadingProgressRecord | null {
    return this.state.progress[editionId] ?? null;
  }

  bookmarksFor(editionId?: string): LibraryBookmark[] {
    if (!editionId) return [...this.state.bookmarks];
    return this.state.bookmarks.filter((b) => b.editionId === editionId);
  }

  recordingsFor(editionId?: string): LibraryRecordingMeta[] {
    if (!editionId) return [...this.state.recordings];
    return this.state.recordings.filter((r) => r.editionId === editionId);
  }

  private async mutate(mutator: (draft: LibraryPersistedState) => void): Promise<void> {
    const previous = cloneState(this.state);
    const next = cloneState(this.state);
    mutator(next);
    this.state = next;
    try {
      if (this.backend) {
        this.backend.setSetting(LIBRARY_STATE_SETTING_KEY, JSON.stringify(this.state));
        await this.backend.persist();
      }
      this.emit();
    } catch (err) {
      this.state = previous;
      if (this.backend) {
        this.backend.setSetting(LIBRARY_STATE_SETTING_KEY, JSON.stringify(previous));
      }
      throw err;
    }
  }

  async markInstalled(record: InstalledEditionRecord): Promise<void> {
    await this.mutate((draft) => {
      draft.installed[record.editionId] = record;
    });
  }

  /**
   * Removes downloaded edition registration while deliberately preserving all
   * reading progress, bookmarks, notes, and voice memos.
   */
  async removeInstalled(editionId: string): Promise<void> {
    await this.mutate((draft) => {
      delete draft.installed[editionId];
    });
  }

  async setProgress(record: ReadingProgressRecord): Promise<void> {
    await this.mutate((draft) => {
      draft.progress[record.editionId] = {
        ...record,
        percent: Math.max(0, Math.min(100, Math.round(record.percent))),
      };
    });
  }

  async addBookmark(bookmark: Omit<LibraryBookmark, 'id' | 'createdAt'>): Promise<LibraryBookmark> {
    const full: LibraryBookmark = {
      ...bookmark,
      id: `bm-${crypto.randomUUID()}`,
      createdAt: new Date().toISOString(),
    };
    await this.mutate((draft) => {
      draft.bookmarks.unshift(full);
    });
    return full;
  }

  async removeBookmark(id: string): Promise<void> {
    await this.mutate((draft) => {
      draft.bookmarks = draft.bookmarks.filter((b) => b.id !== id);
    });
  }

  async addRecording(meta: LibraryRecordingMeta): Promise<void> {
    await this.mutate((draft) => {
      draft.recordings.unshift(meta);
    });
  }

  async removeRecording(id: string): Promise<void> {
    await this.mutate((draft) => {
      draft.recordings = draft.recordings.filter((r) => r.id !== id);
    });
  }
}

import type { ChildProcess, SpawnOptions } from 'node:child_process';

export const ALLOWED_PD_HOSTS: Set<string>;
export function canonicalJson(value: unknown): string;
export function sha256Hex(bytes: Uint8Array | Buffer): string;
export function assertSafePublicDomainUrl(rawUrl: string): string;
export function stripPublicDomainBoilerplate(rawText: string): string;

export interface AdminCatalogueWork {
  id: string;
  catalogueId: string;
  title: string;
  author: string;
  category: string;
  sourceNotes: string;
  sourceUrls: string[];
  publication: string;
  editionId: string | null;
  status: string;
}

export interface TransformedPackage {
  editionId: string;
  content: {
    schemaVersion: 1;
    editionId: string;
    workId: string;
    catalogueId: string;
    title: string;
    author: string;
    version: string;
    language: 'en' | 'la-en';
    provenance: string;
    rightsSummary: string;
    sections: Array<{
      id: string;
      title: string;
      blocks: Array<{ id: string; text: string }>;
    }>;
  };
  canonicalBytes: Buffer;
  sha256: string;
  byteLength: number;
}

export function transformTextToEdition(
  work: AdminCatalogueWork,
  rawText: string,
  opts?: {
    editionId?: string;
    version?: string;
    language?: 'en' | 'la-en';
    provenance?: string;
    cleanedText?: string;
    rightsSummary?: string;
    maxBlocksPerSection?: number;
  },
): TransformedPackage;

export function loadAdminCatalogue(repoRoot: string): AdminCatalogueWork[];
export function writeIngestedPackage(
  repoRoot: string,
  pkg: TransformedPackage,
  embeddings?: { vectors: unknown[] } | null,
): { packagePath: string; embeddingsPath: string | null; sha256: string; byteLength: number };

export class OllamaClient {
  readonly host: string;
  readonly apiKey: string | null;
  constructor(opts?: { host?: string; apiKey?: string; fetchImpl?: typeof fetch });
  listModels(): Promise<Array<{ name: string; size: number; modifiedAt: string | null }>>;
  chat(opts: {
    model: string;
    messages: Array<{ role: string; content: string }>;
    temperature?: number;
  }): Promise<{ model: string; content: string; doneReason: string | null }>;
  embed(opts: {
    model: string;
    inputs: string | string[];
  }): Promise<{ model: string; embeddings: number[][] }>;
}

export function buildCuratorSystemPrompt(work: AdminCatalogueWork | null): string;

export type RecordRead = 'ok' | 'missing' | 'unreadable';

export interface IngestionSource {
  status: string | null;
  sourceCompleteness: string | null;
  rights: string | null;
  fileCount: number;
  totalBytes: number;
}

export interface IngestionPackage {
  updatedAt: string;
  processing: string | null;
  sourceStatus: string | null;
  sourceSha256s: string[];
  counts: Record<string, number>;
  sqlite: {
    sha256: string;
    bytes: number | null;
    quickCheck: string | null;
    foreignKeyCheck: string | null;
  };
  embedding: {
    actualRows: number | null;
    expectedRows: number | null;
    policy: string | null;
  };
  /** L.52.2: scan-cleaning ledger summary from the package record; null when the package was not cleaned. */
  cleaning: {
    filesCleaned: number | null;
    rules: { rule: string; label: string; lines: number; words: number }[];
    removedHeadings: { text: string; count: number }[];
  } | null;
}

export declare const CLEANING_RULE_LABELS: Record<string, string>;

export interface IngestionState {
  registerRead: RecordRead;
  receipt: { read: RecordRead; updatedAt: string | null; staleWorks: number };
  totals: {
    packages: number;
    withoutPackage: number;
    textBlocks: number;
    embeddingInputs: number;
    embeddings: number;
    fullyEmbedded: number;
  };
  byCatalogueId: Record<string, {
    source: IngestionSource | null;
    package: IngestionPackage | null;
    snapshotCount: number;
    invalidSnapshots: number;
    held: string | null;
  }>;
}

export function loadIngestionState(repoRoot: string): IngestionState;

// L.48 — acquired files as the source, holds, identity, warnings.
export const MAX_STAGE_BYTES: number;

export interface SourceHold { catalogueId: string; repositoryPath: string | null; reason: string }
export function loadSourceHolds(repoRoot: string): { read: RecordRead; holds: SourceHold[] };

export type AcquiredReason =
  | 'held' | 'unverified' | 'not-text' | 'missing-file' | 'hash-mismatch' | 'holds-unreadable';

export interface AcquiredFile {
  repositoryPath: string | null;
  bytes: number;
  sha256: string | null;
  sourceUrl: string | null;
  retrievedUrl: string | null;
  eligible: boolean;
  reason: AcquiredReason | null;
  holdReason?: string;
}

export interface AcquiredListing {
  registerRead: RecordRead;
  holdsRead: RecordRead;
  workHold: string | null;
  eligibleBytes: number;
  files: AcquiredFile[];
}
export function listAcquiredSources(repoRoot: string, catalogueId: string): AcquiredListing;

export interface AcquiredText {
  text: string;
  cleanedText: string;
  sha256: string;
  byteLength: number;
  words: number;
  files: Array<{ repositoryPath: string; sha256: string; bytes: number; words: number }>;
  parts: string[];
}
export function loadAcquiredText(repoRoot: string, catalogueId: string, repositoryPaths: string[]): AcquiredText;

export function sourceWords(cleanedText: string): number;
export function stagedWords(content: {
  sections: Array<{ title: string; blocks: Array<{ text: string }> }>;
}): number;

export interface SourceIdentity {
  firstLines: string[];
  words: number;
  language: 'English' | 'Latin' | 'Mixed or unknown';
  englishHits: number;
  latinHits: number;
  parts: Array<{ words: number; firstLine: string }>;
}
export function describeSourceText(parts: string[]): SourceIdentity;

export type ForeignKind =
  | 'copyright-notice' | 'licence-text' | 'scanner-notice' | 'front-matter'
  | 'link-list' | 'site-navigation' | 'starts-mid-sentence';
export function findForeignMaterial(
  parts: string[],
): Array<{ kind: ForeignKind; count: number; firstLine: number; file: number }>;

export function normalForm(text: string): string;
export function textWindows(normal: string): string[];
export function matchHeldText(repoRoot: string, text: string): { heldPath: string; reason: string } | null;
export function heldAddress(repoRoot: string, rawUrl: string): { heldPath: string | null; reason: string } | null;

// Books register (L.53)
export const TRACKER_DIR: string;
export const WORKBOOK_PATH: string;

export type TrackerScope = 'operator' | 'sources' | 'package';
export type TrackerWriter = 'studio' | 'workbook-import';

export const TRACKER_FIELDS: Record<TrackerScope, {
  sheet: string;
  fields: Record<string, { column: string; allowed?: string[] }>;
}>;

export interface TrackerEntry { value: string; at: string; by: TrackerWriter }
export type TrackerEntries = Record<string, TrackerEntry>;

export type RunStep = 'fetched' | 'built' | 'embedded' | 'staged';
export type RunReason =
  | 'Held' | 'No usable source' | 'Checksum differs' | 'Busy on another computer' | 'Model not available'
  | 'zstd not installed' | 'Word count differs' | 'Stopped by you' | 'Studio was closed' | 'Failed';
export interface TrackerRun {
  state: 'queued' | 'running' | 'stopped';
  step: RunStep | null;
  reason: RunReason | null;
  detail: string | null;
  host: string; since: string; beat: string;
}

export interface TrackerRecord {
  schemaVersion: 1;
  catalogueId: string;
  revision: number;
  operator: TrackerEntries;
  sources: Record<string, TrackerEntries>;
  package: TrackerEntries;
  pipeline: {
    claim: { phase: string; host: string; pid: number; since: string; beat: string } | null;
    lastRun: {
      phase: string; host: string; startedAt: string; finishedAt: string;
      outcome: 'built' | 'embedded' | 'budget-reached' | 'no-verified-source' | 'held' | 'failed';
      counts: Record<string, number> | null; sqliteSha256: string | null; error: string | null;
    } | null;
    progress: { done: number; total: number; at: string } | null;
  };
  studio: {
    working: {
      step: 'stage'; host: string; pid: number; since: string; beat: string;
      done: number | null; total: number | null;
    } | null;
    lastFetch: {
      at: string; outcome: 'fetched' | 'failed'; sourceUrl: string; resolvedUrl: string | null;
      sha256: string | null; bytes: number | null; error: string | null;
    } | null;
    lastStage: {
      at: string; outcome: 'staged' | 'failed'; editionId: string | null; sourceSha256: string | null;
      packageSha256: string | null; bytes: number | null; sections: number | null; blocks: number | null;
      embeddings: number | null; error: string | null;
    } | null;
    run: TrackerRun | null;
  };
}

/** Errors thrown by the tracker functions carry the HTTP status the Studio answers with. */
export interface TrackerError extends Error { status: number; current?: TrackerEntry | null }

export function readTrackerRecord(repoRoot: string, catalogueId: string): TrackerRecord;
export function withTrackerRecord<T>(
  repoRoot: string, catalogueId: string, mutate: (record: TrackerRecord) => T, tool: string,
): T;

export interface TrackerEdit {
  catalogueId: string;
  scope: TrackerScope;
  sourceNumber?: number | null;
  field: string;
  was: string;
  value: string;
}
export function editTrackerField(
  repoRoot: string, edit: TrackerEdit, by?: TrackerWriter, at?: string,
): { record: TrackerRecord };
export function nextAction(stored: Record<string, string>): string;

export interface Workbook {
  entries: Array<{ name: string; method: number; crc: number; size: number; data: Uint8Array }>;
  sheets: Record<string, {
    path: string; xml: string; cells: Record<string, { value: string | null; number: boolean; formula: string | null }>;
  }>;
}
export function readWorkbook(bytes: Uint8Array): Workbook;
export function exportWorkbook(repoRoot: string): { bytes: Uint8Array; notInWorkbook: string[] };

export interface WorkbookDifference {
  catalogueId: string;
  scope: TrackerScope;
  sourceNumber: number | null;
  field: string;
  tracker: string;
  workbook: string;
}
export function diffWorkbook(repoRoot: string, bytes?: Uint8Array): {
  differences: WorkbookDifference[];
  ignored: Array<{ cell: string; reason: 'comes from the catalogue' | 'not an allowed value' | 'unknown work' }>;
};
export function applyWorkbookDifferences(
  repoRoot: string, differences: WorkbookDifference[], at?: string,
): { applied: number; conflicts: Array<WorkbookDifference & { current: TrackerEntry | null }> };

export interface TrackerStep {
  step: 'row' | RunStep | 'yours';
  state: 'done' | 'to do' | 'running' | 'stopped' | 'not needed';
  done: number | null; total: number | null; reason: RunReason | null;
}
export interface TrackerWork {
  catalogueId: string;
  catalogue: {
    title: string; author: string; category: string; workId: string;
    sourceUrls: string[]; sourceNotes: string; evidence: string; editionId: string | null;
  };
  record: TrackerRecord;
  live: Record<'source' | 'fetched' | 'rightsOnRecord' | 'held' | 'reviewed' | 'database' | 'embeddings' | 'store', string>
    & { rightsEvidence: Array<Record<string, unknown>> };
  behind: { message: string; field: 'contentStatus'; value: string } | null;
  nextAction: string;
  steps: TrackerStep[];
  sourceRows: Array<{ number: number; description: string; url: string; role: string }>;
  working: { phase: string; host: string; since: string; done: number | null; total: number | null } | null;
  studio: Pick<TrackerRecord['studio'], 'lastFetch' | 'lastStage'>;
}
export interface Tracker {
  generatedAt: string;
  workbook: { present: boolean; sha256: string | null; bytes: number | null };
  holdsRead: RecordRead;
  registerRead: RecordRead;
  works: TrackerWork[];
  counters: { works: number; existingSelections: number; completeVerified: number; publicationApproved: number };
}
export function loadTracker(repoRoot: string, active?: Set<string>): Tracker;

export interface Embedder {
  ready(signal?: AbortSignal): Promise<{ endpoint: string; receipt: string }>;
  close(): Promise<void>;
}
/** Starts a program; stands in for node:child_process spawn in tests. */
export type StartProgram = (command: string, args: string[], options: SpawnOptions) => ChildProcess;
export interface RunOptions { start?: StartProgram; fetchImpl?: typeof fetch; embedder?: Embedder }
export function createEmbedder(repoRoot: string, options?: { start?: StartProgram; receiptPath?: string }): Embedder;
export function runWork(
  repoRoot: string, catalogueId: string, options?: RunOptions & { signal?: AbortSignal; closing?: () => boolean },
): Promise<{ state: 'done' } | { state: 'stopped'; step: RunStep; reason: RunReason; detail: string | null }>;
export function createRunQueue(repoRoot: string, options?: RunOptions): {
  active(): Set<string>;
  add(catalogueId: string): void;
  stop(catalogueId: string): Promise<void>;
  close(): Promise<void>;
};

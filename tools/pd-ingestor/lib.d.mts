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
}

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

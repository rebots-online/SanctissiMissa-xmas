export type PublicationStage = 'candidate' | 'rights-reviewed' | 'published';

export type AccessTier = 'free' | 'paid';

export interface ReadingAnchor {
  kind: 'book' | 'reference' | 'liturgy';
  editionId: string;
  sectionId: string;
  blockId?: string;
}

export interface CatalogueWork {
  id: string;
  catalogueId: string;
  title: string;
  author: string;
  category: string;
  sourceNotes: string;
  sourceUrls: string[];
  evidence: string;
  publication: PublicationStage;
  editionId: string | null;
  price: null;
  productId: string | null;
}

export interface CatalogueCollection {
  id: string;
  title: string;
  description: string;
  publication: PublicationStage;
}

export interface CatalogueBundle {
  id: string;
  title: string;
  workIds: string[];
  description: string;
  publication: PublicationStage;
}

export interface LibraryCatalogueSeed {
  schemaVersion: number;
  reviewedAt: string;
  works: CatalogueWork[];
  collections: CatalogueCollection[];
  bundles: CatalogueBundle[];
}

export interface EditionBlock {
  id: string;
  heading?: string;
  text: string;
  latin?: string;
  citation?: string;
}

export interface EditionSection {
  id: string;
  title: string;
  subtitle?: string;
  blocks: EditionBlock[];
}

export interface EditionContent {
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
  sections: EditionSection[];
}

export interface SignedEditionManifestPayload {
  schemaVersion: 1;
  editionId: string;
  workId: string;
  catalogueId: string;
  title: string;
  version: string;
  sha256: string;
  fullTextReviewedSha256?: string;
  byteLength: number;
  access: AccessTier;
  entitlementKey: string | null;
  keyId: string;
  signedAt: string;
}

export interface SignedEditionManifest {
  payload: SignedEditionManifestPayload;
  signature: string;
}

export interface PublishedEditionDescriptor {
  editionId: string;
  workId: string;
  catalogueId: string;
  title: string;
  author: string;
  version: string;
  access: AccessTier;
  entitlementKey: string | null;
  productId: string | null;
  rightsReviewed: boolean;
  rightsReviewedAt: string | null;
  provenance: string;
  bundledIncluded: boolean;
  sha256: string | null;
  fullTextReviewedSha256?: string;
  fullTextAvailable?: boolean;
  byteLength: number | null;
}

export interface InstalledEditionRecord {
  editionId: string;
  workId: string;
  catalogueId: string;
  title: string;
  author: string;
  version: string;
  sha256: string;
  fullTextReviewedSha256?: string;
  byteLength: number;
  access: AccessTier;
  installedAt: string;
  source: 'included' | 'bookstore';
}

export interface ReadingProgressRecord {
  editionId: string;
  sectionId: string;
  blockId?: string;
  percent: number;
  updatedAt: string;
}

export interface LibraryBookmark {
  id: string;
  editionId: string;
  sectionId: string;
  blockId?: string;
  label: string;
  excerpt: string;
  createdAt: string;
}

export interface LibraryRecordingMeta {
  id: string;
  editionId: string;
  sectionId: string;
  blockId?: string;
  title: string;
  mimeType: string;
  durationSec: number;
  byteLength: number;
  createdAt: string;
}

export interface LibraryPersistedState {
  schemaVersion: 1;
  installed: Record<string, InstalledEditionRecord>;
  progress: Record<string, ReadingProgressRecord>;
  bookmarks: LibraryBookmark[];
  recordings: LibraryRecordingMeta[];
}

export type DownloadPhase = 'idle' | 'verifying' | 'downloading' | 'installing' | 'installed' | 'error';

export interface DownloadProgress {
  editionId: string;
  phase: DownloadPhase;
  bytesReceived: number;
  bytesTotal: number;
  error?: string;
}

export type LibraryWorkAction =
  | { kind: 'free-included'; label: 'Free · included'; editionId: string; installed: boolean }
  | { kind: 'owned'; label: 'Owned'; editionId: string; installed: boolean }
  | { kind: 'buy'; label: string; editionId: string; productId: string; entitlementKey: string; priceString: string }
  | { kind: 'coming-soon'; label: ''; reason: string };

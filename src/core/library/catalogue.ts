import type {
  CatalogueWork,
  LibraryCatalogueSeed,
  PublishedEditionDescriptor,
  InstalledEditionRecord,
} from './types.ts';

export const FREE_PERMANENT_CATALOGUE_IDS = new Set(['C002']);

/** Hash equality is necessary, not a standalone editorial assertion. Only signed
 * manifest verification may set this field on an installed record. */
export function hasFullTextProof(record: { sha256: string | null; fullTextReviewedSha256?: string } | null | undefined): boolean {
  return Boolean(record?.sha256 && /^[a-f0-9]{64}$/.test(record.sha256) &&
    record.fullTextReviewedSha256 === record.sha256);
}

export function hasInstalledFullText(record: InstalledEditionRecord | null | undefined): boolean {
  return record?.source === 'bookstore' && hasFullTextProof(record);
}

export function completeEditionAvailable(edition: PublishedEditionDescriptor | null | undefined): boolean {
  return Boolean(edition && edition.rightsReviewed &&
    (isFreePermanentWork(edition.catalogueId) || (edition.fullTextAvailable === true && hasFullTextProof(edition))));
}

export function normalizeSearch(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function isFreePermanentWork(catalogueId: string): boolean {
  return FREE_PERMANENT_CATALOGUE_IDS.has(catalogueId);
}

export function validateCatalogueSeed(raw: unknown): LibraryCatalogueSeed {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Catalogue seed must be a JSON object');
  }
  const seed = raw as Partial<LibraryCatalogueSeed>;
  if (seed.schemaVersion !== 1) {
    throw new Error(`Unsupported catalogue seed schemaVersion: ${String(seed.schemaVersion)}`);
  }
  if (!Array.isArray(seed.works) || !Array.isArray(seed.collections) || !Array.isArray(seed.bundles)) {
    throw new Error('Catalogue seed requires works, collections, and bundles arrays');
  }
  const seenIds = new Set<string>();
  for (const w of seed.works) {
    if (!w.id || !w.catalogueId || !w.title || !w.author || !w.category) {
      throw new Error(`Incomplete catalogue work record: ${JSON.stringify(w)}`);
    }
    if (seenIds.has(w.id)) {
      throw new Error(`Duplicate catalogue work id: ${w.id}`);
    }
    seenIds.add(w.id);
    if (w.price !== null) {
      throw new Error(`Catalogue seed must never hardcode prices (${w.id})`);
    }
  }
  return seed as LibraryCatalogueSeed;
}

export interface CatalogueFilter {
  query?: string;
  category?: string;
  author?: string;
  onlyReady?: boolean;
}

export function filterCatalogue(
  works: readonly CatalogueWork[],
  filter: CatalogueFilter,
  readyWorkIds?: ReadonlySet<string>,
): CatalogueWork[] {
  const q = normalizeSearch(filter.query ?? '');
  const cat = filter.category?.trim() ?? '';
  const author = filter.author?.trim() ?? '';

  return works.filter((w) => {
    if (cat && cat !== 'all' && w.category !== cat) return false;
    if (author && author !== 'all' && w.author !== author) return false;
    if (filter.onlyReady && readyWorkIds && !readyWorkIds.has(w.id)) return false;
    if (!q) return true;
    const hay = normalizeSearch(`${w.catalogueId} ${w.title} ${w.author} ${w.category} ${w.sourceNotes}`);
    return hay.includes(q);
  });
}

export function catalogueCategories(works: readonly CatalogueWork[]): string[] {
  return [...new Set(works.map((w) => w.category))].sort((a, b) => a.localeCompare(b));
}

export function catalogueAuthors(works: readonly CatalogueWork[]): string[] {
  return [...new Set(works.map((w) => w.author))].sort((a, b) => a.localeCompare(b));
}

export function canPublishEdition(descriptor: PublishedEditionDescriptor): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!completeEditionAvailable(descriptor)) reasons.push('Complete work review not recorded for this package');
  if (!descriptor.rightsReviewed) reasons.push('Rights review is not recorded');
  if (!descriptor.provenance.trim()) reasons.push('Edition provenance is missing');
  if (isFreePermanentWork(descriptor.catalogueId)) {
    if (descriptor.access !== 'free') reasons.push('Haydock (C002) must remain permanently free');
    if (descriptor.entitlementKey !== null || descriptor.productId !== null) {
      reasons.push('Haydock (C002) must not bind a paid product or entitlement');
    }
  } else if (descriptor.access === 'paid') {
    if (!descriptor.entitlementKey || !descriptor.entitlementKey.startsWith('reference_')) {
      reasons.push('Paid edition requires a reference_* entitlement lookup key');
    }
  }
  return { ok: reasons.length === 0, reasons };
}

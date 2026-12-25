import { completeEditionAvailable, isFreePermanentWork, normalizeSearch } from './catalogue.ts';
import type { CatalogueCollection, CatalogueWork, LibraryWorkAction, PublishedEditionDescriptor } from './types.ts';

export interface LibraryRouteDestination {
  kind: 'library-home' | 'bookstore' | 'reader' | 'reference';
  editionId?: string;
  sectionId?: string;
  blockId?: string;
  articleId?: string;
}

export interface RuntimeOfferPrice {
  productId: string;
  priceString: string;
}

/**
 * Pure 4-state action resolver for every catalogue work:
 *  1. `free-included` — Free permanent editions (Haydock C002) with bundled/downloadable edition
 *  2. `owned`         — Active verified entitlement (`reference_<editionId>` or `study_library_all`)
 *  3. `buy`           — Published paid edition WITH a live runtime store price string (never hardcoded!)
 *  4. `coming-soon`   — Candidate work, unreviewed work, or commerce channel not configured
 */
export function libraryActionState(opts: {
  work: CatalogueWork;
  edition: PublishedEditionDescriptor | null;
  installedEditionIds: ReadonlySet<string>;
  activeEntitlements: ReadonlySet<string>;
  runtimeOffer: RuntimeOfferPrice | null;
}): LibraryWorkAction {
  const { work, edition, installedEditionIds, activeEntitlements, runtimeOffer } = opts;

  if (isFreePermanentWork(work.catalogueId) && edition && edition.rightsReviewed) {
    return {
      kind: 'free-included',
      label: 'Free · included',
      editionId: edition.editionId,
      installed: installedEditionIds.has(edition.editionId),
    };
  }

  if (!edition || !edition.rightsReviewed) {
    return {
      kind: 'coming-soon',
      label: '',
      reason: 'Source rights verification and edition preparation in progress',
    };
  }

  const owned =
    activeEntitlements.has('study_library_all') ||
    (edition.entitlementKey !== null && activeEntitlements.has(edition.entitlementKey));
  // Verified local full editions remain readable offline; availability is
  // required for delivery and checkout, not for a prior signed complete cache.
  const installed = installedEditionIds.has(edition.editionId);
  if (!completeEditionAvailable(edition) && !installed) {
    return { kind: 'coming-soon', label: '', reason: owned
      ? 'Owned — complete edition not yet available. Ownership retained; no new charge.'
      : 'Complete edition verification and preparation in progress.' };
  }
  if (edition.access === 'free') {
    return {
      kind: 'free-included',
      label: 'Free · included',
      editionId: edition.editionId,
      installed: installedEditionIds.has(edition.editionId),
    };
  }

  if (owned) {
    return {
      kind: 'owned',
      label: 'Owned',
      editionId: edition.editionId,
      installed: installedEditionIds.has(edition.editionId),
    };
  }

  if (completeEditionAvailable(edition) && edition.productId && edition.entitlementKey && runtimeOffer && runtimeOffer.priceString.trim()) {
    return {
      kind: 'buy',
      label: `Buy · ${runtimeOffer.priceString.trim()}`,
      editionId: edition.editionId,
      productId: edition.productId,
      entitlementKey: edition.entitlementKey,
      priceString: runtimeOffer.priceString.trim(),
    };
  }

  return {
    kind: 'coming-soon',
    label: '',
    reason: 'Prepared edition awaits live store activation on this channel',
  };
}

const SAFE_SEGMENT = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/;

function isSafeSegment(seg: string | undefined): seg is string {
  return Boolean(seg && SAFE_SEGMENT.test(seg) && !seg.includes('..'));
}

export function parseLibraryDestination(hash: string): LibraryRouteDestination | null {
  const clean = hash.replace(/^#/, '');
  if (clean === '/bookstore') return { kind: 'bookstore' };
  if (clean === '/library') return { kind: 'library-home' };
  if (clean.startsWith('/library/')) {
    const parts = clean.slice('/library/'.length).split('/').filter(Boolean);
    if (parts.length === 0 || !parts.every(isSafeSegment)) return null;
    const editionId = decodeURIComponent(parts[0]);
    const sectionId = parts[1] ? decodeURIComponent(parts[1]) : undefined;
    const blockId = parts[2] ? decodeURIComponent(parts[2]) : undefined;
    return { kind: 'reader', editionId, sectionId, blockId };
  }
  if (clean === '/reference') return { kind: 'reference' };
  if (clean.startsWith('/reference/')) {
    const parts = clean.slice('/reference/'.length).split('/').filter(Boolean);
    if (parts.length === 0 || !parts.every(isSafeSegment)) return null;
    const articleId = decodeURIComponent(parts[0]);
    const blockId = parts[1] ? decodeURIComponent(parts[1]) : undefined;
    return { kind: 'reference', articleId, blockId };
  }
  return null;
}

export function formatLibraryHash(editionId: string, sectionId?: string, blockId?: string): string {
  const parts = ['#/library', encodeURIComponent(editionId)];
  if (sectionId) parts.push(encodeURIComponent(sectionId));
  if (blockId) parts.push(encodeURIComponent(blockId));
  return parts.join('/');
}

export function formatReferenceHash(articleId: string, blockId?: string): string {
  const parts = ['#/reference', encodeURIComponent(articleId)];
  if (blockId) parts.push(encodeURIComponent(blockId));
  return parts.join('/');
}


/** K-BOOKSTORE / signed §K: preserve catalogue order and show every shelf. */
export function groupBookstoreWorks(works: readonly CatalogueWork[]): {
  category: string;
  works: CatalogueWork[];
}[] {
  const shelves = new Map<string, CatalogueWork[]>();
  for (const work of works) {
    const shelf = shelves.get(work.category);
    if (shelf) shelf.push(work);
    else shelves.set(work.category, [work]);
  }
  return Array.from(shelves, ([category, works]) => ({ category, works }));
}

export function bookstoreSummary(works: readonly CatalogueWork[], preparedWorkIds: ReadonlySet<string>) {
  const prepared = works.filter((work) => preparedWorkIds.has(work.id)).length;
  return { total: works.length, prepared, inPreparation: works.length - prepared, shelves: groupBookstoreWorks(works).length };
}

/** Prepared rights-reviewed material is not necessarily available on this channel. */
export function bookstoreAvailabilityLabel(action: LibraryWorkAction, prepared: boolean): string {
  return action.kind === 'coming-soon'
    ? (action.reason.startsWith('Owned —') ? 'Owned · awaiting complete edition' : prepared ? 'Awaiting availability' : 'In preparation')
    : action.label;
}

/** §L.21: the website's two multi-volume patristic collections are catalogue plans,
 * not downloadable editions. The existing individual treatises remain separate. */
export function filterBookstoreCollections(
  collections: readonly CatalogueCollection[],
  filter: { query: string; category: string; author: string; onlyReady: boolean },
): CatalogueCollection[] {
  if (filter.onlyReady || filter.author !== 'all' ||
    (filter.category !== 'all' && filter.category !== 'Fathers and early Church')) return [];
  const ids = new Set(['collection-ante-nicene-fathers-en', 'collection-nicene-post-nicene-fathers-en']);
  const query = normalizeSearch(filter.query);
  return collections.filter((collection) =>
    ids.has(collection.id) && (!query ||
      normalizeSearch(collection.title + ' ' + collection.description).includes(query)));
}

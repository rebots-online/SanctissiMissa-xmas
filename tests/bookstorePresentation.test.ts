import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { filterCatalogue, validateCatalogueSeed } from '../src/core/library/catalogue.ts';
import {
  bookstoreAvailabilityLabel,
  bookstoreSummary,
  filterBookstoreCollections,
  groupBookstoreWorks,
  libraryActionState,
} from '../src/core/library/viewState.ts';
import type { PublishedEditionDescriptor } from '../src/core/library/types.ts';

const catalogue = validateCatalogueSeed(JSON.parse(readFileSync(new URL('../content/library/catalogue.seed.json', import.meta.url), 'utf8')));
const editions = (JSON.parse(readFileSync(new URL('../content/library/editions.json', import.meta.url), 'utf8')) as { editions: PublishedEditionDescriptor[] }).editions;
const prepared = new Set(editions.filter((edition) => edition.rightsReviewed).map((edition) => edition.workId));
const work = (code: string) => {
  const result = catalogue.works.find((entry) => entry.catalogueId === code);
  assert.ok(result, `Expected catalogue work ${code}`);
  return result;
};
const action = (code: string, offer: { productId: string; priceString: string } | null = null,
  owned: ReadonlySet<string> = new Set<string>(), installed: ReadonlySet<string> = new Set<string>()) =>
  libraryActionState({
    work: work(code),
    edition: editions.find((entry) => entry.workId === work(code).id) ?? null,
    activeEntitlements: owned,
    installedEditionIds: installed,
    runtimeOffer: offer,
  });

test('signed J10 shelf grouping retains every actual catalogue work exactly once', () => {
  const shelves = groupBookstoreWorks(catalogue.works);
  const ids = shelves.flatMap((shelf) => shelf.works.map((entry) => entry.id));
  assert.equal(new Set(ids).size, catalogue.works.length);
  assert.deepEqual(new Set(ids), new Set(catalogue.works.map((entry) => entry.id)));
  for (const shelf of shelves) assert.ok(shelf.works.every((entry) => entry.category === shelf.category));
  const stats = bookstoreSummary(catalogue.works, prepared);
  assert.deepEqual(stats, { total: 68, prepared: 5, inPreparation: 63, shelves: 8 });
  assert.equal(bookstoreSummary(catalogue.works, new Set(['not-in-catalogue'])).prepared, 0);
});

test('real query, category, author and prepared filters drive shelves', () => {
  assert.deepEqual(filterCatalogue(catalogue.works, { query: 'C002' }, prepared).map((w) => w.catalogueId), ['C002']);
  const scripture = filterCatalogue(catalogue.works, { category: 'Scripture and commentary' }, prepared);
  assert.equal(groupBookstoreWorks(scripture).length, 1);
  const author = work('C004').author;
  assert.ok(filterCatalogue(catalogue.works, { author }, prepared).every((w) => w.author === author));
  assert.equal(filterCatalogue(catalogue.works, { onlyReady: true }, prepared).length, prepared.size);
  assert.deepEqual(groupBookstoreWorks(filterCatalogue(catalogue.works, { query: 'QZXCV-absent' }, prepared)), []);
});

test('Haydock CTA uses real permanently free edition, installed vs installable', () => {
  const free = action('C002');
  assert.equal(free.kind, 'free-included');
  assert.ok(free.kind === 'free-included');
  assert.equal(free.editionId, 'haydock-commentary-en');
  assert.equal(free.installed, false);
  const installed = action('C002', null, new Set(), new Set([free.editionId]));
  assert.ok(installed.kind === 'free-included' && installed.installed);
});

test('paid edition requires live offer, owned edition uses verified entitlement; candidate cannot be bought', () => {
  const ed = editions.find((entry) => entry.workId === work('C004').id);
  assert.ok(ed?.productId && ed.entitlementKey);
  const unavailable = action('C004');
  assert.equal(unavailable.kind, 'coming-soon');
  assert.equal(bookstoreAvailabilityLabel(unavailable, true), 'Awaiting availability');
  const offer = { productId: ed.productId, priceString: 'CA$3.21' };
  assert.equal(action('C004', offer).kind, 'coming-soon', 'a live price never sells the shipped excerpt');
  const live = libraryActionState({
    work: work('C004'),
    edition: { ...ed, fullTextAvailable: true, fullTextReviewedSha256: ed.sha256 ?? undefined },
    activeEntitlements: new Set(), installedEditionIds: new Set(), runtimeOffer: offer,
  });
  assert.equal(live.kind, 'buy');
  assert.equal(bookstoreAvailabilityLabel(live, true), 'Buy · CA$3.21');
  const ownedExcerpt = action('C004', null, new Set([ed.entitlementKey]));
  assert.ok(ownedExcerpt.kind === 'coming-soon' && /Ownership retained; no new charge/.test(ownedExcerpt.reason));
  const owned = libraryActionState({
    work: work('C004'),
    edition: { ...ed, fullTextAvailable: true, fullTextReviewedSha256: ed.sha256 ?? undefined },
    activeEntitlements: new Set([ed.entitlementKey]), installedEditionIds: new Set(), runtimeOffer: null,
  });
  assert.equal(owned.kind, 'owned');
  const candidate = action('C062', { productId: 'test-only', priceString: 'CA$1.00' });
  assert.equal(candidate.kind, 'coming-soon');
  assert.equal(bookstoreAvailabilityLabel(candidate, false), 'In preparation');
});

test('all eleven public website reading-list entries are represented without invented editions', () => {
  // The public list enumerates nine work-level references and two collections.
  const websiteWorkCodes = ['C001', 'C049', 'C062', 'C063', 'C064', 'C065', 'C066', 'C067', 'C068'];
  for (const code of websiteWorkCodes) assert.ok(work(code));
  const filters = { query: '', category: 'all', author: 'all', onlyReady: false };
  const collections = filterBookstoreCollections(catalogue.collections, filters);
  assert.deepEqual(collections.map((entry) => entry.id), ['collection-ante-nicene-fathers-en', 'collection-nicene-post-nicene-fathers-en']);
  assert.ok(collections.every((entry) => entry.publication === 'candidate'));
  assert.equal(websiteWorkCodes.length + collections.length, 11);
  assert.equal(filterBookstoreCollections(catalogue.collections, { ...filters, query: 'Ante-Nicene Fathers' }).length, 1);
  assert.equal(filterBookstoreCollections(catalogue.collections, { ...filters, category: 'Fathers and early Church' }).length, 2);
  assert.deepEqual(filterBookstoreCollections(catalogue.collections, { ...filters, category: 'Scripture and commentary' }), []);
  assert.deepEqual(filterBookstoreCollections(catalogue.collections, { ...filters, author: 'Augustine' }), []);
  assert.deepEqual(filterBookstoreCollections(catalogue.collections, { ...filters, onlyReady: true }), []);
});

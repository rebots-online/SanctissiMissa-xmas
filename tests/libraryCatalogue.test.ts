import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  canPublishEdition,
  catalogueAuthors,
  catalogueCategories,
  filterCatalogue,
  validateCatalogueSeed,
} from '../src/core/library/catalogue.ts';
import { libraryActionState, parseLibraryDestination } from '../src/core/library/viewState.ts';
import { compareVersionTriples } from '../src/core/library/versions.ts';
import type { PublishedEditionDescriptor } from '../src/core/library/types.ts';

const seed = validateCatalogueSeed(
  JSON.parse(readFileSync('content/library/catalogue.seed.json', 'utf8')),
);
const editionsFile = JSON.parse(readFileSync('content/library/editions.json', 'utf8')) as {
  editions: PublishedEditionDescriptor[];
};

test('catalogue seed contains 68 works, 10 collections, 7 bundles with zero hardcoded prices', () => {
  assert.equal(seed.works.length, 68);
  assert.equal(seed.collections.length, 10);
  assert.equal(seed.bundles.length, 7);
  assert.ok(catalogueCategories(seed.works).length >= 4);
  assert.ok(catalogueAuthors(seed.works).length >= 20);
});

test('filterCatalogue performs accent-insensitive search across title and author', () => {
  const hits = filterCatalogue(seed.works, { query: 'kempis' });
  assert.ok(hits.some((w) => w.catalogueId === 'C031'));
  const haydock = filterCatalogue(seed.works, { query: 'Haydock' });
  assert.equal(haydock.length, 1);
  assert.equal(haydock[0].catalogueId, 'C002');
});

test('Haydock C002 is always free-included and cannot be published as paid', () => {
  const haydockWork = seed.works.find((w) => w.catalogueId === 'C002')!;
  const haydockEd = editionsFile.editions.find((e) => e.catalogueId === 'C002')!;
  assert.equal(canPublishEdition(haydockEd).ok, true);
  assert.equal(
    canPublishEdition({ ...haydockEd, access: 'paid', entitlementKey: 'reference_haydock' }).ok,
    false,
  );
  const action = libraryActionState({
    work: haydockWork,
    edition: haydockEd,
    installedEditionIds: new Set(),
    activeEntitlements: new Set(),
    runtimeOffer: null,
  });
  assert.equal(action.kind, 'free-included');
  assert.equal(action.label, 'Free · included');
});

test('paid work transitions honestly between Coming soon, Buy (runtime price), and Owned', () => {
  const confessionsWork = seed.works.find((w) => w.catalogueId === 'C004')!;
  const confessionsEd = editionsFile.editions.find((e) => e.catalogueId === 'C004')!;

  // Without runtime price -> Coming soon (never fabricates a price)
  const noPrice = libraryActionState({
    work: confessionsWork,
    edition: confessionsEd,
    installedEditionIds: new Set(),
    activeEntitlements: new Set(),
    runtimeOffer: null,
  });
  assert.equal(noPrice.kind, 'coming-soon');

  // The shipped excerpt has no complete-text review, so a live price alone never sells it.
  const excerptWithPrice = libraryActionState({
    work: confessionsWork,
    edition: confessionsEd,
    installedEditionIds: new Set(),
    activeEntitlements: new Set(),
    runtimeOffer: { productId: 'prod_confessions', priceString: '$2.99' },
  });
  assert.equal(excerptWithPrice.kind, 'coming-soon');

  // Complete reviewed edition with live Play runtime price -> Buy · $X.XX
  const completeEd: PublishedEditionDescriptor = {
    ...confessionsEd, fullTextAvailable: true, fullTextReviewedSha256: confessionsEd.sha256 ?? undefined,
  };
  const withPrice = libraryActionState({
    work: confessionsWork,
    edition: completeEd,
    installedEditionIds: new Set(),
    activeEntitlements: new Set(),
    runtimeOffer: { productId: 'prod_confessions', priceString: '$2.99' },
  });
  assert.equal(withPrice.kind, 'buy');
  assert.equal(withPrice.label, 'Buy · $2.99');

  // With verified entitlement -> Owned
  const owned = libraryActionState({
    work: confessionsWork,
    edition: completeEd,
    installedEditionIds: new Set(),
    activeEntitlements: new Set(['reference_confessions-en']),
    runtimeOffer: { productId: 'prod_confessions', priceString: '$2.99' },
  });
  assert.equal(owned.kind, 'owned');
});

test('version triple comparison and safe library/reference hash parsing', () => {
  assert.ok(compareVersionTriples('1.0.0', '1.0.1') < 0);
  assert.ok(compareVersionTriples('2.0.0', '1.9.9') > 0);
  assert.deepEqual(parseLibraryDestination('#/library/haydock-commentary-en/john-1/john-1-1'), {
    kind: 'reader',
    editionId: 'haydock-commentary-en',
    sectionId: 'john-1',
    blockId: 'john-1-1',
  });
  assert.deepEqual(parseLibraryDestination('#/reference/ite-missa-est'), {
    kind: 'reference',
    articleId: 'ite-missa-est',
    blockId: undefined,
  });
  assert.equal(parseLibraryDestination('#/library/../../etc/passwd'), null);
});

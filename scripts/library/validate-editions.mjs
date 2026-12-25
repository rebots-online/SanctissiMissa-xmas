#!/usr/bin/env node
/**
 * Validates content/library/{catalogue.seed,editions,included,bundles,offers}.json
 * for structural integrity, zero hardcoded prices, and the permanent free-Haydock policy.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const readJson = (rel) => JSON.parse(readFileSync(resolve(ROOT, rel), 'utf8'));

function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const entries = Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

const seed = readJson('content/library/catalogue.seed.json');
const editions = readJson('content/library/editions.json');
const included = readJson('content/library/included.json');
const offers = readJson('content/library/offers.json');

if (seed.works.length !== 61) throw new Error(`Expected 61 works in catalogue.seed.json, got ${seed.works.length}`);
for (const w of seed.works) {
  if (w.price !== null) throw new Error(`Hardcoded price forbidden in catalogue.seed.json (${w.id})`);
}
for (const ed of editions.editions) {
  if (ed.catalogueId === 'C002' && (ed.access !== 'free' || ed.productId !== null || ed.entitlementKey !== null)) {
    throw new Error('Haydock (C002) must remain permanently free');
  }
}
for (const entry of included.editions) {
  const bytes = Buffer.from(canonicalJson(entry.content), 'utf8');
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (entry.sha256 !== hash) {
    throw new Error(`Included edition ${entry.editionId} hash mismatch (${entry.sha256} !== ${hash})`);
  }
}
for (const offer of offers.offers) {
  if ('price' in offer || 'priceString' in offer) {
    throw new Error(`Hardcoded price forbidden in offers.json (${offer.offerId})`);
  }
}

console.log(
  `✓ Library content validated: ${seed.works.length} catalogue works, ${editions.editions.length} launch editions, ${included.editions.length} offline free edition(s), ${offers.offers.length} offer bindings.`,
);

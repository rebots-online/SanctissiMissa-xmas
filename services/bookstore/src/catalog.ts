import { readFileSync } from 'node:fs';
import { parseVersionTriple } from './versions.ts';
import type { BookstoreCatalog, PublishedEditionRecord } from './types.ts';

const SHA256_RE = /^[a-f0-9]{64}$/;
const EDITION_ID_RE = /^[a-z0-9][a-z0-9-]{2,80}$/;

export function validateCatalog(raw: unknown): BookstoreCatalog {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Catalog must be a JSON object');
  }
  const obj = raw as Partial<BookstoreCatalog>;
  if (obj.schemaVersion !== 1) {
    throw new Error(`Unsupported catalog schemaVersion: ${String(obj.schemaVersion)}`);
  }
  if (!Array.isArray(obj.editions) || !Array.isArray(obj.bundles) || !Array.isArray(obj.offers)) {
    throw new Error('Catalog must contain editions, bundles, and offers arrays');
  }

  const seenEditions = new Set<string>();
  for (const ed of obj.editions) {
    if (!EDITION_ID_RE.test(ed.editionId)) {
      throw new Error(`Invalid editionId: ${ed.editionId}`);
    }
    if (seenEditions.has(ed.editionId)) {
      throw new Error(`Duplicate editionId: ${ed.editionId}`);
    }
    seenEditions.add(ed.editionId);
    parseVersionTriple(ed.version);
    if (!SHA256_RE.test(ed.sha256)) {
      throw new Error(`Invalid sha256 for edition ${ed.editionId}`);
    }
    if (!Number.isSafeInteger(ed.byteLength) || ed.byteLength <= 0) {
      throw new Error(`Invalid byteLength for edition ${ed.editionId}`);
    }
    if (ed.catalogueId === 'C002') {
      if (ed.access !== 'free' || ed.entitlementKey !== null || ed.productId !== null) {
        throw new Error('Haydock (C002) must remain permanently free with no entitlementKey or productId');
      }
    }
    if (ed.access === 'paid' && (!ed.entitlementKey || !ed.entitlementKey.startsWith('reference_'))) {
      throw new Error(`Paid edition ${ed.editionId} must declare a reference_* entitlementKey`);
    }
    if (ed.access === 'free' && ed.entitlementKey !== null) {
      throw new Error(`Free edition ${ed.editionId} must not declare an entitlementKey`);
    }
  }

  return obj as BookstoreCatalog;
}

export function loadCatalog(path: string): BookstoreCatalog {
  const text = readFileSync(path, 'utf8');
  return validateCatalog(JSON.parse(text));
}

export function findEdition(catalog: BookstoreCatalog, editionId: string): PublishedEditionRecord | null {
  return catalog.editions.find((e) => e.editionId === editionId) ?? null;
}

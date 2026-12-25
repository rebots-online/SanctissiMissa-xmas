#!/usr/bin/env node
/**
 * Recomputes canonical SHA-256 digests and byte lengths for bundled editions in
 * content/library/included.json and updates matching descriptors in content/library/editions.json.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const entries = Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

const includedPath = resolve(ROOT, 'content/library/included.json');
const editionsPath = resolve(ROOT, 'content/library/editions.json');

const included = JSON.parse(readFileSync(includedPath, 'utf8'));
const editions = JSON.parse(readFileSync(editionsPath, 'utf8'));

for (const entry of included.editions) {
  const bytes = Buffer.from(canonicalJson(entry.content), 'utf8');
  const hash = createHash('sha256').update(bytes).digest('hex');
  entry.sha256 = hash;
  const desc = editions.editions.find((e) => e.editionId === entry.editionId);
  if (desc) {
    desc.sha256 = hash;
    desc.byteLength = bytes.byteLength;
  }
  console.log(`✓ ${entry.editionId}: ${bytes.byteLength} bytes sha256=${hash.slice(0, 16)}…`);
}

writeFileSync(includedPath, JSON.stringify(included, null, 2) + '\n');
writeFileSync(editionsPath, JSON.stringify(editions, null, 2) + '\n');

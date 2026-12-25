import { createHash, createPrivateKey } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { signEditionManifest } from './signing.ts';
import type { EditionManifestPayload } from './types.ts';

function arg(name: string): string {
  const idx = process.argv.indexOf(name);
  if (idx === -1 || !process.argv[idx + 1]) {
    throw new Error(`Missing required flag ${name}`);
  }
  return process.argv[idx + 1];
}

const inputPath = arg('--input');
const outPath = arg('--out');
const keyPem = process.env.EDITION_SIGNING_PRIVATE_KEY_PEM?.replace(/\\n/g, '\n');
const keyId = process.env.EDITION_SIGNING_KEY_ID || 'ed25519-v3-2026';
if (!keyPem) throw new Error('EDITION_SIGNING_PRIVATE_KEY_PEM is required');

const rawBytes = readFileSync(inputPath);
const parsed = JSON.parse(rawBytes.toString('utf8')) as {
  editionId: string;
  workId: string;
  catalogueId: string;
  title: string;
  version: string;
  access?: 'free' | 'paid';
  entitlementKey?: string | null;
};

const sha256 = createHash('sha256').update(rawBytes).digest('hex');
const access = parsed.catalogueId === 'C002' ? 'free' : parsed.access ?? 'paid';
// Editorial review belongs outside the hashed content. A staged package is never its own approval.
if (arg('--full-text-reviewed-sha256') !== sha256) {
  throw new Error('Completeness review must bind the exact full-text package SHA-256 before signing');
}
const payload: EditionManifestPayload = {
  schemaVersion: 1,
  editionId: parsed.editionId,
  workId: parsed.workId,
  catalogueId: parsed.catalogueId,
  title: parsed.title,
  version: parsed.version,
  sha256,
  fullTextReviewedSha256: sha256,
  byteLength: rawBytes.byteLength,
  access,
  entitlementKey: access === 'free' ? null : parsed.entitlementKey ?? `reference_${parsed.editionId}`,
  keyId,
  signedAt: new Date().toISOString(),
};

const signed = signEditionManifest(payload, createPrivateKey(keyPem));
writeFileSync(outPath, JSON.stringify(signed, null, 2) + '\n');
console.log(`Signed ${payload.editionId}@${payload.version} (${payload.sha256.slice(0, 12)}…) -> ${outPath}`);

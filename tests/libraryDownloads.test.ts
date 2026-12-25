import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { canonicalJson, EditionInstaller } from '../src/core/library/download.ts';
import { LibraryMediaStore } from '../src/core/library/media.ts';
import { LibraryStore } from '../src/core/library/store.ts';
import type { EditionContent, SignedEditionManifest } from '../src/core/library/types.ts';

test('EditionInstaller refuses the bundled Haydock excerpt and verifies Ed25519 + Range 206 + SHA-256 for remote paid books', async () => {
  const store = new LibraryStore(null);
  const media = new LibraryMediaStore();

  const included = JSON.parse(readFileSync('content/library/included.json', 'utf8')) as {
    editions: { editionId: string; sha256: string; content: EditionContent }[];
  };

  const { privateKey } = generateKeyPairSync('ed25519');
  const spkiBase64 = (createPublicKey(privateKey).export({ type: 'spki', format: 'der' }) as Buffer).toString('base64');

  const installer = new EditionInstaller({
    store,
    media,
    publicKeysByKeyId: { 'ed-k1': spkiBase64 },
    chunkSizeBytes: 64,
  });

  // 1. The bundled Haydock JSON is an excerpt; the reader uses the full local corpus instead
  await assert.rejects(installer.installIncluded(included.editions[0]), /haydock-commentary-en is not a reviewed complete edition/);
  assert.equal(await media.getEdition('haydock-commentary-en'), null);

  // 2. Signed remote download with multi-chunk Range 206 assembly
  const remoteContent: EditionContent = {
    schemaVersion: 1,
    editionId: 'confessions-en',
    workId: 'work-c004',
    catalogueId: 'C004',
    title: 'Confessions',
    author: 'St. Augustine',
    version: '1.0.0',
    language: 'en',
    provenance: 'Public domain Pusey translation',
    rightsSummary: 'Public domain',
    sections: [
      {
        id: 'book-1',
        title: 'Book I',
        blocks: [{ id: 'b1', text: 'Thou hast made us for Thyself, O Lord, and our heart is restless until it rests in Thee.' }],
      },
    ],
  };
  const payloadBytes = new TextEncoder().encode(canonicalJson(remoteContent));
  const sha256 = createHash('sha256').update(payloadBytes).digest('hex');
  const manifestPayload = {
    schemaVersion: 1 as const,
    editionId: 'confessions-en',
    workId: 'work-c004',
    catalogueId: 'C004',
    title: 'Confessions',
    version: '1.0.0',
    sha256,
    fullTextReviewedSha256: sha256,
    byteLength: payloadBytes.byteLength,
    access: 'paid' as const,
    entitlementKey: 'reference_confessions-en',
    keyId: 'ed-k1',
    signedAt: '2026-12-06T12:00:00.000Z',
  };
  const sig = sign(null, Buffer.from(canonicalJson(manifestPayload), 'utf8'), privateKey).toString('base64url');
  const signedManifest: SignedEditionManifest = { payload: manifestPayload, signature: sig };

  let chunksRequested = 0;
  const installed = await installer.installRemote('confessions-en', {
    async fetchManifest() {
      return signedManifest;
    },
    async fetchContentChunk(_id, start, end) {
      chunksRequested++;
      const slice = payloadBytes.slice(start, (end ?? payloadBytes.byteLength - 1) + 1);
      return { bytes: slice, status: 206, totalBytes: payloadBytes.byteLength };
    },
  });
  assert.ok(chunksRequested >= 2, 'Expected multi-chunk Range 206 assembly');
  assert.equal(installed.sha256, sha256);
  assert.ok(await media.getEdition('confessions-en'));

  // 3. Rejects tampered signature before touching storage
  await assert.rejects(
    () =>
      installer.installRemote('confessions-en', {
        async fetchManifest() {
          return { ...signedManifest, signature: 'AAAA' };
        },
        async fetchContentChunk() {
          throw new Error('Should not download on bad signature');
        },
      }),
    /Signature verification failed/,
  );
});

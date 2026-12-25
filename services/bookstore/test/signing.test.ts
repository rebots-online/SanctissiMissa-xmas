import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, generateKeyPairSync } from 'node:crypto';
import {
  canonicalJson,
  signEditionManifest,
  signOfflineLicense,
  verifyEditionManifest,
  verifyOfflineLicense,
} from '../src/signing.ts';

test('canonicalJson sorts keys deterministically regardless of insertion order', () => {
  assert.equal(canonicalJson({ b: 1, a: { d: 2, c: 3 } }), '{"a":{"c":3,"d":2},"b":1}');
});

test('Ed25519 manifest and offline license signing reject tampering and expiry', () => {
  const { privateKey } = generateKeyPairSync('ed25519');
  const publicKey = createPublicKey(privateKey);

  const manifest = signEditionManifest(
    {
      schemaVersion: 1,
      editionId: 'confessions-en',
      workId: 'work-c004',
      catalogueId: 'C004',
      title: 'Confessions',
      version: '1.0.0',
      sha256: 'a'.repeat(64),
      byteLength: 4096,
      access: 'paid',
      entitlementKey: 'reference_confessions-en',
      keyId: 'ed-k1',
      signedAt: '2026-12-06T12:00:00.000Z',
    },
    privateKey,
  );
  assert.equal(verifyEditionManifest(manifest, publicKey, 'ed-k1'), true);
  assert.equal(verifyEditionManifest(manifest, publicKey, 'wrong-kid'), false);
  const tampered = { ...manifest, payload: { ...manifest.payload, version: '1.0.1' } };
  assert.equal(verifyEditionManifest(tampered, publicKey, 'ed-k1'), false);

  const license = signOfflineLicense(
    {
      schemaVersion: 1,
      subject: 'play:$RCAnonymousID:u1',
      channel: 'play-anonymous',
      keyId: 'lic-k1',
      issuedAt: '2026-12-06T12:00:00.000Z',
      expiresAt: '2027-01-05T12:00:00.000Z',
      entitlements: ['reference_confessions-en'],
      permanentEntitlements: ['reference_confessions-en'],
    },
    privateKey,
  );
  assert.equal(verifyOfflineLicense(license, publicKey, new Date('2026-12-10T00:00:00.000Z'), 'lic-k1'), true);
  assert.equal(verifyOfflineLicense(license, publicKey, new Date('2027-02-01T00:00:00.000Z'), 'lic-k1'), false);
});

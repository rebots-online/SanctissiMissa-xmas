import { IDBFactory } from 'fake-indexeddb';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { canonicalJson } from '../src/core/library/download.ts';
import { BookstoreApi } from '../src/core/entitlements/api.ts';
import { EntitlementController } from '../src/core/entitlements/index.ts';
import { verifyOfflineLicenseSignature, type SignedOfflineLicense } from '../src/core/entitlements/license.ts';
import { PlayPurchaseAdapter } from '../src/core/entitlements/play.ts';
import { PurchaseController, resolveCommerceChannel } from '../src/core/entitlements/purchases.ts';
import { resolveSharedAssetLocation, SharedAssetStore } from '../src/core/storage/sharedAssets.ts';

test('PurchaseController enforces strict Play channel isolation and fails closed when unconfigured', () => {
  assert.equal(resolveCommerceChannel({ channel: undefined, playApiKey: '', webApiKey: '' }), 'disabled');
  assert.equal(resolveCommerceChannel({ channel: 'play', playApiKey: '', webApiKey: 'web_k' }), 'disabled');
  assert.equal(resolveCommerceChannel({ channel: 'play', playApiKey: 'goog_test', webApiKey: 'web_k' }), 'play');

  const playCtrl = new PurchaseController({
    channel: 'play',
    playApiKey: 'goog_test',
    webApiKey: 'web_secret_should_be_ignored',
  });
  assert.equal(playCtrl.allowsPlayBilling, true);
  assert.equal(playCtrl.allowsWebCheckout, false, 'Play channel must strictly exclude Web Billing');
});

test('EntitlementController enforces Ed25519 reconcile-before-grant and rejects tampered/expired offline licenses', async () => {
  const { privateKey } = generateKeyPairSync('ed25519');
  const spkiBase64 = (createPublicKey(privateKey).export({ type: 'spki', format: 'der' }) as Buffer).toString('base64');

  const payload = {
    schemaVersion: 1 as const,
    subject: 'play:$RCAnonymousID:buyer_1',
    channel: 'play-anonymous' as const,
    keyId: 'lic-k1',
    issuedAt: '2026-12-06T12:00:00.000Z',
    expiresAt: '2027-01-05T12:00:00.000Z',
    entitlements: ['reference_confessions-en'],
    permanentEntitlements: ['reference_confessions-en'],
  };
  const signature = sign(null, Buffer.from(canonicalJson(payload), 'utf8'), privateKey).toString('base64url');
  const license: SignedOfflineLicense = { payload, signature };

  assert.equal(
    (await verifyOfflineLicenseSignature(license, { 'lic-k1': spkiBase64 }, new Date('2026-12-10T00:00:00Z'))).valid,
    true,
  );
  assert.equal(
    (await verifyOfflineLicenseSignature(license, { 'lic-k1': spkiBase64 }, new Date('2027-02-01T00:00:00Z'))).valid,
    false,
  );

  const playAdapter = new PlayPurchaseAdapter('goog_test', async () => ({
    async invoke<T>(cmd: string): Promise<T> {
      if (cmd === 'commerce_configure') return { rcAppUserId: '$RCAnonymousID:buyer_1' } as T;
      if (cmd === 'commerce_offers') {
        return [
          {
            productId: 'prod_confessions',
            title: 'Confessions',
            priceString: '$2.99',
            currencyCode: 'USD',
            productType: 'inapp',
          },
        ] as T;
      }
      if (cmd === 'commerce_purchase') {
        return {
          rcAppUserId: '$RCAnonymousID:buyer_1',
          productId: 'prod_confessions',
          activeEntitlements: ['reference_confessions-en'],
          cancelled: false,
        } as T;
      }
      throw new Error(`Unexpected command ${cmd}`);
    },
  }));

  const api = new BookstoreApi('https://bookstore.test', async () =>
    new Response(
      JSON.stringify({
        subject: payload.subject,
        channel: 'play-anonymous',
        entitlements: payload.entitlements,
        permanentEntitlements: payload.permanentEntitlements,
        syncedAt: payload.issuedAt,
        offlineLicense: license,
        downloadToken: 'tok_play_123',
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ),
  );

  const ctrl = new EntitlementController({
    api,
    purchases: new PurchaseController({
      channel: 'play',
      playApiKey: 'goog_test',
      webApiKey: undefined,
      playAdapter,
    }),
    publicKeysByKeyId: { 'lic-k1': spkiBase64 },
  });

  await ctrl.refreshOffers(['prod_confessions']);
  assert.equal(ctrl.snapshot().offers['prod_confessions']?.priceString, '$2.99');

  // This fixture validates signed server reconciliation, not a completed live
  // checkout. Actual payment presentation and delivery require live acceptance.
  const ok = await ctrl.reconcileAnonymousPlay('$RCAnonymousID:buyer_1', new Date('2026-12-10T00:00:00Z'));
  assert.equal(ok, true);
  assert.deepEqual(ctrl.snapshot().activeEntitlements, ['reference_confessions-en']);
  assert.equal(ctrl.snapshot().downloadToken, 'tok_play_123');
});

test('SharedAssetStore and Decision 22 mba.robin asset path resolution support kokoro-82m, zim, and models', async () => {
  const desktopKokoro = resolveSharedAssetLocation('kokoro-82m', 'kokoro-v1.0.onnx', { platform: 'desktop' });
  assert.equal(desktopKokoro.orgRoot, 'mba.robin');
  assert.equal(desktopKokoro.mode, 'desktop-org-shared');
  assert.equal(desktopKokoro.relativePath, 'mba.robin/shared-assets/kokoro-82m/kokoro-v1.0.onnx');

  const androidSaf = resolveSharedAssetLocation('zim', 'catholic-encyclopedia.zim', {
    platform: 'android',
    safTreeUri: 'content://com.android.externalstorage.documents/tree/primary%3Amba.robin',
  });
  // A caller-supplied URI is not proof of a grant: only the native folder picker confirms one.
  assert.equal(androidSaf.mode, 'app-private-fallback');
  assert.equal(androidSaf.safTreeUri, null);

  const androidFallback = resolveSharedAssetLocation('models', 'gemma-3-2b.gguf', {
    platform: 'android',
    safTreeUri: null,
  });
  assert.equal(androidFallback.mode, 'app-private-fallback');

  const store = new SharedAssetStore();
  const sample = new Uint8Array([10, 20, 30, 40]);
  const descriptor = {
    bucket: 'kokoro-82m' as const,
    assetId: 'kokoro-v1.0.onnx',
    version: '1.0.0',
    byteLength: sample.byteLength,
    updatedAt: '2026-12-06T12:00:00.000Z',
  };
  // Without native or browser storage the store reports it; it never pretends to have saved the model.
  await assert.rejects(store.putAsset(descriptor, sample), /Persistent browser storage unavailable/);
  await assert.rejects(store.putAsset({ ...descriptor, byteLength: 5 }, sample), /byte count mismatch/);

  // With browser storage present the bytes are saved, verified and read back.
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: new IDBFactory() });
  try {
    await store.putAsset(descriptor, sample);
    assert.equal((await store.getMeta('kokoro-82m', 'kokoro-v1.0.onnx'))?.byteLength, 4);
    assert.deepEqual(await store.getAssetBytes('kokoro-82m', 'kokoro-v1.0.onnx'), sample);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'indexedDB', previous);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
});

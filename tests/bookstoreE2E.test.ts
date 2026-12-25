import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { AddressInfo } from 'node:net';
import { execFileSync } from 'node:child_process';

import { BookstoreRepository } from '../services/bookstore/src/repository.ts';
import { RevenueCatClient } from '../services/bookstore/src/revenuecat.ts';
import { createBookstoreServer } from '../services/bookstore/src/server.ts';
import { exportPublicKeySpkiBase64 } from '../services/bookstore/src/signing.ts';
import type { BookstoreCatalog } from '../services/bookstore/src/types.ts';
import type { BookstoreConfig } from '../services/bookstore/src/config.ts';

import { BookstoreApi, mergeRemoteEditions } from '../src/core/entitlements/api.ts';
import { EntitlementController } from '../src/core/entitlements/index.ts';
import { PurchaseController } from '../src/core/entitlements/purchases.ts';
import { WebBillingAdapter } from '../src/core/entitlements/web.ts';
import { EditionInstaller } from '../src/core/library/download.ts';
import { LibraryMediaStore } from '../src/core/library/media.ts';
import { LibraryStore } from '../src/core/library/store.ts';
import type { PublishedEditionDescriptor } from '../src/core/library/types.ts';

import {
  buildStoreSyncPlan,
  computeFullCostPlusWorksheet,
  formatPlayProductsCsv,
} from '../services/bookstore/scripts/sync-store-catalog.mjs';

const REPO_ROOT = resolve(import.meta.dirname, '..');

test('End-to-end Bookstore loop: catalogue sync -> RC v2 Play verify -> Ed25519 OfflineLicense -> multi-chunk 206 install -> tamper & cancel guards -> uninstall keeps study data', async (t) => {
  // 1. Boot mock RevenueCat v2 API server
  const rcEntitlements = new Map<string, string[]>();
  const mockRcServer = createServer((req, res) => {
    const auth = req.headers.authorization;
    if (auth !== 'Bearer sk_e2e_secret') {
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message: 'unauthorized' }));
      return;
    }
    const match = /^\/v2\/projects\/proj_e2e\/customers\/([^/]+)\/active_entitlements$/.exec(req.url ?? '');
    if (!match) {
      res.writeHead(404);
      res.end();
      return;
    }
    const customerId = decodeURIComponent(match[1]);
    const keys = rcEntitlements.get(customerId);
    if (!keys) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message: 'customer not found' }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        items: keys.map((k) => ({
          entitlement_id: k,
          lookup_key: k,
          product_identifier: 'prod_confessions',
          expires_at: null,
        })),
      }),
    );
  });
  await new Promise<void>((r) => mockRcServer.listen(0, '127.0.0.1', r));
  const rcPort = (mockRcServer.address() as AddressInfo).port;

  // 2. Boot real Bookstore server over the real generated launch packages
  const edKeys = generateKeyPairSync('ed25519');
  const licKeys = generateKeyPairSync('ed25519');
  const catalogPath = resolve(REPO_ROOT, 'services/bookstore/data/catalog.json');
  const contentRoot = resolve(REPO_ROOT, 'services/bookstore/data/packages');
  const catalog = JSON.parse(readFileSync(catalogPath, 'utf8')) as BookstoreCatalog;

  const config: BookstoreConfig = {
    host: '127.0.0.1',
    port: 0,
    sqlitePath: ':memory:',
    contentRoot,
    catalogPath,
    revenueCatProjectId: 'proj_e2e',
    revenueCatSecretKey: 'sk_e2e_secret',
    revenueCatWebhookAuth: 'Bearer wh_e2e',
    editionSigningKeyId: 'ed-e2e-2026',
    editionSigningPrivateKey: edKeys.privateKey,
    editionExtraPublicKeys: {},
    licenseSigningKeyId: 'lic-e2e-2026',
    licenseSigningPrivateKey: licKeys.privateKey,
    licenseExtraPublicKeys: {},
    licenseTtlDays: 30,
    allowAnonymousPlay: true,
    allowedOrigins: ['http://localhost:3000'],
    trustProxy: false,
    rateLimitWindowMs: 60_000,
    rateLimitMaxPerIp: 50,
    rateLimitMaxPerCustomer: 25,
    auditLogEnabled: false,
    oidcIssuer: null,
    oidcAudience: null,
    oidcJwksUrl: null,
  };

  const repo = new BookstoreRepository(':memory:');
  const rcClient = new RevenueCatClient({
    projectId: 'proj_e2e',
    secretKey: 'sk_e2e_secret',
    baseUrl: `http://127.0.0.1:${rcPort}`,
  });
  const server = createBookstoreServer({ config, catalog, repo, rc: rcClient });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    await new Promise<void>((r) => mockRcServer.close(() => r()));
    repo.close();
  });

  // 3. Configure client EntitlementController + EditionInstaller with pinned Ed25519 keys
  const publicKeysByKeyId = {
    'ed-e2e-2026': exportPublicKeySpkiBase64(edKeys.privateKey),
    'lic-e2e-2026': exportPublicKeySpkiBase64(licKeys.privateKey),
  };

  const api = new BookstoreApi(baseUrl);
  const purchases = new PurchaseController({
    channel: 'disabled',
    playApiKey: undefined,
    webApiKey: undefined,
  });
  const controller = new EntitlementController({ api, purchases, publicKeysByKeyId });

  // Live catalogue sync + mergeRemoteEditions
  const remoteCat = await controller.refreshCatalogue();
  assert.ok(remoteCat);
  assert.equal(remoteCat.editions.length, 5);
  const bundled = JSON.parse(readFileSync(resolve(REPO_ROOT, 'content/library/editions.json'), 'utf8'))
    .editions as PublishedEditionDescriptor[];
  const merged = mergeRemoteEditions(bundled, [
    ...remoteCat.editions,
    // Even if a server erroneously marked C002 paid, mergeRemoteEditions keeps Haydock free!
    { ...remoteCat.editions[0], catalogueId: 'C002', access: 'paid', entitlementKey: 'bad', productId: 'bad' },
  ]);
  const haydock = merged.find((e) => e.catalogueId === 'C002');
  assert.equal(haydock?.access, 'free');
  assert.equal(haydock?.productId, null);

  // 4. Simulate Play purchase settled in RevenueCat -> reconcileAnonymousPlay -> verified OfflineLicense
  const buyerId = '$RCAnonymousID:e2e_buyer_augustine';
  rcEntitlements.set(buyerId, ['reference_confessions-en']);
  const reconciled = await controller.reconcileAnonymousPlay(buyerId);
  assert.equal(reconciled, true);
  const snap = controller.snapshot();
  assert.deepEqual(snap.activeEntitlements, ['reference_confessions-en']);
  assert.ok(snap.downloadToken && snap.downloadToken.length > 20);

  // 5. Multi-chunk HTTP 206 download + Ed25519 manifest verify + SHA-256 verify + atomic install
  const store = new LibraryStore(null);
  const media = new LibraryMediaStore();
  const installer = new EditionInstaller({
    store,
    media,
    publicKeysByKeyId,
    chunkSizeBytes: 1500, // Confessions is ~7.7KB -> forces 6 Range 206 chunks!
  });

  const phases: string[] = [];
  let chunkCalls = 0;
  const rawFetcher = api.createEditionFetcher(snap.downloadToken);
  const countingFetcher = {
    fetchManifest: rawFetcher.fetchManifest,
    fetchContentChunk: async (editionId: string, start: number, end?: number) => {
      chunkCalls += 1;
      const res = await rawFetcher.fetchContentChunk(editionId, start, end);
      assert.equal(res.status, 206);
      return res;
    },
  };

  const installed = await installer.installRemote('confessions-en', countingFetcher, (p) => {
    phases.push(p.phase);
  });
  assert.ok(chunkCalls >= 5, `Expected multi-chunk 206 download, got ${chunkCalls} chunks`);
  assert.equal(installed.editionId, 'confessions-en');
  assert.equal(installed.source, 'bookstore');
  assert.ok(phases.includes('verifying'));
  assert.ok(phases.includes('downloading'));
  assert.ok(phases.includes('installed'));

  const storedContent = await media.getEdition('confessions-en');
  assert.ok(storedContent && storedContent.sections.length === 4);

  // 6. Tamper & Abort rejection tests
  const badKeyInstaller = new EditionInstaller({
    store,
    media,
    publicKeysByKeyId: { 'ed-e2e-2026': exportPublicKeySpkiBase64(generateKeyPairSync('ed25519').privateKey) },
  });
  await assert.rejects(
    () => badKeyInstaller.installRemote('confessions-en', rawFetcher),
    /Signature verification failed/,
  );

  const tamperedFetcher = {
    fetchManifest: rawFetcher.fetchManifest,
    fetchContentChunk: async (editionId: string, start: number, end?: number) => {
      const res = await rawFetcher.fetchContentChunk(editionId, start, end);
      const copy = new Uint8Array(res.bytes);
      copy[0] ^= 0xff; // flip bits
      return { ...res, bytes: copy };
    },
  };
  await assert.rejects(
    () => installer.installRemote('confessions-en', tamperedFetcher),
    /SHA-256 mismatch/,
  );

  const abort = new AbortController();
  abort.abort();
  await assert.rejects(
    () => installer.installRemote('confessions-en', rawFetcher, undefined, abort.signal),
    /Download cancelled/,
  );

  // 7. Uninstall removes offline text while preserving bookmarks & voice memos
  await store.addBookmark({
    editionId: 'confessions-en',
    sectionId: 'book-1-invocation',
    label: 'Restless heart',
    excerpt: 'Thou madest us for Thyself',
  });
  await store.addRecording({
    id: 'rec-e2e-1',
    editionId: 'confessions-en',
    sectionId: 'book-1-invocation',
    title: 'Reflection on Book I',
    mimeType: 'audio/webm',
    durationSec: 12,
    byteLength: 2048,
    createdAt: new Date().toISOString(),
  });
  await installer.uninstallEdition('confessions-en');
  assert.equal(store.getInstalled('confessions-en'), null);
  assert.equal(await media.getEdition('confessions-en'), null);
  assert.equal(store.bookmarksFor('confessions-en').length, 1);
  assert.equal(store.recordingsFor('confessions-en').length, 1);
});

test('Store sync plan, Play CSV export, full-cost-plus worksheet, SQLite WAL hot-backup, and WebBillingAdapter', async (t) => {
  // Store sync plan excludes free Haydock C002 and includes 4 books + 1 bundle
  const plan = buildStoreSyncPlan(REPO_ROOT);
  assert.equal(plan.products.length, 5);
  assert.equal(plan.entitlements.length, 5);
  assert.equal(plan.products.some((p) => p.storeIdentifier.includes('haydock')), false);

  const csv = formatPlayProductsCsv(plan);
  assert.match(csv, /prod_confessions/);
  assert.match(csv, /prod_bundle_spiritual_classics/);
  assert.doesNotMatch(csv, /^[^,]*haydock/im);

  const ws = computeFullCostPlusWorksheet(2.99);
  assert.equal(ws.playFeeSmallBiz, 0.45);
  assert.equal(ws.playFeeStandard, 0.90);
  assert.ok(ws.netSmallBiz > 2.0 && ws.netStandard > 1.9);

  // SQLite WAL hot-backup script works end-to-end
  const tmpDir = mkdtempSync(join(tmpdir(), 'sm-backup-e2e-'));
  t.after(() => rmSync(tmpDir, { recursive: true, force: true }));
  const dbPath = join(tmpDir, 'bookstore.db');
  const outDir = join(tmpDir, 'backups');
  const repo = new BookstoreRepository(dbPath);
  repo.close();

  const backupOut = execFileSync(
    process.execPath,
    [
      resolve(REPO_ROOT, 'services/bookstore/scripts/backup-sqlite.mjs'),
      '--db',
      dbPath,
      '--out-dir',
      outDir,
      '--keep',
      '3',
    ],
    { encoding: 'utf8' },
  );
  assert.match(backupOut, /SQLite WAL backup written/);
  assert.equal(existsSync(outDir), true);

  // WebBillingAdapter offers + purchase + restore with injected fetch
  const webAdapter = new WebBillingAdapter({
    webApiKey: 'rcb_test_web_key',
    offeringsBaseUrl: 'https://web.billing.example/v1',
    fetchImpl: (async (url: string | URL) => {
      const s = String(url);
      if (s.includes('/offerings')) {
        return new Response(
          JSON.stringify({
            offerings: [
              {
                packages: [
                  { platform_product_identifier: 'prod_confessions', price_string: '$2.99' },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ session_id: 'cs_test' }), { status: 200 });
    }) as typeof fetch,
  });
  const webOffers = await webAdapter.fetchOffers(['prod_confessions']);
  assert.deepEqual(webOffers, [{ productId: 'prod_confessions', priceString: '$2.99' }]);
  const webBuy = await webAdapter.purchase('prod_confessions');
  assert.equal(webBuy.cancelled, false);
  assert.ok(webBuy.customerId.startsWith('web_'));
});

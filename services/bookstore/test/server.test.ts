import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { BookstoreRepository } from '../src/repository.ts';
import { createBookstoreServer } from '../src/server.ts';
import { verifyEditionManifest, verifyOfflineLicense } from '../src/signing.ts';
import type { BookstoreCatalog, RevenueCatCustomerState } from '../src/types.ts';
import type { BookstoreConfig } from '../src/config.ts';

function setupFixture(overrides: Partial<BookstoreConfig> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sm-bookstore-'));
  const edKeys = generateKeyPairSync('ed25519');
  const licKeys = generateKeyPairSync('ed25519');

  const haydockBytes = Buffer.from(JSON.stringify({ editionId: 'haydock-commentary-en', text: 'In the beginning...' }));
  const confessionsBytes = Buffer.from(JSON.stringify({ editionId: 'confessions-en', text: 'Thou hast made us for Thyself...' }));
  writeFileSync(join(dir, 'haydock.json'), haydockBytes);
  writeFileSync(join(dir, 'confessions.json'), confessionsBytes);

  const catalog: BookstoreCatalog = {
    schemaVersion: 1,
    reviewedAt: '2026-12-06',
    editions: [
      {
        editionId: 'haydock-commentary-en',
        workId: 'work-c002',
        catalogueId: 'C002',
        title: 'Haydock Catholic Bible Commentary',
        author: 'George Leo Haydock',
        version: '1.0.0',
        access: 'free',
        entitlementKey: null,
        productId: null,
        packageFile: 'haydock.json',
        sha256: createHash('sha256').update(haydockBytes).digest('hex'),
        fullTextReviewedSha256: createHash('sha256').update(haydockBytes).digest('hex'),
        byteLength: haydockBytes.byteLength,
        rightsReviewedAt: '2026-12-06',
        provenance: '1859 public domain',
        releasedAt: '2026-12-06',
      },
      {
        editionId: 'confessions-en',
        workId: 'work-c004',
        catalogueId: 'C004',
        title: 'Confessions',
        author: 'St. Augustine',
        version: '1.0.0',
        access: 'paid',
        entitlementKey: 'reference_confessions-en',
        productId: 'prod_confessions',
        packageFile: 'confessions.json',
        sha256: createHash('sha256').update(confessionsBytes).digest('hex'),
        fullTextReviewedSha256: createHash('sha256').update(confessionsBytes).digest('hex'),
        byteLength: confessionsBytes.byteLength,
        rightsReviewedAt: '2026-12-06',
        provenance: 'E. B. Pusey translation, public domain',
        releasedAt: '2026-12-06',
      },
    ],
    bundles: [],
    offers: [],
  };

  const config: BookstoreConfig = {
    host: '127.0.0.1',
    port: 0,
    sqlitePath: ':memory:',
    contentRoot: dir,
    catalogPath: join(dir, 'catalog.json'),
    revenueCatProjectId: 'proj_test',
    revenueCatSecretKey: 'sk_test',
    revenueCatWebhookAuth: 'Bearer wh_secret_123',
    editionSigningKeyId: 'ed-k1',
    editionSigningPrivateKey: edKeys.privateKey,
    editionExtraPublicKeys: {},
    licenseSigningKeyId: 'lic-k1',
    licenseSigningPrivateKey: licKeys.privateKey,
    licenseExtraPublicKeys: {},
    licenseTtlDays: 30,
    allowAnonymousPlay: true,
    allowedOrigins: ['https://sanctissimissa.app'],
    trustProxy: false,
    rateLimitWindowMs: 60_000,
    rateLimitMaxPerIp: 30,
    rateLimitMaxPerCustomer: 15,
    auditLogEnabled: false,
    oidcIssuer: null,
    oidcAudience: null,
    oidcJwksUrl: null,
    ...overrides,
  };

  const rcCustomers = new Map<string, RevenueCatCustomerState>();
  const auditLogs: Array<{ path: string; status: number; clientIp: string; subject?: string }> = [];
  const repo = new BookstoreRepository(':memory:');
  const server = createBookstoreServer({
    config,
    catalog,
    repo,
    onAudit: (entry) => auditLogs.push(entry),
    rc: {
      async getCustomerState(appUserId: string) {
        return (
          rcCustomers.get(appUserId) ?? {
            appUserId,
            entitlements: [],
            fetchedAt: new Date().toISOString(),
          }
        );
      },
    },
  });

  return { dir, edKeys, licKeys, catalog, config, rcCustomers, repo, server, confessionsBytes, haydockBytes, auditLogs };
}

test('Bookstore server supports free Haydock, D-v3-08 Anonymous Play verify, Range 206 resume, and rejects forged webhooks', async (t) => {
  const fx = setupFixture();
  await new Promise<void>((resolve) => fx.server.listen(0, '127.0.0.1', resolve));
  const { port } = fx.server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;
  t.after(async () => {
    await new Promise<void>((resolve) => fx.server.close(() => resolve()));
    fx.repo.close();
    rmSync(fx.dir, { recursive: true, force: true });
  });

  // 1. Free Haydock manifest & content work with zero auth
  const freeManifestRes = await fetch(`${base}/v1/editions/haydock-commentary-en/manifest`);
  assert.equal(freeManifestRes.status, 200);
  const freeManifest = await freeManifestRes.json();
  assert.equal(verifyEditionManifest(freeManifest, createPublicKey(fx.edKeys.privateKey), 'ed-k1'), true);

  const freeContentRes = await fetch(`${base}/v1/editions/haydock-commentary-en/content`);
  assert.equal(freeContentRes.status, 200);
  assert.equal(await freeContentRes.text(), fx.haydockBytes.toString('utf8'));

  // 2. Paid book is blocked without auth
  const unauthPaid = await fetch(`${base}/v1/editions/confessions-en/manifest`);
  assert.equal(unauthPaid.status, 401);

  // 3. Anonymous Play verification with no entitlements returns signed empty license, blocks paid book (403)
  const verifyEmptyRes = await fetch(`${base}/v1/play/verify`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ rcAppUserId: '$RCAnonymousID:play_buyer_1' }),
  });
  assert.equal(verifyEmptyRes.status, 200);
  const emptyBody = (await verifyEmptyRes.json()) as { downloadToken: string; offlineLicense: unknown; entitlements: string[] };
  assert.deepEqual(emptyBody.entitlements, []);
  const forbiddenPaid = await fetch(`${base}/v1/editions/confessions-en/content`, {
    headers: { Authorization: `Bearer ${emptyBody.downloadToken}` },
  });
  assert.equal(forbiddenPaid.status, 403);

  // 4. After Play purchase completes in RevenueCat, POST /v1/play/verify mints signed OfflineLicense and unlocks Range 206 download
  fx.rcCustomers.set('$RCAnonymousID:play_buyer_1', {
    appUserId: '$RCAnonymousID:play_buyer_1',
    fetchedAt: new Date().toISOString(),
    entitlements: [
      {
        lookupKey: 'reference_confessions-en',
        productId: 'prod_confessions',
        expiresAt: null,
        isActive: true,
      },
    ],
  });

  const verifyPaidRes = await fetch(`${base}/v1/play/verify`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ rcAppUserId: '$RCAnonymousID:play_buyer_1' }),
  });
  assert.equal(verifyPaidRes.status, 200);
  const paidBody = (await verifyPaidRes.json()) as {
    downloadToken: string;
    offlineLicense: Parameters<typeof verifyOfflineLicense>[0];
    entitlements: string[];
  };
  assert.deepEqual(paidBody.entitlements, ['reference_confessions-en']);
  assert.equal(verifyOfflineLicense(paidBody.offlineLicense, createPublicKey(fx.licKeys.privateKey)), true);

  // Range 206 partial download + resume
  const part1 = await fetch(`${base}/v1/editions/confessions-en/content`, {
    headers: { Authorization: `Bearer ${paidBody.downloadToken}`, Range: 'bytes=0-15' },
  });
  assert.equal(part1.status, 206);
  assert.equal(part1.headers.get('content-range'), `bytes 0-15/${fx.confessionsBytes.byteLength}`);
  const b1 = Buffer.from(await part1.arrayBuffer());

  const part2 = await fetch(`${base}/v1/editions/confessions-en/content`, {
    headers: { Authorization: `Bearer ${paidBody.downloadToken}`, Range: 'bytes=16-' },
  });
  assert.equal(part2.status, 206);
  const b2 = Buffer.from(await part2.arrayBuffer());
  assert.equal(Buffer.concat([b1, b2]).toString('utf8'), fx.confessionsBytes.toString('utf8'));

  // 5. Forged webhook returns 401; valid webhook revokes refunded entitlement cleanly
  const forgedWebhook = await fetch(`${base}/v1/webhooks/revenuecat`, {
    method: 'POST',
    headers: { Authorization: 'Bearer wrong', 'content-type': 'application/json' },
    body: JSON.stringify({ event: { id: 'evt_bad', type: 'CANCELLATION', app_user_id: '$RCAnonymousID:play_buyer_1' } }),
  });
  assert.equal(forgedWebhook.status, 401);

  // Refund removes RevenueCat entitlement -> webhook reconciles ledger -> download is blocked again
  fx.rcCustomers.set('$RCAnonymousID:play_buyer_1', {
    appUserId: '$RCAnonymousID:play_buyer_1',
    fetchedAt: new Date().toISOString(),
    entitlements: [],
  });
  const goodWebhook = await fetch(`${base}/v1/webhooks/revenuecat`, {
    method: 'POST',
    headers: { Authorization: 'Bearer wh_secret_123', 'content-type': 'application/json' },
    body: JSON.stringify({ event: { id: 'evt_refund_1', type: 'CANCELLATION', app_user_id: '$RCAnonymousID:play_buyer_1' } }),
  });
  assert.equal(goodWebhook.status, 200);
  // The 200 acknowledges receipt only. The worker reads fresh provider state on
  // its next tick (every 5 s), and from then on the download is refused.
  let afterRefund = 0;
  for (const deadline = Date.now() + 15_000; Date.now() < deadline;) {
    const res = await fetch(`${base}/v1/editions/confessions-en/content`, {
      headers: { Authorization: `Bearer ${paidBody.downloadToken}` },
    });
    await res.arrayBuffer();
    afterRefund = res.status;
    if (afterRefund === 403) break;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  assert.equal(afterRefund, 403);
});

test('An edition whose full text is not reviewed is never offered or delivered', async (t) => {
  const fx = setupFixture();
  // Review bound to other bytes, and no review at all: both must count as unreviewed.
  fx.catalog.editions[0].fullTextReviewedSha256 = '0'.repeat(64);
  delete fx.catalog.editions[1].fullTextReviewedSha256;
  await new Promise<void>((resolve) => fx.server.listen(0, '127.0.0.1', resolve));
  const { port } = fx.server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;
  t.after(async () => {
    await new Promise<void>((resolve) => fx.server.close(() => resolve()));
    fx.repo.close();
    rmSync(fx.dir, { recursive: true, force: true });
  });

  const listed = await (await fetch(`${base}/v1/catalogue`)).json() as {
    editions: Array<{ editionId: string; productId: string | null; fullTextAvailable: boolean }>;
  };
  assert.deepEqual(listed.editions.map((e) => [e.editionId, e.productId, e.fullTextAvailable]), [
    ['haydock-commentary-en', null, false],
    ['confessions-en', null, false],
  ]);
  for (const part of ['manifest', 'content']) {
    const res = await fetch(`${base}/v1/editions/haydock-commentary-en/${part}`);
    assert.equal(res.status, 409, part);
  }
});

test('Bookstore server enforces exact CORS allowlist, OPTIONS preflight, rate limits, TRUST_PROXY, and exposes key ring', async (t) => {
  const fx = setupFixture({
    allowedOrigins: ['https://sanctissimissa.app'],
    trustProxy: true,
    rateLimitMaxPerIp: 2,
    rateLimitMaxPerCustomer: 2,
    editionExtraPublicKeys: { 'ed-old': 'OLD_ED_SPKI_B64' },
  });
  await new Promise<void>((resolve) => fx.server.listen(0, '127.0.0.1', resolve));
  const { port } = fx.server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;
  t.after(async () => {
    await new Promise<void>((resolve) => fx.server.close(() => resolve()));
    fx.repo.close();
    rmSync(fx.dir, { recursive: true, force: true });
  });

  // Allowed origin gets exact CORS header + Vary: Origin
  const okPreflight = await fetch(`${base}/v1/play/verify`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://sanctissimissa.app' },
  });
  assert.equal(okPreflight.status, 204);
  assert.equal(okPreflight.headers.get('access-control-allow-origin'), 'https://sanctissimissa.app');
  assert.equal(okPreflight.headers.get('vary'), 'Origin');

  // Disallowed origin gets 403 on OPTIONS and no ACAO header
  const badPreflight = await fetch(`${base}/v1/play/verify`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://evil.example' },
  });
  assert.equal(badPreflight.status, 403);
  assert.equal(badPreflight.headers.get('access-control-allow-origin'), null);

  // /v1/catalogue advertises publicKeys.ring including rotation keys
  const catRes = await fetch(`${base}/v1/catalogue`, {
    headers: { Origin: 'https://sanctissimissa.app' },
  });
  assert.equal(catRes.status, 200);
  const catBody = (await catRes.json()) as { publicKeys: { ring: Record<string, string> } };
  assert.equal(catBody.publicKeys.ring['ed-old'], 'OLD_ED_SPKI_B64');
  assert.ok(catBody.publicKeys.ring['ed-k1']);
  assert.ok(catBody.publicKeys.ring['lic-k1']);

  // Rate limit per IP + TRUST_PROXY X-Forwarded-For extraction
  for (let i = 0; i < 2; i++) {
    const r = await fetch(`${base}/v1/play/verify`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.42, 10.0.0.1',
      },
      body: JSON.stringify({ rcAppUserId: `$RCAnonymousID:rate_user_${i}` }),
    });
    assert.equal(r.status, 200);
  }
  const limited = await fetch(`${base}/v1/play/verify`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': '203.0.113.42, 10.0.0.1',
    },
    body: JSON.stringify({ rcAppUserId: '$RCAnonymousID:rate_user_2' }),
  });
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) >= 1);

  // Audit log extracted proxied IP and masked subject
  const verifyAudit = fx.auditLogs.find((e) => e.path === '/v1/play/verify' && e.status === 200);
  assert.equal(verifyAudit?.clientIp, '203.0.113.42');
  assert.ok(verifyAudit?.subject && !verifyAudit.subject.includes('rate_user_0'));
});


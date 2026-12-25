#!/usr/bin/env node
/**
 * Google Play Console CSV exporter + RevenueCat REST API v2 Catalog Provisioner
 * + Full-Cost-Plus Pricing Breakdown Worksheet.
 *
 * Reads content/library/{editions,bundles,offers,commerce.seed}.json.
 * Enforces:
 *   - Haydock (C002) is ALWAYS free (never emitted as a paid SKU or entitlement).
 *   - Client JSON never stores hardcoded prices (pricing lives only in Play Console / operator worksheet).
 *   - Dry-run by default; requires explicit `--apply` to mutate RevenueCat via v2 REST API.
 *
 * Usage:
 *   node scripts/sync-store-catalog.mjs --dry-run
 *   node scripts/sync-store-catalog.mjs --emit-play-csv ./data/play-launch-products.csv
 *   REVENUECAT_PROJECT_ID=... REVENUECAT_SECRET_KEY=... node scripts/sync-store-catalog.mjs --apply
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, '../../..');

function csvEscape(value) {
  let str = String(value ?? '');
  // Neutralize CSV formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function computeFullCostPlusWorksheet(grossUsd, opts = {}) {
  const playFeeSmallBiz = Number((grossUsd * 0.15).toFixed(2));
  const playFeeStandard = Number((grossUsd * 0.30).toFixed(2));
  const rcAllowance = Number((grossUsd * (opts.rcFeeRate ?? 0.01)).toFixed(2));
  const infraReserve = Number((opts.infraReserveUsd ?? 0.05).toFixed(2));
  const netSmallBiz = Number((grossUsd - playFeeSmallBiz - rcAllowance - infraReserve).toFixed(2));
  const netStandard = Number((grossUsd - playFeeStandard - rcAllowance - infraReserve).toFixed(2));
  return {
    grossUsd: Number(grossUsd.toFixed(2)),
    playFeeSmallBiz,
    playFeeStandard,
    rcAllowance,
    infraReserve,
    netSmallBiz,
    netStandard,
  };
}

export function buildStoreSyncPlan(repoRoot = REPO_ROOT) {
  const editionsDoc = JSON.parse(readFileSync(resolve(repoRoot, 'content/library/editions.json'), 'utf8'));
  const bundlesDoc = JSON.parse(readFileSync(resolve(repoRoot, 'content/library/bundles.json'), 'utf8'));
  const offersDoc = JSON.parse(readFileSync(resolve(repoRoot, 'content/library/offers.json'), 'utf8'));
  const seedDoc = JSON.parse(readFileSync(resolve(repoRoot, 'content/library/commerce.seed.json'), 'utf8'));

  const seedPriceByEdition = new Map();
  for (const p of seedDoc.products ?? []) {
    if (p.editionId && typeof p.priceUSD === 'number') {
      seedPriceByEdition.set(p.editionId, p.priceUSD);
    }
  }

  const entitlements = [];
  const products = [];

  for (const ed of editionsDoc.editions) {
    if (ed.catalogueId === 'C002' || ed.access === 'free') {
      if (ed.productId !== null || ed.entitlementKey !== null) {
        throw new Error(`Free edition ${ed.editionId} must not declare productId or entitlementKey`);
      }
      continue;
    }
    if (!ed.productId || !ed.entitlementKey) {
      throw new Error(`Paid edition ${ed.editionId} is missing productId or entitlementKey`);
    }
    const suggestedUsd = seedPriceByEdition.get(ed.editionId) ?? 2.99;
    entitlements.push({
      lookupKey: ed.entitlementKey,
      displayName: `${ed.title} — permanent edition`,
    });
    products.push({
      storeIdentifier: ed.productId,
      kind: 'non_consumable',
      title: ed.title,
      description: `${ed.author}. Offline Catholic reference edition for SanctissiMissa.`,
      entitlementLookupKeys: [ed.entitlementKey],
      suggestedUsd,
      worksheet: computeFullCostPlusWorksheet(suggestedUsd),
    });
  }

  for (const bundle of bundlesDoc.bundles) {
    if (!bundle.productId || !bundle.entitlementKey) continue;
    const bundleSuggestedUsd = 8.99;
    entitlements.push({
      lookupKey: bundle.entitlementKey,
      displayName: `${bundle.title} — bundle`,
    });
    const memberEntitlementKeys = editionsDoc.editions
      .filter((e) => bundle.editionIds.includes(e.editionId) && e.entitlementKey)
      .map((e) => e.entitlementKey);
    products.push({
      storeIdentifier: bundle.productId,
      kind: 'non_consumable',
      title: bundle.title,
      description: bundle.description,
      entitlementLookupKeys: [bundle.entitlementKey, ...memberEntitlementKeys],
      suggestedUsd: bundleSuggestedUsd,
      worksheet: computeFullCostPlusWorksheet(bundleSuggestedUsd),
    });
  }

  return {
    namespace: seedDoc.namespace ?? 'mba.robin.helloword',
    entitlements,
    products,
    offersCount: offersDoc.offers.length,
  };
}

export function formatPlayProductsCsv(plan) {
  const header = [
    'Product ID',
    'Published State',
    'Purchase Type',
    'Auto Translate',
    'Locale; Title; Description',
    'Auto Fill Prices',
    'Price',
    'Pricing Template ID',
  ];
  const rows = [header.map(csvEscape).join(',')];
  for (const p of plan.products) {
    const micros = Math.round(p.suggestedUsd * 1_000_000);
    const localeTriple = `en_US; ${p.title}; ${p.description}`;
    rows.push(
      [
        p.storeIdentifier,
        'published',
        'managed_by_android',
        'false',
        localeTriple,
        'true',
        `US; ${micros}`,
        '',
      ]
        .map(csvEscape)
        .join(','),
    );
  }
  return `${rows.join('\n')}\n`;
}

async function rcRequest(baseUrl, path, secretKey, init = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, ok: res.ok, json };
}

export async function applyRevenueCatSync(plan, { projectId, secretKey, appId, baseUrl = 'https://api.revenuecat.com/v2' }) {
  if (!projectId || !secretKey) {
    throw new Error('REVENUECAT_PROJECT_ID and REVENUECAT_SECRET_KEY are required for --apply');
  }
  const existingEntsRes = await rcRequest(baseUrl, `/projects/${encodeURIComponent(projectId)}/entitlements?limit=100`, secretKey);
  if (!existingEntsRes.ok) {
    throw new Error(`RevenueCat list entitlements failed (${existingEntsRes.status})`);
  }
  const existingByKey = new Map(
    (existingEntsRes.json?.items ?? []).map((item) => [item.lookup_key, item]),
  );

  const summary = { createdEntitlements: 0, skippedEntitlements: 0, createdProducts: 0, skippedProducts: 0 };

  for (const ent of plan.entitlements) {
    if (existingByKey.has(ent.lookupKey)) {
      summary.skippedEntitlements += 1;
      continue;
    }
    const created = await rcRequest(baseUrl, `/projects/${encodeURIComponent(projectId)}/entitlements`, secretKey, {
      method: 'POST',
      body: JSON.stringify({
        lookup_key: ent.lookupKey,
        display_name: ent.displayName,
      }),
    });
    if (!created.ok) {
      throw new Error(`Failed creating entitlement ${ent.lookupKey} (${created.status})`);
    }
    existingByKey.set(ent.lookupKey, created.json);
    summary.createdEntitlements += 1;
  }

  if (appId) {
    const existingProdsRes = await rcRequest(baseUrl, `/projects/${encodeURIComponent(projectId)}/products?limit=100`, secretKey);
    const existingProdIds = new Set(
      (existingProdsRes.json?.items ?? []).map((item) => item.store_identifier),
    );
    for (const prod of plan.products) {
      if (existingProdIds.has(prod.storeIdentifier)) {
        summary.skippedProducts += 1;
        continue;
      }
      const created = await rcRequest(baseUrl, `/projects/${encodeURIComponent(projectId)}/products`, secretKey, {
        method: 'POST',
        body: JSON.stringify({
          store_identifier: prod.storeIdentifier,
          app_id: appId,
          type: 'one_time',
          display_name: prod.title,
        }),
      });
      if (!created.ok) {
        throw new Error(`Failed creating product ${prod.storeIdentifier} (${created.status})`);
      }
      summary.createdProducts += 1;
    }
  }

  return summary;
}

async function main() {
  const args = process.argv.slice(2);
  let apply = false;
  let emitCsvPath = null;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--apply') apply = true;
    else if (args[i] === '--dry-run') apply = false;
    else if (args[i] === '--emit-play-csv') emitCsvPath = args[++i];
  }

  const plan = buildStoreSyncPlan(REPO_ROOT);

  console.log(`SanctissiMissa Store Sync Plan (${plan.namespace})`);
  console.log(`Mode: ${apply ? 'APPLY (RevenueCat v2)' : 'DRY-RUN (no remote writes)'}`);
  console.log(`Entitlements (${plan.entitlements.length}):`);
  for (const e of plan.entitlements) {
    console.log(`  - ${e.lookupKey}  (${e.displayName})`);
  }
  console.log(`\nPaid Launch SKUs & Full-Cost-Plus Pricing Worksheet (${plan.products.length}):`);
  console.log('  SKU                             | Gross  | Play15% | Net@15% | Play30% | Net@30% | Entitlements');
  for (const p of plan.products) {
    const w = p.worksheet;
    console.log(
      `  ${p.storeIdentifier.padEnd(31)} | $${w.grossUsd.toFixed(2).padStart(5)} | $${w.playFeeSmallBiz.toFixed(2).padStart(6)} | $${w.netSmallBiz.toFixed(2).padStart(6)} | $${w.playFeeStandard.toFixed(2).padStart(6)} | $${w.netStandard.toFixed(2).padStart(6)} | ${p.entitlementLookupKeys.join(', ')}`,
    );
  }
  console.log('  (Haydock C002 excluded permanently: always free, zero SKU, zero entitlement)');

  if (emitCsvPath) {
    const absCsv = resolve(process.cwd(), emitCsvPath);
    mkdirSync(dirname(absCsv), { recursive: true });
    writeFileSync(absCsv, formatPlayProductsCsv(plan), 'utf8');
    console.log(`\n✓ Wrote Google Play Console bulk-import CSV to ${absCsv}`);
  }

  if (apply) {
    const result = await applyRevenueCatSync(plan, {
      projectId: process.env.REVENUECAT_PROJECT_ID,
      secretKey: process.env.REVENUECAT_SECRET_KEY,
      appId: process.env.REVENUECAT_PLAY_APP_ID,
    });
    console.log(
      `\n✓ RevenueCat v2 sync complete: +${result.createdEntitlements} entitlements (${result.skippedEntitlements} existing), +${result.createdProducts} products (${result.skippedProducts} existing).`,
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(`[sync-store-catalog] ${(err && err.message) || err}`);
    process.exit(1);
  });
}

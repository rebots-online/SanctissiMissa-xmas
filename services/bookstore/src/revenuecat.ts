import type { BookstoreCatalog, RevenueCatCustomerEntitlement, RevenueCatCustomerState } from './types.ts';
import type { CheckoutReadyProductIds } from './bridge.ts';

export type FetchLike = typeof fetch;

interface RcV2EntitlementItem {
  entitlement_id?: string;
  lookup_key?: string;
  product_identifier?: string | null;
  expires_at?: number | string | null;
  status?: string;
}

interface RcEntitlement {
  id?: string;
  project_id?: string;
  lookup_key?: string;
  state?: string;
}

interface RcApp {
  id?: string;
  project_id?: string;
  type?: string;
  play_store?: { package_name?: string | null; play_service_account_credentials_configured?: boolean };
  rc_billing?: { stripe_account_id?: string | null };
}

interface RcProduct {
  id?: string;
  app_id?: string;
  state?: string;
  store_identifier?: string;
  type?: string;
  one_time?: { is_consumable?: boolean } | null;
}

type RcProductAttachment = RcProduct | { product: RcProduct };

export interface RevenueCatClientOptions {
  projectId: string;
  secretKey: string;
  baseUrl?: string;
  fetchImpl?: FetchLike;
  lookupKeyByEntitlementId?: Record<string, string>;
}

const MAX_PAGES = 20;
const PAGE_LIMIT = 100;
const READINESS_TTL_MS = 60_000;
const PLAY_APP_ID = 'app3f13788948';
const WEB_APP_ID = 'app714b760e8a';
const PROJECT_ID = 'proja6953637';
const emptyReadiness = (): CheckoutReadyProductIds => ({ play: [], web: [] });

function nonempty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid RevenueCat v2 response');
  }
  return value as Record<string, unknown>;
}

function unwrapProduct(item: RcProductAttachment): RcProduct {
  return 'product' in item ? item.product : item;
}

interface ReadinessCacheEntry {
  expiresAt: number;
  value: CheckoutReadyProductIds;
  inFlight?: Promise<CheckoutReadyProductIds>;
}

export class RevenueCatClient {
  private readonly projectId: string;
  private readonly secretKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;
  private readonly lookupKeyByEntitlementId: Map<string, string>;
  private readonly readiness = new WeakMap<BookstoreCatalog, ReadinessCacheEntry>();

  constructor(opts: RevenueCatClientOptions) {
    this.projectId = opts.projectId;
    this.secretKey = opts.secretKey;
    this.baseUrl = (opts.baseUrl ?? 'https://api.revenuecat.com').replace(/\/$/, '');
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.lookupKeyByEntitlementId = new Map(Object.entries(opts.lookupKeyByEntitlementId ?? {}));
  }

  private async get(path: string, query = '', allowMissing = false): Promise<Record<string, unknown> | null> {
    const url = `${this.baseUrl}/v2/projects/${encodeURIComponent(this.projectId)}${path}${query}`;
    const res = await this.fetchImpl(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${this.secretKey}`, Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (allowMissing && res.status === 404) return null;
    if (!res.ok) throw new Error(`RevenueCat v2 read failed (${res.status})`);
    return record(await res.json());
  }

  // Pagination uses the last authenticated item ID as a cursor, never the provider's URL.
  private async list<T>(
    path: string,
    itemId: (item: T) => string | undefined,
    wrapper?: string,
    allowFirstMissing = false,
  ): Promise<T[]> {
    const items: T[] = [];
    const cursors = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const query = new URLSearchParams({ limit: String(PAGE_LIMIT) });
      if (cursor) query.set('starting_after', cursor);
      const body = await this.get(path, `?${query.toString()}`, allowFirstMissing && page === 0);
      if (!body) return items;
      const list = wrapper && body[wrapper] !== undefined ? record(body[wrapper]) : body;
      if (!Array.isArray(list.items)) throw new Error('Invalid RevenueCat v2 list');
      const pageItems = list.items as T[];
      items.push(...pageItems);
      const next = list.next_page ?? body.next_page;
      if (next === undefined || next === null) return items;
      if (!nonempty(next) || pageItems.length === 0) throw new Error('Invalid RevenueCat v2 pagination');
      cursor = itemId(pageItems[pageItems.length - 1]);
      if (!nonempty(cursor) || cursors.has(cursor)) throw new Error('RevenueCat v2 pagination loop');
      cursors.add(cursor);
    }
    throw new Error('RevenueCat v2 pagination limit exceeded');
  }

  private async lookupEntitlement(item: RcV2EntitlementItem): Promise<string> {
    if (nonempty(item.lookup_key)) return item.lookup_key;
    const id = item.entitlement_id;
    if (!nonempty(id)) throw new Error('RevenueCat v2 entitlement lacks identity');
    const cached = this.lookupKeyByEntitlementId.get(id);
    if (nonempty(cached)) return cached;
    const found = await this.get(`/entitlements/${encodeURIComponent(id)}`) as RcEntitlement;
    if (!found || found.id !== id || found.project_id !== this.projectId || !nonempty(found.lookup_key)) {
      throw new Error('RevenueCat v2 entitlement identity mismatch');
    }
    this.lookupKeyByEntitlementId.set(id, found.lookup_key);
    return found.lookup_key;
  }

  async getCustomerState(appUserId: string): Promise<RevenueCatCustomerState> {
    const items = await this.list<RcV2EntitlementItem>(
      `/customers/${encodeURIComponent(appUserId)}/active_entitlements`,
      (item) => item.entitlement_id,
      'active_entitlements',
      true,
    );
    const entitlements: RevenueCatCustomerEntitlement[] = [];
    for (const item of items) {
      const lookupKey = await this.lookupEntitlement(item);
      let expiresAt: string | null = null;
      if (item.expires_at !== null) {
        if (typeof item.expires_at !== 'number' && !nonempty(item.expires_at)) {
          throw new Error('RevenueCat v2 entitlement lacks expiration');
        }
        const timestamp = typeof item.expires_at === 'number' ? item.expires_at : Date.parse(item.expires_at);
        if (!Number.isFinite(timestamp)) throw new Error('Invalid RevenueCat v2 entitlement expiration');
        expiresAt = new Date(timestamp).toISOString();
      }
      const isActive = item.status ? item.status === 'active' : true;
      entitlements.push({ lookupKey, productId: item.product_identifier ?? null, expiresAt, isActive });
    }
    return { appUserId, entitlements, fetchedAt: new Date().toISOString() };
  }

  async checkoutReadyProductIds(catalog: BookstoreCatalog): Promise<CheckoutReadyProductIds> {
    if (this.projectId !== PROJECT_ID) return emptyReadiness();
    const now = Date.now();
    const cached = this.readiness.get(catalog);
    if (cached?.inFlight) return cached.inFlight;
    if (cached && cached.expiresAt > now) return cached.value;
    const entry: ReadinessCacheEntry = { expiresAt: 0, value: emptyReadiness() };
    entry.inFlight = this.loadCheckoutReadiness(catalog)
      .then((value) => Date.now() < now + READINESS_TTL_MS ? value : emptyReadiness())
      .catch(() => emptyReadiness())
      .then((value) => {
        entry.value = value;
        entry.expiresAt = now + READINESS_TTL_MS;
        entry.inFlight = undefined;
        return value;
      });
    this.readiness.set(catalog, entry);
    return entry.inFlight;
  }

  private async loadCheckoutReadiness(catalog: BookstoreCatalog): Promise<CheckoutReadyProductIds> {
    const [apps, projectEntitlements] = await Promise.all([
      this.list<RcApp>('/apps', (item) => item.id),
      this.list<RcEntitlement>('/entitlements', (item) => item.id),
    ]);
    const play = apps.find((item) => item.id === PLAY_APP_ID && item.project_id === this.projectId
      && item.type === 'play_store' && item.play_store?.package_name === 'mba.robin.helloword'
      && item.play_store?.play_service_account_credentials_configured === true);
    const web = apps.find((item) => item.id === WEB_APP_ID && item.project_id === this.projectId
      && item.type === 'rc_billing' && nonempty(item.rc_billing?.stripe_account_id));
    if (!play && !web) return emptyReadiness();

    const targets: Array<{ productId: string; keys: string[] }> = [];
    for (const edition of catalog.editions) {
      if (edition.access === 'paid' && nonempty(edition.productId) && nonempty(edition.entitlementKey)) {
        targets.push({ productId: edition.productId, keys: [edition.entitlementKey] });
      }
    }
    for (const bundle of catalog.bundles) {
      if (!nonempty(bundle.productId) || !nonempty(bundle.entitlementKey) || !bundle.editionIds.length) continue;
      const members = bundle.editionIds.map((id) => catalog.editions.find((edition) => edition.editionId === id));
      if (members.some((member) => !member || (member.access === 'paid' && !nonempty(member.entitlementKey)))) continue;
      const paidKeys = members.flatMap((member) => member?.access === 'paid' && nonempty(member.entitlementKey)
        ? [member.entitlementKey] : []);
      if (paidKeys.length) targets.push({ productId: bundle.productId, keys: [bundle.entitlementKey, ...paidKeys] });
    }

    const active = new Map<string, string>();
    for (const entitlement of projectEntitlements) {
      if (entitlement.project_id !== this.projectId || entitlement.state !== 'active'
        || !nonempty(entitlement.lookup_key) || !nonempty(entitlement.id)) continue;
      if (active.has(entitlement.lookup_key) && active.get(entitlement.lookup_key) !== entitlement.id) {
        throw new Error('Ambiguous RevenueCat entitlement identifier');
      }
      active.set(entitlement.lookup_key, entitlement.id);
    }

    const matchingTargets = targets.filter((target) => target.keys.every((key) => active.has(key)));
    const requiredKeys = [...new Set(matchingTargets.flatMap((target) => target.keys))];
    const attachments = new Map<string, RcProduct[]>();
    // Sequential requests are bounded by catalogue keys; pagination itself is bounded separately.
    for (const key of requiredKeys) {
      const id = active.get(key)!;
      const attached = await this.list<RcProductAttachment>(
        `/entitlements/${encodeURIComponent(id)}/products`, (item) => unwrapProduct(item).id,
      );
      attachments.set(key, attached.map(unwrapProduct));
    }

    function matchingIds(key: string, sku: string, appId: string): Set<string> {
      return new Set((attachments.get(key) ?? []).filter((product) =>
        nonempty(product.id) && product.app_id === appId && product.store_identifier === sku
        && product.state === 'active'
        && (product.type === 'one_time' || product.type === 'non_consumable')
        && product.one_time?.is_consumable === false,
      ).map((product) => product.id!));
    }

    const hasAllAttachments = (target: { productId: string; keys: string[] }, appId: string, sku: string): boolean => {
      const [first, ...rest] = target.keys.map((key) => matchingIds(key, sku, appId));
      return !!first && [...first].some((id) => rest.every((ids) => ids.has(id)));
    };

    return {
      play: play ? [...new Set(matchingTargets.filter((target) =>
        hasAllAttachments(target, PLAY_APP_ID, target.productId)).map((target) => target.productId))] : [],
      web: web ? [...new Set(matchingTargets.filter((target) =>
        hasAllAttachments(target, WEB_APP_ID, target.productId.replace(/-/g, '_'))).map((target) => target.productId))] : [],
    };
  }
}

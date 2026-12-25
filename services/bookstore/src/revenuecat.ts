import type { RevenueCatCustomerEntitlement, RevenueCatCustomerState } from './types.ts';

export type FetchLike = typeof fetch;

interface RcV2EntitlementItem {
  entitlement_id?: string;
  lookup_key?: string;
  product_identifier?: string | null;
  expires_at?: number | string | null;
  status?: string;
}

interface RcV2CustomerResponse {
  id?: string;
  active_entitlements?: {
    items?: RcV2EntitlementItem[];
  };
}

export interface RevenueCatClientOptions {
  projectId: string;
  secretKey: string;
  baseUrl?: string;
  fetchImpl?: FetchLike;
  lookupKeyByEntitlementId?: Record<string, string>;
}

export class RevenueCatClient {
  private readonly projectId: string;
  private readonly secretKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;
  private readonly lookupKeyByEntitlementId: Record<string, string>;

  constructor(opts: RevenueCatClientOptions) {
    this.projectId = opts.projectId;
    this.secretKey = opts.secretKey;
    this.baseUrl = (opts.baseUrl ?? 'https://api.revenuecat.com').replace(/\/$/, '');
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.lookupKeyByEntitlementId = opts.lookupKeyByEntitlementId ?? {};
  }

  async getCustomerState(appUserId: string): Promise<RevenueCatCustomerState> {
    const url = `${this.baseUrl}/v2/projects/${encodeURIComponent(this.projectId)}/customers/${encodeURIComponent(appUserId)}/active_entitlements`;
    const res = await this.fetchImpl(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        Accept: 'application/json',
      },
    });
    const nowIso = new Date().toISOString();
    if (res.status === 404) {
      return { appUserId, entitlements: [], fetchedAt: nowIso };
    }
    if (!res.ok) {
      throw new Error(`RevenueCat v2 active_entitlements failed (${res.status})`);
    }
    const body = (await res.json()) as RcV2CustomerResponse & { items?: RcV2EntitlementItem[] };
    const items = body.items ?? body.active_entitlements?.items ?? [];
    const entitlements: RevenueCatCustomerEntitlement[] = [];
    for (const item of items) {
      const lookupKey =
        item.lookup_key ??
        (item.entitlement_id ? this.lookupKeyByEntitlementId[item.entitlement_id] : undefined) ??
        item.entitlement_id;
      if (!lookupKey) continue;
      let expiresAt: string | null = null;
      if (typeof item.expires_at === 'number') {
        expiresAt = new Date(item.expires_at).toISOString();
      } else if (typeof item.expires_at === 'string' && item.expires_at) {
        expiresAt = item.expires_at;
      }
      const isActive = item.status ? item.status === 'active' : true;
      entitlements.push({
        lookupKey,
        productId: item.product_identifier ?? null,
        expiresAt,
        isActive,
      });
    }
    return { appUserId, entitlements, fetchedAt: nowIso };
  }
}

import type { RemoteEditionFetcher } from '../library/download.ts';
import type { PublishedEditionDescriptor, SignedEditionManifest } from '../library/types.ts';
import type { SignedOfflineLicense } from './license.ts';

export interface RemoteCatalogueEdition {
  editionId: string;
  workId: string;
  catalogueId: string;
  title: string;
  author: string;
  version: string;
  access: 'free' | 'paid';
  entitlementKey: string | null;
  productId: string | null;
  sha256: string;
  fullTextReviewedSha256?: string;
  fullTextAvailable?: boolean;
  byteLength: number;
  rightsReviewedAt: string;
  provenance: string;
  releasedAt: string;
}

export interface RemoteCatalogueBundle {
  bundleId: string;
  title: string;
  workIds: string[];
  editionIds: string[];
  entitlementKey: string;
  productId: string | null;
  description?: string;
}

export interface RemoteCatalogueResponse {
  schemaVersion: number;
  reviewedAt: string;
  editions: RemoteCatalogueEdition[];
  bundles: RemoteCatalogueBundle[];
  offers: Array<{
    offerId: string;
    kind: 'edition' | 'bundle' | 'subscription';
    targetId: string;
    entitlementKey: string;
    productId: string;
    channel: 'play' | 'web' | 'all';
  }>;
  /** Server-verified, channel-specific activation; absent means no checkout. */
  checkoutReadyProductIds?: { play: string[]; web: string[] };
  publicKeys?: {
    edition?: { keyId: string; algorithm: string; spkiBase64: string };
    license?: { keyId: string; algorithm: string; spkiBase64: string };
    ring?: Record<string, string>;
  };
}

export interface PlayVerifyResponse {
  subject: string;
  channel: 'play-anonymous';
  entitlements: string[];
  permanentEntitlements: string[];
  syncedAt: string;
  offlineLicense: SignedOfflineLicense;
  downloadToken: string;
}

export interface EntitlementSyncResponse {
  subject: string;
  channel: 'play-anonymous' | 'oidc';
  entitlements: string[];
  permanentEntitlements: string[];
  syncedAt: string;
  offlineLicense: SignedOfflineLicense;
}

/**
 * Merges live server catalogue editions with bundled launch metadata so newly
 * cleared books activate without an app update, while preserving the permanent
 * free-Haydock (C002) invariant and bundledIncluded flags.
 */
export function mergeRemoteEditions(
  bundled: readonly PublishedEditionDescriptor[],
  remote: readonly RemoteCatalogueEdition[] | null | undefined,
): PublishedEditionDescriptor[] {
  const byId = new Map<string, PublishedEditionDescriptor>();
  for (const ed of bundled) {
    byId.set(ed.editionId, { ...ed, fullTextAvailable: false, fullTextReviewedSha256: undefined });
  }
  for (const r of remote ?? []) {
    if (!r || typeof r.editionId !== 'string' || typeof r.workId !== 'string') continue;
    const isHaydock = r.catalogueId === 'C002';
    const prev = byId.get(r.editionId);
    byId.set(r.editionId, {
      editionId: r.editionId,
      workId: r.workId,
      catalogueId: r.catalogueId,
      title: r.title,
      author: r.author,
      version: r.version,
      access: isHaydock ? 'free' : r.access,
      entitlementKey: isHaydock ? null : r.entitlementKey,
      productId: isHaydock ? null : r.productId,
      rightsReviewed: true,
      rightsReviewedAt: r.rightsReviewedAt ?? prev?.rightsReviewedAt ?? null,
      provenance: r.provenance || prev?.provenance || '',
      bundledIncluded: prev?.bundledIncluded ?? false,
      sha256: r.sha256 || prev?.sha256 || null,
      fullTextReviewedSha256: r.fullTextReviewedSha256,
      fullTextAvailable: r.fullTextAvailable === true,
      byteLength: typeof r.byteLength === 'number' ? r.byteLength : (prev?.byteLength ?? null),
    });
  }
  return Array.from(byId.values());
}

export class BookstoreApi {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(baseUrl: string, fetchImpl: typeof fetch = fetch) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.fetchImpl = fetchImpl;
  }

  get configured(): boolean {
    return this.baseUrl.length > 0;
  }

  /** Fetches the live rights-cleared catalogue for zero-app-update book activation. */
  async fetchCatalogue(signal?: AbortSignal): Promise<RemoteCatalogueResponse> {
    if (!this.configured) throw new Error('Bookstore API URL is not configured');
    const res = await this.fetchImpl(`${this.baseUrl}/v1/catalogue`, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal,
    });
    if (!res.ok) throw new Error(`Catalogue request failed (${res.status})`);
    return (await res.json()) as RemoteCatalogueResponse;
  }

  /** D-v3-08: Zero-sign-in Anonymous Play verification via RevenueCat v2 on server. */
  async verifyAnonymousPlay(rcAppUserId: string): Promise<PlayVerifyResponse> {
    if (!this.configured) throw new Error('Bookstore API URL is not configured');
    const res = await this.fetchImpl(`${this.baseUrl}/v1/play/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ rcAppUserId }),
    });
    if (!res.ok) throw new Error(`Play entitlement verification failed (${res.status})`);
    return (await res.json()) as PlayVerifyResponse;
  }

  async syncEntitlements(bearerToken: string): Promise<EntitlementSyncResponse> {
    if (!this.configured) throw new Error('Bookstore API URL is not configured');
    const res = await this.fetchImpl(`${this.baseUrl}/v1/entitlements/sync`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bearerToken}`, accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Entitlement sync failed (${res.status})`);
    return (await res.json()) as EntitlementSyncResponse;
  }

  createEditionFetcher(bearerToken: string | null, signal?: AbortSignal): RemoteEditionFetcher {
    const headers: Record<string, string> = {};
    if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;

    return {
      fetchManifest: async (editionId: string): Promise<SignedEditionManifest> => {
        if (!this.configured) throw new Error('Bookstore API URL is not configured');
        const res = await this.fetchImpl(
          `${this.baseUrl}/v1/editions/${encodeURIComponent(editionId)}/manifest`,
          { headers: { ...headers, accept: 'application/json' }, signal },
        );
        if (!res.ok) throw new Error(`Manifest request failed (${res.status})`);
        return (await res.json()) as SignedEditionManifest;
      },
      fetchContentChunk: async (editionId: string, rangeStart: number, rangeEnd?: number) => {
        if (!this.configured) throw new Error('Bookstore API URL is not configured');
        const rangeHeader =
          rangeEnd !== undefined ? `bytes=${rangeStart}-${rangeEnd}` : `bytes=${rangeStart}-`;
        const res = await this.fetchImpl(
          `${this.baseUrl}/v1/editions/${encodeURIComponent(editionId)}/content`,
          { headers: { ...headers, Range: rangeHeader }, signal },
        );
        if (res.status !== 200 && res.status !== 206) {
          throw new Error(`Content download failed (${res.status})`);
        }
        const bytes = new Uint8Array(await res.arrayBuffer());
        const cr = res.headers.get('content-range');
        const totalMatch = cr ? /\/(\d+)$/.exec(cr) : null;
        const totalBytes = totalMatch ? Number(totalMatch[1]) : bytes.byteLength;
        return { bytes, status: res.status, totalBytes };
      },
    };
  }
}

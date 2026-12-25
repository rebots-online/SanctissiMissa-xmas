import { useEffect, useState } from 'react';
import type { RuntimeOfferPrice } from '../library/viewState.ts';
import { BookstoreApi, type RemoteCatalogueResponse } from './api.ts';
import {
  parsePublicKeysEnv,
  verifyOfflineLicenseSignature,
  type SignedOfflineLicense,
} from './license.ts';
import { PurchaseController, type CommerceChannel, type WebCheckoutAdapter } from './purchases.ts';

const LICENSE_STORAGE_KEY = 'sanctissimissa.offlineLicense.v1';

export interface EntitlementSnapshotState {
  channel: CommerceChannel;
  activeEntitlements: string[];
  permanentEntitlements: string[];
  offers: Record<string, RuntimeOfferPrice>;
  remoteCatalogue: RemoteCatalogueResponse | null;
  downloadToken: string | null;
  lastSyncedAt: string | null;
  statusMessage: string | null;
  busy: boolean;
}

export class EntitlementController {
  readonly api: BookstoreApi;
  readonly purchases: PurchaseController;
  readonly publicKeysByKeyId: Readonly<Record<string, string>>;
  private state: EntitlementSnapshotState;
  private listeners = new Set<() => void>();

  constructor(opts: {
    api: BookstoreApi;
    purchases: PurchaseController;
    publicKeysByKeyId?: Readonly<Record<string, string>>;
  }) {
    this.api = opts.api;
    this.purchases = opts.purchases;
    this.publicKeysByKeyId = opts.publicKeysByKeyId ?? {};
    this.state = {
      channel: opts.purchases.channel,
      activeEntitlements: [],
      permanentEntitlements: [],
      offers: {},
      remoteCatalogue: null,
      downloadToken: null,
      lastSyncedAt: null,
      statusMessage: null,
      busy: false,
    };
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  snapshot(): EntitlementSnapshotState {
    return {
      ...this.state,
      activeEntitlements: [...this.state.activeEntitlements],
      permanentEntitlements: [...this.state.permanentEntitlements],
      offers: { ...this.state.offers },
    };
  }

  private update(patch: Partial<EntitlementSnapshotState>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }

  /**
   * Fetches the live server catalogue (GET /v1/catalogue) when the Bookstore API
   * is configured. Never overrides build-pinned public signing keys.
   */
  async refreshCatalogue(signal?: AbortSignal): Promise<RemoteCatalogueResponse | null> {
    if (!this.api.configured) return null;
    try {
      const cat = await this.api.fetchCatalogue(signal);
      this.update({ remoteCatalogue: cat });
      return cat;
    } catch {
      return null;
    }
  }

  /**
   * Loads cached Ed25519 OfflineLicense on boot — only activates entitlements
   * if the cryptographic signature AND expiry check pass (fail-closed!).
   */
  async restoreOfflineLicense(now: Date = new Date()): Promise<boolean> {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(LICENSE_STORAGE_KEY);
    if (!raw) return false;
    try {
      const signed = JSON.parse(raw) as SignedOfflineLicense;
      const check = await verifyOfflineLicenseSignature(signed, this.publicKeysByKeyId, now);
      if (!check.valid) {
        this.update({ activeEntitlements: [], permanentEntitlements: [] });
        return false;
      }
      this.update({
        activeEntitlements: [...signed.payload.entitlements],
        permanentEntitlements: [...signed.payload.permanentEntitlements],
        lastSyncedAt: signed.payload.issuedAt,
      });
      return true;
    } catch {
      return false;
    }
  }

  async refreshOffers(productIds: string[]): Promise<void> {
    const offers = await this.purchases.loadOffers(productIds);
    this.update({ offers });
  }

  /**
   * Reconcile-before-grant: after a Play purchase or restore, verifies the
   * anonymous Play customer directly with the Bookstore server (which checks
   * RevenueCat v2), verifies the returned Ed25519 OfflineLicense locally, and
   * only THEN activates entitlements.
   *
   * Security: downloadToken stays strictly in JS memory (never localStorage).
   */
  async reconcileAnonymousPlay(rcAppUserId: string, now: Date = new Date()): Promise<boolean> {
    if (!this.api.configured) {
      this.update({ statusMessage: 'Bookstore verification service is not configured yet.' });
      return false;
    }
    const verified = await this.api.verifyAnonymousPlay(rcAppUserId);
    const check = await verifyOfflineLicenseSignature(
      verified.offlineLicense,
      this.publicKeysByKeyId,
      now,
    );
    if (!check.valid) {
      throw new Error(`Server offline license verification failed: ${check.reason ?? 'invalid'}`);
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(verified.offlineLicense));
    }
    this.update({
      activeEntitlements: [...verified.entitlements],
      permanentEntitlements: [...verified.permanentEntitlements],
      downloadToken: verified.downloadToken,
      lastSyncedAt: verified.syncedAt,
      statusMessage: null,
    });
    return true;
  }

  async purchaseAndReconcile(productId: string): Promise<boolean> {
    this.update({ busy: true, statusMessage: null });
    try {
      const res = await this.purchases.purchase(productId);
      if (res.cancelled) {
        this.update({ busy: false, statusMessage: 'Purchase cancelled.' });
        return false;
      }
      const ok = await this.reconcileAnonymousPlay(res.rcAppUserId);
      this.update({ busy: false });
      return ok;
    } catch (err) {
      this.update({ busy: false, statusMessage: (err as Error).message });
      return false;
    }
  }

  async restorePurchases(): Promise<boolean> {
    if (this.state.busy) return false;
    this.update({ busy: true, statusMessage: null });
    try {
      const res = await this.purchases.restore();
      const ok = await this.reconcileAnonymousPlay(res.rcAppUserId);
      this.update({
        busy: false,
        statusMessage: !ok ? this.state.statusMessage :
          this.state.activeEntitlements.length || this.state.permanentEntitlements.length
            ? 'Purchases restored from store.' : 'No active purchases found.',
      });
      return ok;
    } catch (err) {
      this.update({ busy: false, statusMessage: (err as Error).message });
      return false;
    }
  }
}

/**
 * Compile-time gated web checkout proxy.
 * When Vite builds with `VITE_COMMERCE_CHANNEL=play`, Rollup statically folds
 * `import.meta.env.VITE_COMMERCE_CHANNEL === 'web'` to `false` and completely
 * tree-shakes `web.ts` out of the bundle for Google Play Payments Policy compliance.
 */
function createCompileTimeWebAdapter(webApiKey: string | undefined): WebCheckoutAdapter | undefined {
  if (import.meta.env.VITE_COMMERCE_CHANNEL === 'web' && webApiKey?.trim()) {
    let adapterPromise: Promise<WebCheckoutAdapter> | null = null;
    const load = () => {
      if (!adapterPromise) {
        adapterPromise = import('./web.ts').then(
          ({ WebBillingAdapter }) => new WebBillingAdapter({ webApiKey }),
        );
      }
      return adapterPromise;
    };
    return {
      fetchOffers: async (ids) => (await load()).fetchOffers(ids),
      purchase: async (id) => (await load()).purchase(id),
      restore: async () => (await load()).restore(),
    };
  }
  return undefined;
}

let singleton: EntitlementController | null = null;

export function getEntitlementController(): EntitlementController {
  if (singleton) return singleton;
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const api = new BookstoreApi(env.VITE_BOOKSTORE_API_URL ?? '');
  const webApiKey = env.VITE_REVENUECAT_WEB_API_KEY;
  // Android uses the Google Play public SDK key. A Test Store or web
  // key must never configure the Play purchase or restore bridge.
  const playKey = env.VITE_REVENUECAT_ANDROID_API_KEY?.trim() || env.VITE_REVENUECAT_API_KEY?.trim();
  const purchases = new PurchaseController({
    channel: env.VITE_COMMERCE_CHANNEL,
    playApiKey: playKey?.startsWith('goog_') ? playKey : undefined,
    webApiKey,
    webAdapter: createCompileTimeWebAdapter(webApiKey),
  });
  const publicKeysByKeyId = parsePublicKeysEnv(env.VITE_BOOKSTORE_PUBLIC_KEYS_JSON);
  singleton = new EntitlementController({ api, purchases, publicKeysByKeyId });
  return singleton;
}

export function useEntitlements(controller: EntitlementController = getEntitlementController()) {
  const [snap, setSnap] = useState<EntitlementSnapshotState>(() => controller.snapshot());
  useEffect(() => {
    void controller.restoreOfflineLicense();
    return controller.subscribe(() => setSnap(controller.snapshot()));
  }, [controller]);
  return { state: snap, controller };
}

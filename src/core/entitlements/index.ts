import { hasFullTextProof } from '../library/catalogue.ts';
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
const VERIFY_REQUIRED = 'Payment could not be verified. Restore purchases before trying again.';

/** Delivery readiness is independent of catalogue rights or provider price. */
function readyEdition(edition: RemoteCatalogueResponse['editions'][number] | undefined): boolean {
  return Boolean(edition && edition.access === 'paid' && edition.entitlementKey &&
    edition.fullTextAvailable === true && hasFullTextProof(edition) &&
    Number.isSafeInteger(edition.byteLength) && edition.byteLength > 0);
}

interface PurchaseTarget {
  entitlementKey: string;
  editionEntitlementKeys: string[];
}

function purchaseTarget(catalogue: RemoteCatalogueResponse, productId: string): PurchaseTarget | null {
  const edition = catalogue.editions.find((entry) => entry.productId === productId);
  if (edition && readyEdition(edition) && edition.entitlementKey) {
    return { entitlementKey: edition.entitlementKey, editionEntitlementKeys: [edition.entitlementKey] };
  }
  const bundle = catalogue.bundles.find((entry) => entry.productId === productId);
  if (!bundle || !bundle.entitlementKey || !bundle.editionIds.length) return null;
  const members = bundle.editionIds.map((id) => catalogue.editions.find((entry) => entry.editionId === id));
  if (!members.every(readyEdition)) return null;
  return {
    entitlementKey: bundle.entitlementKey,
    editionEntitlementKeys: members.map((entry) => entry!.entitlementKey!),
  };
}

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
  private offerRefresh = 0;
  private unresolvedPurchases: Record<string, string> = Object.create(null);

  private get pendingStorageKey(): string {
    return 'sanctissimissa.unresolvedPurchases.v1.' + this.purchases.channel;
  }

  private readPendingPurchases(): Record<string, string> {
    if (typeof localStorage === 'undefined') throw new Error('Durable purchase storage is unavailable.');
    const raw = localStorage.getItem(this.pendingStorageKey);
    if (!raw) return Object.create(null);
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Stored purchase verification state is invalid.');
    }
    const out = Object.create(null) as Record<string, string>;
    for (const [productId, key] of Object.entries(parsed)) {
      if (!productId || typeof key !== 'string' || !key) {
        throw new Error('Stored purchase verification state is invalid.');
      }
      out[productId] = key;
    }
    return out;
  }

  private savePendingPurchases(pending: Record<string, string>): void {
    const encoded = JSON.stringify(pending);
    localStorage.setItem(this.pendingStorageKey, encoded);
    if (localStorage.getItem(this.pendingStorageKey) !== encoded) {
      throw new Error('Could not persist purchase verification state.');
    }
    this.unresolvedPurchases = pending;
  }

  isPurchaseBlocked(productId: string): boolean {
    try {
      this.unresolvedPurchases = this.readPendingPurchases();
    } catch {
      return true; // Without durable verification state, do not initiate a charge.
    }
    return Object.hasOwn(this.unresolvedPurchases, productId);
  }

  private clearPendingProduct(productId: string): void {
    const pending = this.readPendingPurchases();
    delete pending[productId];
    this.savePendingPurchases(pending);
  }

  private get ownedEntitlementKeys(): Set<string> {
    return new Set([...this.state.activeEntitlements, ...this.state.permanentEntitlements]);
  }

  private alreadyOwns(target: PurchaseTarget): boolean {
    const owned = this.ownedEntitlementKeys;
    return owned.has(target.entitlementKey) || owned.has('study_library_all') ||
      target.editionEntitlementKeys.every((key) => owned.has(key));
  }

  private catalogueHasPinnedKeys(catalogue: RemoteCatalogueResponse): boolean {
    const edition = catalogue.publicKeys?.edition;
    const license = catalogue.publicKeys?.license;
    const pinned = (key: typeof edition): boolean => Boolean(key && key.algorithm === 'Ed25519' &&
      key.keyId && key.spkiBase64 && this.publicKeysByKeyId[key.keyId] === key.spkiBase64);
    return Array.isArray(catalogue.editions) && Array.isArray(catalogue.bundles) &&
      pinned(edition) && pinned(license);
  }

  private hasDeliveryEntitlement(target: PurchaseTarget): boolean {
    const owned = this.ownedEntitlementKeys;
    return owned.has(target.entitlementKey) && (owned.has('study_library_all') ||
      target.editionEntitlementKeys.every((key) => owned.has(key)));
  }

  private serverReadyForCheckout(catalogue: RemoteCatalogueResponse, productId: string): boolean {
    const channel = this.purchases.channel;
    if (channel !== 'play' && channel !== 'web') return false;
    const ready = catalogue.checkoutReadyProductIds?.[channel];
    return Array.isArray(ready) && ready.includes(productId);
  }

  /** UI and checkout use the same required delivery metadata and pinned keys. */
  hasReadyPurchaseTarget(productId: string, expectedEntitlementKey: string): boolean {
    const catalogue = this.state.remoteCatalogue;
    if (!this.canPurchase || !catalogue || !this.catalogueHasPinnedKeys(catalogue)) return false;
    return this.serverReadyForCheckout(catalogue, productId) &&
      purchaseTarget(catalogue, productId)?.entitlementKey === expectedEntitlementKey;
  }

  canPurchaseProduct(productId: string, expectedEntitlementKey: string): boolean {
    if (!this.hasReadyPurchaseTarget(productId, expectedEntitlementKey) ||
        !this.state.offers[productId]?.priceString.trim() || this.isPurchaseBlocked(productId)) return false;
    const target = purchaseTarget(this.state.remoteCatalogue!, productId);
    return Boolean(target && !this.alreadyOwns(target));
  }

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
      if (!signal?.aborted) this.update({ remoteCatalogue: null, statusMessage: 'Bookstore delivery service is unavailable right now.' });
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
    const refresh = ++this.offerRefresh;
    try {
      const offers = await this.purchases.loadOffers(productIds);
      if (refresh === this.offerRefresh) this.update({ offers });
    } catch (err) {
      if (refresh === this.offerRefresh) {
        this.update({ offers: {}, statusMessage: 'Store prices unavailable: ' + (err as Error).message });
      }
    }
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
    const payload = verified.offlineLicense.payload;
    if (verified.subject !== 'play:' + rcAppUserId || verified.channel !== 'play-anonymous' ||
        payload.subject !== verified.subject || payload.channel !== verified.channel ||
        payload.schemaVersion !== 1 || !Array.isArray(payload.entitlements) ||
        !Array.isArray(payload.permanentEntitlements) ||
        !payload.entitlements.every((key) => typeof key === 'string') ||
        !payload.permanentEntitlements.every((key) => typeof key === 'string') ||
        typeof verified.downloadToken !== 'string' || !verified.downloadToken.trim()) {
      throw new Error('Server purchase verification did not match the customer or delivery contract.');
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(verified.offlineLicense));
    }
    this.update({
      activeEntitlements: [...payload.entitlements],
      permanentEntitlements: [...payload.permanentEntitlements],
      downloadToken: verified.downloadToken,
      lastSyncedAt: payload.issuedAt,
      statusMessage: null,
    });
    return true;
  }

  /**
   * Purchase guard: a charge is only possible when the commerce channel is
   * active, the Bookstore API URL is configured and at least one Ed25519
   * verification key is present (fail-closed — no key, no purchase).
   */
  get canPurchase(): boolean {
    return (this.purchases.allowsWebCheckout || this.purchases.allowsPlayBilling) &&
      this.api.configured && Object.keys(this.publicKeysByKeyId).length > 0;
  }

  /** Never use a stale cached reachability result to authorize a new charge. */
  async canPurchaseNow(_now = Date.now()): Promise<boolean> {
    if (!this.canPurchase) return false;
    try {
      return this.catalogueHasPinnedKeys(await this.api.fetchCatalogue());
    } catch {
      return false;
    }
  }

  async purchaseAndReconcile(productId: string, expectedEntitlementKey?: string): Promise<boolean> {
    if (this.state.busy) return false;
    // Acquire synchronously, before catalogue/network checks or the store SDK.
    this.update({ busy: true, statusMessage: null });
    let storeStarted = false;
    try {
      const displayedPrice = this.state.offers[productId]?.priceString.trim();
      if (!this.canPurchase || !displayedPrice) {
        throw new Error('Purchase verification or the live store price is unavailable right now.');
      }
      const catalogue = await this.api.fetchCatalogue();
      if (!this.catalogueHasPinnedKeys(catalogue)) {
        throw new Error('Bookstore delivery verification keys are not confirmed in this build.');
      }
      const target = purchaseTarget(catalogue, productId);
      if (!this.serverReadyForCheckout(catalogue, productId) || !target || (expectedEntitlementKey !== undefined && target.entitlementKey !== expectedEntitlementKey)) {
        throw new Error('This reading is not ready for verified delivery. No payment was started.');
      }
      if (this.alreadyOwns(target)) {
        this.update({ statusMessage: 'You already own this reading. Ownership remains recorded; download the complete edition when available.' });
        return false;
      }
      if (this.state.offers[productId]?.priceString.trim() !== displayedPrice) {
        throw new Error('The store price changed. Review the updated price before purchasing.');
      }
      // Persist the uncertain transaction BEFORE entering the store. This also
      // protects against app restart or navigation while checkout is unresolved.
      const pending = this.readPendingPurchases();
      if (Object.hasOwn(pending, productId)) {
        this.update({ statusMessage: VERIFY_REQUIRED });
        return false;
      }
      pending[productId] = target.entitlementKey;
      this.savePendingPurchases(pending);
      storeStarted = true;

      const res = await this.purchases.purchase(productId, displayedPrice);
      if (res.cancelled && !res.pending) {
        this.clearPendingProduct(productId);
        this.update({ statusMessage: 'Purchase cancelled.' });
        return false;
      }
      if (res.pending) {
        this.update({ statusMessage: 'Purchase is pending with the store. Restore purchases after payment completes.' });
        return false;
      }
      const verified = await this.reconcileAnonymousPlay(res.rcAppUserId);
      if (!verified || !this.hasDeliveryEntitlement(target)) {
        this.update({ statusMessage: VERIFY_REQUIRED });
        return false;
      }
      this.clearPendingProduct(productId);
      this.update({ statusMessage: 'Purchase verified. Your ownership is recorded; download is available when the complete edition remains verified.' });
      return true;
    } catch (err) {
      // A store error is not proof that payment failed. Retain the durable
      // lock and direct the user to reconciliation rather than a second charge.
      this.update({ statusMessage: storeStarted ? VERIFY_REQUIRED : (err as Error).message });
      return false;
    } finally {
      this.update({ busy: false });
    }
  }

  async restorePurchases(): Promise<boolean> {
    if (!this.canPurchase || this.state.busy) return false;
    this.update({ busy: true, statusMessage: null });
    try {
      const res = await this.purchases.restore();
      const ok = await this.reconcileAnonymousPlay(res.rcAppUserId);
      if (!ok) return false;
      const pending = this.readPendingPurchases();
      const owned = this.ownedEntitlementKeys;
      // Bundles must supply each member's signed delivery entitlement as well
      // as the expected bundle key; the download API requires the member key.
      if (Object.keys(pending).length) {
        const catalogue = await this.api.fetchCatalogue();
        if (this.catalogueHasPinnedKeys(catalogue)) {
          for (const [productId, key] of Object.entries(pending)) {
            const target = purchaseTarget(catalogue, productId);
            if (target?.entitlementKey === key && this.hasDeliveryEntitlement(target)) delete pending[productId];
          }
        }
      }
      this.savePendingPurchases(pending);
      this.update({
        statusMessage: Object.keys(pending).length ? VERIFY_REQUIRED :
          owned.size ? 'Purchases restored from store.' : 'No active purchases found.',
      });
      return Object.keys(pending).length === 0;
    } catch (err) {
      this.update({ statusMessage: 'Restore could not verify purchase: ' + (err as Error).message });
      return false;
    } finally {
      this.update({ busy: false });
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
      purchase: async (id, price) => (await load()).purchase(id, price),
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
  const configuredWebKey = env.VITE_REVENUECAT_WEB_API_KEY?.trim();
  const webApiKey = configuredWebKey?.startsWith('rcb_') ? configuredWebKey : undefined;
  // Android uses the Google Play public SDK key. A Test Store or web
  // key must never configure the Play purchase or restore bridge.
  const playKey = env.VITE_REVENUECAT_ANDROID_API_KEY?.trim();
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

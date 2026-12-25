import type { AuthPrincipal, BookstoreCatalog, EntitlementGrant, RevenueCatCustomerState } from './types.ts';
import type { BookstoreRepository, EntitlementSnapshot } from './repository.ts';

export interface CheckoutReadyProductIds {
  play: string[];
  web: string[];
}

export interface RevenueCatReader {
  getCustomerState(appUserId: string): Promise<RevenueCatCustomerState>;
  checkoutReadyProductIds?(catalog: BookstoreCatalog): Promise<CheckoutReadyProductIds>;
}

export class EntitlementSyncBridge {
  private readonly repo: BookstoreRepository;
  private readonly rc: RevenueCatReader;
  private readonly pendingByRcUser = new Map<string, Promise<EntitlementSnapshot>>();

  constructor(repo: BookstoreRepository, rc: RevenueCatReader) {
    this.repo = repo;
    this.rc = rc;
  }

  /**
   * Fetches authoritative active entitlements from RevenueCat v2 and reconciles
   * them into the SQLite ledger. Permanent entitlements (`expiresAt === null`)
   * stay intact independently of subscription expiry/revocation.
   */
  async syncPrincipal(principal: AuthPrincipal, reason: string): Promise<EntitlementSnapshot> {
    const identity = principal.rcAppUserId;
    const preceding = this.pendingByRcUser.get(identity);
    // A failed read must not poison subsequent reconciliation for this identity.
    // Each call waits for its predecessor's commit/failure, then reads afresh.
    const current = (preceding ? preceding.catch(() => undefined) : Promise.resolve())
      .then(() => this.reconcilePrincipal(principal, reason));
    this.pendingByRcUser.set(identity, current);
    try {
      return await current;
    } finally {
      if (this.pendingByRcUser.get(identity) === current) {
        this.pendingByRcUser.delete(identity);
      }
    }
  }

  private async reconcilePrincipal(principal: AuthPrincipal, reason: string): Promise<EntitlementSnapshot> {
    const state = await this.rc.getCustomerState(principal.rcAppUserId);
    const nowIso = state.fetchedAt || new Date().toISOString();
    this.repo.upsertAccount(principal, nowIso);

    const grants: EntitlementGrant[] = state.entitlements
      .filter((e) => e.isActive)
      .map((e) => ({
        lookupKey: e.lookupKey,
        source: 'revenuecat',
        productId: e.productId,
        permanent: e.expiresAt === null,
        expiresAt: e.expiresAt,
        updatedAt: nowIso,
      }));

    return this.repo.replaceSourceGrants(principal.accountId, 'revenuecat', grants, reason, nowIso);
  }
}

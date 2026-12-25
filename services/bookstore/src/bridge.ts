import type { AuthPrincipal, EntitlementGrant, RevenueCatCustomerState } from './types.ts';
import type { BookstoreRepository, EntitlementSnapshot } from './repository.ts';

export interface RevenueCatReader {
  getCustomerState(appUserId: string): Promise<RevenueCatCustomerState>;
}

export class EntitlementSyncBridge {
  private readonly repo: BookstoreRepository;
  private readonly rc: RevenueCatReader;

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

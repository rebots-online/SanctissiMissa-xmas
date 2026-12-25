export type AccessTier = 'free' | 'paid';

export interface PublishedEditionRecord {
  editionId: string;
  workId: string;
  catalogueId: string;
  title: string;
  author: string;
  version: string;
  access: AccessTier;
  entitlementKey: string | null;
  productId: string | null;
  packageFile: string;
  sha256: string;
  /** Separate editorial completeness approval bound to the exact package bytes. */
  fullTextReviewedSha256?: string;
  byteLength: number;
  rightsReviewedAt: string;
  provenance: string;
  releasedAt: string;
}

export interface PublishedBundleRecord {
  bundleId: string;
  title: string;
  workIds: string[];
  editionIds: string[];
  entitlementKey: string;
  productId: string | null;
}

export interface PublishedOfferRecord {
  offerId: string;
  kind: 'edition' | 'bundle' | 'subscription';
  targetId: string;
  entitlementKey: string;
  productId: string;
  channel: 'play' | 'web' | 'all';
}

export interface BookstoreCatalog {
  schemaVersion: number;
  reviewedAt: string;
  editions: PublishedEditionRecord[];
  bundles: PublishedBundleRecord[];
  offers: PublishedOfferRecord[];
}

export interface EntitlementGrant {
  lookupKey: string;
  source: 'revenuecat' | 'grant' | 'bundle';
  productId: string | null;
  permanent: boolean;
  expiresAt: string | null;
  updatedAt: string;
}

export interface OfflineLicensePayload {
  schemaVersion: 1;
  subject: string;
  channel: 'play-anonymous' | 'oidc';
  keyId: string;
  issuedAt: string;
  expiresAt: string;
  entitlements: string[];
  permanentEntitlements: string[];
}

export interface SignedOfflineLicense {
  payload: OfflineLicensePayload;
  signature: string;
}

export interface EditionManifestPayload {
  schemaVersion: 1;
  editionId: string;
  workId: string;
  catalogueId: string;
  title: string;
  version: string;
  sha256: string;
  fullTextReviewedSha256?: string;
  byteLength: number;
  access: AccessTier;
  entitlementKey: string | null;
  keyId: string;
  signedAt: string;
}

export interface SignedEditionManifest {
  payload: EditionManifestPayload;
  signature: string;
}

export interface AuthPrincipal {
  accountId: string;
  subject: string;
  rcAppUserId: string;
  channel: 'play-anonymous' | 'oidc';
}

export interface RevenueCatCustomerEntitlement {
  lookupKey: string;
  productId: string | null;
  expiresAt: string | null;
  isActive: boolean;
  store?: string;
}

export interface RevenueCatCustomerState {
  appUserId: string;
  entitlements: RevenueCatCustomerEntitlement[];
  fetchedAt: string;
}

export interface RevenueCatWebhookEvent {
  id: string;
  type: string;
  app_user_id: string;
  original_app_user_id?: string;
  product_id?: string;
  entitlement_ids?: string[];
  expiration_at_ms?: number | null;
  event_timestamp_ms?: number;
}

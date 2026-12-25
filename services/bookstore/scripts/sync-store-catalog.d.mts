export interface FullCostPlusWorksheet {
  grossUsd: number;
  playFeeSmallBiz: number;
  playFeeStandard: number;
  rcAllowance: number;
  infraReserve: number;
  netSmallBiz: number;
  netStandard: number;
}

export interface StoreSyncProduct {
  storeIdentifier: string;
  kind: 'non_consumable';
  title: string;
  description: string;
  entitlementLookupKeys: string[];
  suggestedUsd: number;
  worksheet: FullCostPlusWorksheet;
}

export interface StoreSyncPlan {
  namespace: string;
  entitlements: Array<{ lookupKey: string; displayName: string }>;
  products: StoreSyncProduct[];
  offersCount: number;
}

export function computeFullCostPlusWorksheet(
  grossUsd: number,
  opts?: { rcFeeRate?: number; infraReserveUsd?: number },
): FullCostPlusWorksheet;

export function buildStoreSyncPlan(repoRoot?: string): StoreSyncPlan;
export function formatPlayProductsCsv(plan: StoreSyncPlan): string;
export function applyRevenueCatSync(
  plan: StoreSyncPlan,
  opts: { projectId?: string; secretKey?: string; appId?: string; baseUrl?: string },
): Promise<{
  createdEntitlements: number;
  skippedEntitlements: number;
  createdProducts: number;
  skippedProducts: number;
}>;

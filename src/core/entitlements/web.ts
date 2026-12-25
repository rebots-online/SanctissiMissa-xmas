import { ErrorCode, Purchases, PurchasesError, type Package } from '@revenuecat/purchases-js';
import type { RuntimeOfferPrice } from '../library/viewState.ts';
import type { WebCheckoutAdapter } from './purchases.ts';

const WEB_CUSTOMER_KEY = 'sanctissimissa.webCustomerId.v1';

function readOrCreateWebCustomerId(): string {
  if (typeof localStorage === 'undefined') {
    throw new Error('Web Billing requires durable browser storage to restore purchases.');
  }
  const existing = localStorage.getItem(WEB_CUSTOMER_KEY);
  if (existing && /^web_[0-9a-f]{24}$/.test(existing) && existing !== 'web_000000000000000000000000') {
    return existing;
  }
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('Web Billing requires secure random generation.');
  }
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const id = 'web_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  if (id === 'web_000000000000000000000000') {
    throw new Error('Web Billing could not generate a secure customer identifier.');
  }
  localStorage.setItem(WEB_CUSTOMER_KEY, id);
  if (localStorage.getItem(WEB_CUSTOMER_KEY) !== id) {
    throw new Error('Web Billing could not persist the customer identifier.');
  }
  return id;
}

// Web Billing (Stripe-backed) product ids use underscores in place of hyphens
// (ARCHITECTURE.md §L.19). Match each requested canonical app id exactly.
const toWebStoreId = (productId: string): string => productId.replace(/-/g, '_');

export interface WebBillingConfig {
  webApiKey: string;
}

/**
 * Non-Play Web/Desktop billing adapter. Imported exclusively through the
 * compile-time web channel guard; the SDK itself is never imported by Play.
 */
export class WebBillingAdapter implements WebCheckoutAdapter {
  private readonly webApiKey: string;
  private sdk: Purchases | null = null;
  private customerId: string | null = null;
  private packages = new Map<string, Package>();

  constructor(cfg: WebBillingConfig) {
    this.webApiKey = cfg.webApiKey.trim();
  }

  private configure(): { sdk: Purchases; customerId: string } {
    if (!this.webApiKey.startsWith('rcb_')) {
      throw new Error('Web Billing public SDK key is not configured.');
    }
    const customerId = readOrCreateWebCustomerId();
    // Keep this adapter bound to the original persisted ID. Never silently
    // switch accounts while displaying cached packages or during checkout.
    if (this.customerId !== null && this.customerId !== customerId) {
      throw new Error('Web Billing customer identity changed. Reopen the app before purchasing.');
    }
    if (!this.sdk) {
      this.sdk = Purchases.configure({ apiKey: this.webApiKey, appUserId: customerId });
      this.customerId = customerId;
    }
    return { sdk: this.sdk, customerId };
  }

  async fetchOffers(productIds: string[]): Promise<RuntimeOfferPrice[]> {
    if (!this.webApiKey || productIds.length === 0) return [];
    const { sdk } = this.configure();
    // Clear previously displayed packages if the refresh fails.
    this.packages.clear();
    const available = (await sdk.getOfferings()).all.bookstore?.availablePackages ?? [];
    const out: RuntimeOfferPrice[] = [];
    for (const productId of new Set(productIds)) {
      const pkg = available.find((entry) => entry.product.identifier === toWebStoreId(productId));
      const priceString = pkg?.product.price.formattedPrice.trim();
      if (!pkg || !priceString) continue;
      this.packages.set(productId, pkg);
      out.push({ productId, priceString });
    }
    return out;
  }

  async purchase(productId: string, expectedPriceString?: string): Promise<{ customerId: string; cancelled: boolean; pending: boolean }> {
    const { sdk, customerId } = this.configure();
    const pkg = this.packages.get(productId);
    if (!pkg) {
      throw new Error('This product is no longer available at the displayed store price. Reopen the bookstore.');
    }
    if (expectedPriceString && pkg.product.price.formattedPrice.trim() !== expectedPriceString) {
      throw new Error('The store price changed. Review the updated price before purchasing.');
    }
    try {
      // This opens the SDK's real checkout and resolves only after the
      // provider reports completion. The controller must independently verify.
      await sdk.purchase({ rcPackage: pkg });
      return { customerId, cancelled: false, pending: false };
    } catch (err) {
      if (err instanceof PurchasesError && err.errorCode === ErrorCode.UserCancelledError) {
        return { customerId, cancelled: true, pending: false };
      }
      if (err instanceof PurchasesError && err.errorCode === ErrorCode.PaymentPendingError) {
        return { customerId, cancelled: false, pending: true };
      }
      throw err;
    }
  }

  async restore(): Promise<{ customerId: string }> {
    const { sdk, customerId } = this.configure();
    await sdk.getCustomerInfo();
    return { customerId };
  }
}

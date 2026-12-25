import type { RuntimeOfferPrice } from '../library/viewState.ts';
import type { WebCheckoutAdapter } from './purchases.ts';

const WEB_CUSTOMER_KEY = 'sanctissimissa.webCustomerId.v1';

function readOrCreateWebCustomerId(): string {
  if (typeof localStorage !== 'undefined') {
    const existing = localStorage.getItem(WEB_CUSTOMER_KEY);
    if (existing && existing.length >= 8) return existing;
  }
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const id = `web_${hex || Date.now().toString(16)}`;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(WEB_CUSTOMER_KEY, id);
  }
  return id;
}

export interface WebBillingConfig {
  webApiKey: string;
  offeringsBaseUrl?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Non-Play Web/Desktop billing adapter (ACC-7).
 * Strictly isolated in its own module and ONLY imported behind the compile-time
 * `import.meta.env.VITE_COMMERCE_CHANNEL === 'web'` guard so Vite completely
 * tree-shakes this module out of Google Play builds.
 */
export class WebBillingAdapter implements WebCheckoutAdapter {
  private readonly webApiKey: string;
  private readonly offeringsBaseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(cfg: WebBillingConfig) {
    this.webApiKey = cfg.webApiKey.trim();
    this.offeringsBaseUrl = (cfg.offeringsBaseUrl ?? 'https://api.revenuecat.com/v1').replace(/\/$/, '');
    this.fetchImpl = cfg.fetchImpl ?? fetch;
  }

  async fetchOffers(productIds: string[]): Promise<RuntimeOfferPrice[]> {
    if (!this.webApiKey || productIds.length === 0) return [];
    const customerId = readOrCreateWebCustomerId();
    const res = await this.fetchImpl(
      `${this.offeringsBaseUrl}/subscribers/${encodeURIComponent(customerId)}/offerings`,
      {
        headers: {
          Authorization: `Bearer ${this.webApiKey}`,
          Accept: 'application/json',
        },
      },
    );
    if (!res.ok) return [];
    const body = (await res.json()) as {
      offerings?: Array<{
        packages?: Array<{
          platform_product_identifier?: string;
          price_string?: string;
        }>;
      }>;
    };
    const want = new Set(productIds);
    const out: RuntimeOfferPrice[] = [];
    for (const offering of body.offerings ?? []) {
      for (const pkg of offering.packages ?? []) {
        const pid = pkg.platform_product_identifier;
        const price = pkg.price_string?.trim();
        if (pid && price && want.has(pid)) {
          out.push({ productId: pid, priceString: price });
        }
      }
    }
    return out;
  }

  async purchase(productId: string): Promise<{ customerId: string; cancelled: boolean }> {
    if (!this.webApiKey) {
      throw new Error('Web billing key is not configured');
    }
    const customerId = readOrCreateWebCustomerId();
    const res = await this.fetchImpl(`${this.offeringsBaseUrl}/web_checkout/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.webApiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ app_user_id: customerId, product_id: productId }),
    });
    if (res.status === 499) {
      return { customerId, cancelled: true };
    }
    if (!res.ok) {
      throw new Error(`Web checkout session failed (${res.status})`);
    }
    return { customerId, cancelled: false };
  }

  async restore(): Promise<{ customerId: string }> {
    return { customerId: readOrCreateWebCustomerId() };
  }
}

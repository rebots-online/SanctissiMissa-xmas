import type { RuntimeOfferPrice } from '../library/viewState.ts';
import { PlayPurchaseAdapter, type PlayOffer } from './play.ts';

export type CommerceChannel = 'play' | 'web' | 'disabled';

export interface WebCheckoutAdapter {
  fetchOffers(productIds: string[]): Promise<RuntimeOfferPrice[]>;
  purchase(productId: string, expectedPriceString?: string): Promise<{ customerId: string; cancelled: boolean; pending: boolean }>;
  restore(): Promise<{ customerId: string }>;
}

export interface PurchaseControllerConfig {
  channel: string | undefined;
  playApiKey: string | undefined;
  webApiKey: string | undefined;
  playAdapter?: PlayPurchaseAdapter;
  webAdapter?: WebCheckoutAdapter;
}

/**
 * Compile-time commerce channel gate (Play Payments Policy compliance):
 *  - `play`: Google Play Billing ONLY. Web checkout / Stripe paths are strictly
 *    excluded so the Play AAB never contains or invokes external web billing.
 *  - `web`:  Optional non-Play web checkout adapter (when explicitly configured).
 *  - anything else / missing keys: fails closed (`disabled`), zero fabricated prices.
 */
export function resolveCommerceChannel(cfg: Pick<PurchaseControllerConfig, 'channel' | 'playApiKey' | 'webApiKey'>): CommerceChannel {
  const raw = (cfg.channel ?? '').trim().toLowerCase();
  if (raw === 'play') {
    return cfg.playApiKey?.trim() ? 'play' : 'disabled';
  }
  if (raw === 'web') {
    return cfg.webApiKey?.trim() ? 'web' : 'disabled';
  }
  return 'disabled';
}

export class PurchaseController {
  readonly channel: CommerceChannel;
  private readonly play: PlayPurchaseAdapter | null;
  private readonly web: WebCheckoutAdapter | null;

  constructor(cfg: PurchaseControllerConfig) {
    this.channel = resolveCommerceChannel(cfg);
    if (this.channel === 'play') {
      this.play = cfg.playAdapter ?? new PlayPurchaseAdapter(cfg.playApiKey ?? '');
      this.web = null; // Strictly excluded on Play channel
    } else if (this.channel === 'web') {
      this.play = null;
      this.web = cfg.webAdapter ?? null;
    } else {
      this.play = null;
      this.web = null;
    }
  }

  get allowsWebCheckout(): boolean {
    return this.channel === 'web' && this.web !== null;
  }

  get allowsPlayBilling(): boolean {
    return this.channel === 'play' && this.play !== null;
  }

  async loadOffers(productIds: string[]): Promise<Record<string, RuntimeOfferPrice>> {
    const out: Record<string, RuntimeOfferPrice> = {};
    if (this.channel === 'play' && this.play) {
      const offers: PlayOffer[] = await this.play.fetchOffers(productIds);
      for (const o of offers) {
        if (o.priceString.trim()) {
          out[o.productId] = { productId: o.productId, priceString: o.priceString };
        }
      }
      return out;
    }
    if (this.channel === 'web' && this.web) {
      const offers = await this.web.fetchOffers(productIds);
      for (const o of offers) {
        if (o.priceString.trim()) out[o.productId] = o;
      }
      return out;
    }
    return out;
  }

  async purchase(productId: string, expectedPriceString?: string): Promise<{ rcAppUserId: string; cancelled: boolean; pending: boolean }> {
    if (this.channel === 'play' && this.play) {
      const res = await this.play.purchase(productId);
      if (res.productId !== productId) throw new Error('Google Play returned a different product identifier.');
      return { rcAppUserId: res.rcAppUserId, cancelled: res.cancelled, pending: res.pending };
    }
    if (this.channel === 'web' && this.web) {
      const res = await this.web.purchase(productId, expectedPriceString);
      return { rcAppUserId: res.customerId, cancelled: res.cancelled, pending: res.pending };
    }
    throw new Error('Purchases are not active on this channel yet');
  }

  async restore(): Promise<{ rcAppUserId: string }> {
    if (this.channel === 'play' && this.play) {
      const res = await this.play.restore();
      return { rcAppUserId: res.rcAppUserId };
    }
    if (this.channel === 'web' && this.web) {
      const res = await this.web.restore();
      return { rcAppUserId: res.customerId };
    }
    throw new Error('Purchase restoration is unavailable on this channel');
  }
}

import { isTauri } from '../data/loadCorpus.ts';

export interface PlayOffer {
  productId: string;
  title: string;
  priceString: string;
  currencyCode: string;
  productType: 'inapp' | 'subs';
}

export interface PlayPurchaseResult {
  rcAppUserId: string;
  productId: string;
  activeEntitlements: string[];
  cancelled: boolean;
  pending: boolean;
}

export interface PlayRestoreResult {
  rcAppUserId: string;
  activeEntitlements: string[];
}

export interface PlayBridgeInvoker {
  invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T>;
}

async function defaultInvoker(): Promise<PlayBridgeInvoker | null> {
  if (!isTauri()) return null;
  const mod = await import('@tauri-apps/api/core');
  return { invoke: mod.invoke };
}

/**
 * Anonymous Play Billing adapter wrapping the native Tauri/Android CommercePlugin
 * (RevenueCat Android SDK >= 7.11.0). Never asks the user to create or sign into
 * an app account — Google Play manages anonymous purchase identity and restore.
 */
export class PlayPurchaseAdapter {
  private readonly apiKey: string;
  private readonly invokerFactory: () => Promise<PlayBridgeInvoker | null>;
  private configuredUserId: string | null = null;

  constructor(apiKey: string, invokerFactory: () => Promise<PlayBridgeInvoker | null> = defaultInvoker) {
    this.apiKey = apiKey.trim();
    this.invokerFactory = invokerFactory;
  }

  get available(): boolean {
    return this.apiKey.length > 0;
  }

  async configure(): Promise<string> {
    if (!this.available) throw new Error('Google Play Billing key is not configured');
    const bridge = await this.invokerFactory();
    if (!bridge) throw new Error('Google Play Billing is available only in the Android app');
    const res = await bridge.invoke<{ rcAppUserId: string }>('commerce_configure', {
      apiKey: this.apiKey,
    });
    this.configuredUserId = res.rcAppUserId;
    return res.rcAppUserId;
  }

  async fetchOffers(productIds: string[]): Promise<PlayOffer[]> {
    if (!this.available || productIds.length === 0) return [];
    const bridge = await this.invokerFactory();
    if (!bridge) return [];
    if (!this.configuredUserId) await this.configure();
    return await bridge.invoke<PlayOffer[]>('commerce_offers', { productIds });
  }

  async purchase(productId: string): Promise<PlayPurchaseResult> {
    if (!this.available) throw new Error('Google Play Billing is not configured');
    const bridge = await this.invokerFactory();
    if (!bridge) throw new Error('Google Play Billing is available only in the Android app');
    if (!this.configuredUserId) await this.configure();
    return await bridge.invoke<PlayPurchaseResult>('commerce_purchase', { productId });
  }

  async restore(): Promise<PlayRestoreResult> {
    if (!this.available) throw new Error('Google Play Billing is not configured');
    const bridge = await this.invokerFactory();
    if (!bridge) throw new Error('Google Play Billing is available only in the Android app');
    if (!this.configuredUserId) await this.configure();
    return await bridge.invoke<PlayRestoreResult>('commerce_restore');
  }
}

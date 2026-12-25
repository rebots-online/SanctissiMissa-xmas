export const KOKORO_MODEL_ASSET_ID = 'kokoro-82m-v1.0-q8.onnx';
export const KOKORO_MODEL_ESTIMATED_MB = 93;

export type NetworkMeteringState = 'unmetered' | 'metered' | 'offline' | 'unknown';

export interface NetworkNavigatorLike {
  onLine?: boolean;
  connection?: {
    saveData?: boolean;
    type?: string;
    effectiveType?: string;
  };
}

export function detectNetworkMetering(nav?: NetworkNavigatorLike | null): NetworkMeteringState {
  const n = nav ?? (typeof navigator !== 'undefined' ? (navigator as unknown as NetworkNavigatorLike) : null);
  if (!n) return 'unknown';
  if (n.onLine === false) return 'offline';
  const conn = n.connection;
  if (!conn) return 'unmetered';
  if (conn.saveData) return 'metered';
  if (conn.type === 'cellular') return 'metered';
  if (conn.type === 'wifi' || conn.type === 'ethernet') return 'unmetered';
  if (conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g' || conn.effectiveType === '3g') {
    return 'metered';
  }
  return 'unmetered';
}

export type VoiceDownloadDecision =
  | 'use-cached'
  | 'download-silently'
  | 'prompt-cellular-consent'
  | 'deferred-wait-wifi'
  | 'offline-unavailable';

export function decideVoiceDownloadAction(opts: {
  alreadyCached: boolean;
  network: NetworkMeteringState;
  cellularApproved: boolean;
  waitForWifi: boolean;
}): VoiceDownloadDecision {
  if (opts.alreadyCached) return 'use-cached';
  if (opts.network === 'offline') return 'offline-unavailable';
  if (opts.network === 'unmetered' || opts.network === 'unknown') return 'download-silently';
  // Metered / cellular connection
  if (opts.cellularApproved) return 'download-silently';
  if (opts.waitForWifi) return 'deferred-wait-wifi';
  return 'prompt-cellular-consent';
}


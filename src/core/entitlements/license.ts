import { canonicalJson } from '../library/download.ts';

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

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const b64 = (b64url + pad).replace(/-/g, '+').replace(/_/g, '/');
  return base64ToBytes(b64);
}

export async function verifyOfflineLicenseSignature(
  signed: SignedOfflineLicense,
  publicKeysByKeyId: Readonly<Record<string, string>>,
  now: Date = new Date(),
): Promise<{ valid: boolean; reason?: string }> {
  if (!signed?.payload || !signed.signature) {
    return { valid: false, reason: 'Malformed offline license' };
  }
  const exp = Date.parse(signed.payload.expiresAt);
  if (!Number.isFinite(exp) || exp <= now.getTime()) {
    return { valid: false, reason: 'Offline license expired' };
  }
  const spkiB64 = publicKeysByKeyId[signed.payload.keyId];
  if (!spkiB64) {
    return { valid: false, reason: `Unknown license keyId: ${signed.payload.keyId}` };
  }
  try {
    const keyBytes = base64ToBytes(spkiB64);
    const keyBuf = new ArrayBuffer(keyBytes.byteLength);
    new Uint8Array(keyBuf).set(keyBytes);
    const key = await crypto.subtle.importKey('spki', keyBuf, { name: 'Ed25519' }, false, ['verify']);
    const data = new TextEncoder().encode(canonicalJson(signed.payload));
    const sig = base64UrlToBytes(signed.signature);
    const dataBuf = new ArrayBuffer(data.byteLength);
    new Uint8Array(dataBuf).set(data);
    const sigBuf = new ArrayBuffer(sig.byteLength);
    new Uint8Array(sigBuf).set(sig);
    const ok = await crypto.subtle.verify('Ed25519', key, sigBuf, dataBuf);
    return ok ? { valid: true } : { valid: false, reason: 'Invalid Ed25519 signature' };
  } catch {
    return { valid: false, reason: 'Signature verification failed' };
  }
}

export function parsePublicKeysEnv(raw: string | undefined): Record<string, string> {
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) out[k] = v.trim();
    }
    return out;
  } catch {
    return {};
  }
}

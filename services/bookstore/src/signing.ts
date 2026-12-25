import {
  createPublicKey,
  sign as cryptoSign,
  verify as cryptoVerify,
  type KeyObject,
} from 'node:crypto';
import type {
  EditionManifestPayload,
  OfflineLicensePayload,
  SignedEditionManifest,
  SignedOfflineLicense,
} from './types.ts';

/**
 * Deterministic canonical JSON serializer: recursively sorts object keys and
 * strips undefined properties so client WebCrypto verification matches byte-for-byte.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

export function exportPublicKeySpkiBase64(privateKey: KeyObject): string {
  const pub = createPublicKey(privateKey);
  const der = pub.export({ type: 'spki', format: 'der' }) as Buffer;
  return der.toString('base64');
}

export function signCanonical(payload: unknown, privateKey: KeyObject): string {
  const bytes = Buffer.from(canonicalJson(payload), 'utf8');
  return cryptoSign(null, bytes, privateKey).toString('base64url');
}

export function verifyCanonical(payload: unknown, signature: string, publicKey: KeyObject): boolean {
  try {
    const bytes = Buffer.from(canonicalJson(payload), 'utf8');
    const sig = Buffer.from(signature, 'base64url');
    return cryptoVerify(null, bytes, publicKey, sig);
  } catch {
    return false;
  }
}

export function signEditionManifest(
  payload: EditionManifestPayload,
  privateKey: KeyObject,
): SignedEditionManifest {
  return {
    payload,
    signature: signCanonical(payload, privateKey),
  };
}

export function verifyEditionManifest(
  signed: SignedEditionManifest,
  publicKey: KeyObject,
  expectedKeyId?: string,
): boolean {
  if (expectedKeyId && signed.payload.keyId !== expectedKeyId) return false;
  return verifyCanonical(signed.payload, signed.signature, publicKey);
}

export function signOfflineLicense(
  payload: OfflineLicensePayload,
  privateKey: KeyObject,
): SignedOfflineLicense {
  return {
    payload,
    signature: signCanonical(payload, privateKey),
  };
}

export function verifyOfflineLicense(
  signed: SignedOfflineLicense,
  publicKey: KeyObject,
  now: Date = new Date(),
  expectedKeyId?: string,
): boolean {
  if (expectedKeyId && signed.payload.keyId !== expectedKeyId) return false;
  const exp = Date.parse(signed.payload.expiresAt);
  if (!Number.isFinite(exp) || exp <= now.getTime()) return false;
  return verifyCanonical(signed.payload, signed.signature, publicKey);
}

import {
  createPublicKey,
  sign as cryptoSign,
  verify as cryptoVerify,
  type KeyObject,
  type JsonWebKeyInput,
} from 'node:crypto';
import { HttpError } from './errors.ts';
import type { AuthPrincipal } from './types.ts';

interface JwtHeader {
  alg?: string;
  kid?: string;
  typ?: string;
}

interface JwtClaims {
  iss?: string;
  sub?: string;
  aud?: string | string[];
  exp?: number;
  nbf?: number;
  iat?: number;
  channel?: string;
  rc_app_user_id?: string;
}

type JsonWebKey = JsonWebKeyInput['key'];

export interface JwkKey extends JsonWebKey {
  kid?: string;
  use?: string;
  alg?: string;
}

export interface JwksDocument {
  keys: JwkKey[];
}

export type JwksFetcher = (url: string) => Promise<JwksDocument>;

const DEFAULT_JWKS_FETCHER: JwksFetcher = async (url) => {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`JWKS fetch failed (${res.status})`);
  return (await res.json()) as JwksDocument;
};

function decodeSegment<T>(segment: string): T {
  const raw = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(raw) as T;
}

function verifyJwtSignature(alg: string, signingInput: string, sigB64Url: string, key: KeyObject): boolean {
  const data = Buffer.from(signingInput, 'utf8');
  const sig = Buffer.from(sigB64Url, 'base64url');
  if (alg === 'EdDSA') {
    return cryptoVerify(null, data, key, sig);
  }
  if (alg === 'RS256') {
    return cryptoVerify('sha256', data, key, sig);
  }
  if (alg === 'ES256') {
    return cryptoVerify('sha256', data, { key, dsaEncoding: 'ieee-p1363' }, sig);
  }
  return false;
}

export class OidcVerifier {
  private readonly issuer: string;
  private readonly audience: string;
  private readonly jwksUrl: string;
  private readonly fetcher: JwksFetcher;
  private cachedKeys: JwkKey[] = [];
  private cachedAt = 0;

  constructor(opts: {
    issuer: string;
    audience: string;
    jwksUrl: string;
    fetcher?: JwksFetcher;
  }) {
    this.issuer = opts.issuer;
    this.audience = opts.audience;
    this.jwksUrl = opts.jwksUrl;
    this.fetcher = opts.fetcher ?? DEFAULT_JWKS_FETCHER;
  }

  private async getKey(kid?: string): Promise<KeyObject> {
    const now = Date.now();
    if (!this.cachedKeys.length || now - this.cachedAt > 5 * 60_000) {
      const doc = await this.fetcher(this.jwksUrl);
      this.cachedKeys = Array.isArray(doc.keys) ? doc.keys : [];
      this.cachedAt = now;
    }
    let jwk = kid
      ? this.cachedKeys.find((k) => k.kid === kid)
      : this.cachedKeys[0];
    if (!jwk) {
      const doc = await this.fetcher(this.jwksUrl);
      this.cachedKeys = Array.isArray(doc.keys) ? doc.keys : [];
      this.cachedAt = now;
      jwk = kid ? this.cachedKeys.find((k) => k.kid === kid) : this.cachedKeys[0];
    }
    if (!jwk) throw new HttpError(401, 'UNAUTHORIZED', 'Unknown JWT signing key');
    return createPublicKey({ key: jwk, format: 'jwk' });
  }

  async verifyBearer(token: string, nowSec = Math.floor(Date.now() / 1000)): Promise<AuthPrincipal> {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new HttpError(401, 'UNAUTHORIZED', 'Malformed bearer token');
    }
    let header: JwtHeader;
    let claims: JwtClaims;
    try {
      header = decodeSegment<JwtHeader>(parts[0]);
      claims = decodeSegment<JwtClaims>(parts[1]);
    } catch {
      throw new HttpError(401, 'UNAUTHORIZED', 'Invalid token encoding');
    }
    if (!header.alg || !['RS256', 'ES256', 'EdDSA'].includes(header.alg)) {
      throw new HttpError(401, 'UNAUTHORIZED', 'Unsupported JWT algorithm');
    }
    const key = await this.getKey(header.kid);
    const valid = verifyJwtSignature(header.alg, `${parts[0]}.${parts[1]}`, parts[2], key);
    if (!valid) {
      throw new HttpError(401, 'UNAUTHORIZED', 'Invalid bearer token signature');
    }
    if (claims.iss !== this.issuer) {
      throw new HttpError(401, 'UNAUTHORIZED', 'Token issuer mismatch');
    }
    const audOk = Array.isArray(claims.aud)
      ? claims.aud.includes(this.audience)
      : claims.aud === this.audience;
    if (!audOk) {
      throw new HttpError(401, 'UNAUTHORIZED', 'Token audience mismatch');
    }
    if (typeof claims.exp !== 'number' || claims.exp <= nowSec) {
      throw new HttpError(401, 'UNAUTHORIZED', 'Bearer token expired');
    }
    if (typeof claims.nbf === 'number' && claims.nbf > nowSec + 30) {
      throw new HttpError(401, 'UNAUTHORIZED', 'Bearer token not yet valid');
    }
    if (!claims.sub || typeof claims.sub !== 'string') {
      throw new HttpError(401, 'UNAUTHORIZED', 'Bearer token missing sub');
    }
    return {
      accountId: `oidc:${claims.sub}`,
      subject: claims.sub,
      rcAppUserId: claims.sub,
      channel: 'oidc',
    };
  }
}

/**
 * D-v3-08 Anonymous Play Session Signer:
 * After POST /v1/play/verify confirms active entitlements directly against
 * RevenueCat v2, the server issues a short-lived Ed25519-signed scoped token
 * bound to `play:<rcAppUserId>` so the Android app can fetch manifests and
 * stream paid packages with ZERO user sign-in or password/OAuth account.
 */
export class AnonymousPlaySessionSigner {
  private readonly privateKey: KeyObject;
  private readonly publicKey: KeyObject;
  private readonly keyId: string;

  constructor(privateKey: KeyObject, keyId: string) {
    this.privateKey = privateKey;
    this.publicKey = createPublicKey(privateKey);
    this.keyId = keyId;
  }

  issue(rcAppUserId: string, ttlSeconds = 3600, nowSec = Math.floor(Date.now() / 1000)): string {
    const header = Buffer.from(
      JSON.stringify({ alg: 'EdDSA', typ: 'SMPLAY+JWT', kid: this.keyId }),
      'utf8',
    ).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        iss: 'sanctissimissa-bookstore',
        aud: 'sanctissimissa-play-download',
        channel: 'play-anonymous',
        sub: `play:${rcAppUserId}`,
        rc_app_user_id: rcAppUserId,
        iat: nowSec,
        exp: nowSec + ttlSeconds,
      }),
      'utf8',
    ).toString('base64url');
    const signingInput = `${header}.${payload}`;
    const sig = cryptoSign(null, Buffer.from(signingInput, 'utf8'), this.privateKey).toString('base64url');
    return `${signingInput}.${sig}`;
  }

  verify(token: string, nowSec = Math.floor(Date.now() / 1000)): AuthPrincipal | null {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    try {
      const header = decodeSegment<JwtHeader>(parts[0]);
      if (header.typ !== 'SMPLAY+JWT' || header.alg !== 'EdDSA') return null;
      const valid = verifyJwtSignature('EdDSA', `${parts[0]}.${parts[1]}`, parts[2], this.publicKey);
      if (!valid) return null;
      const claims = decodeSegment<JwtClaims>(parts[1]);
      if (
        claims.iss !== 'sanctissimissa-bookstore' ||
        claims.aud !== 'sanctissimissa-play-download' ||
        claims.channel !== 'play-anonymous' ||
        typeof claims.rc_app_user_id !== 'string' ||
        !claims.rc_app_user_id ||
        typeof claims.exp !== 'number' ||
        claims.exp <= nowSec
      ) {
        return null;
      }
      return {
        accountId: `play:${claims.rc_app_user_id}`,
        subject: `play:${claims.rc_app_user_id}`,
        rcAppUserId: claims.rc_app_user_id,
        channel: 'play-anonymous',
      };
    } catch {
      return null;
    }
  }
}

export function extractBearerToken(authHeader: string | undefined): string {
  if (!authHeader) throw new HttpError(401, 'UNAUTHORIZED', 'Missing Authorization header');
  const m = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  if (!m) throw new HttpError(401, 'UNAUTHORIZED', 'Invalid Authorization scheme');
  return m[1];
}

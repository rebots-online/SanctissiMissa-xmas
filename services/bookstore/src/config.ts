import { createPrivateKey, type KeyObject } from 'node:crypto';
import { resolve } from 'node:path';

export interface BookstoreConfig {
  host: string;
  port: number;
  sqlitePath: string;
  contentRoot: string;
  catalogPath: string;
  revenueCatProjectId: string;
  revenueCatSecretKey: string;
  revenueCatWebhookAuth: string;
  editionSigningKeyId: string;
  editionSigningPrivateKey: KeyObject;
  editionExtraPublicKeys: Record<string, string>;
  licenseSigningKeyId: string;
  licenseSigningPrivateKey: KeyObject;
  licenseExtraPublicKeys: Record<string, string>;
  licenseTtlDays: number;
  allowAnonymousPlay: boolean;
  allowedOrigins: string[];
  trustProxy: boolean;
  rateLimitWindowMs: number;
  rateLimitMaxPerIp: number;
  rateLimitMaxPerCustomer: number;
  auditLogEnabled: boolean;
  oidcIssuer: string | null;
  oidcAudience: string | null;
  oidcJwksUrl: string | null;
}

function requiredEnv(env: Record<string, string | undefined>, key: string): string {
  const val = env[key]?.trim();
  if (!val) throw new Error(`Missing required bookstore configuration: ${key}`);
  return val;
}

function parseEd25519PrivateKey(pem: string, label: string): KeyObject {
  const normalized = pem.replace(/\\n/g, '\n');
  let key: KeyObject;
  try {
    key = createPrivateKey(normalized);
  } catch (err) {
    throw new Error(`Invalid PEM for ${label}: ${(err as Error).message}`);
  }
  if (key.asymmetricKeyType !== 'ed25519') {
    throw new Error(`${label} must be an Ed25519 private key (got ${key.asymmetricKeyType ?? 'unknown'})`);
  }
  return key;
}

function parseExtraPublicKeys(raw: string | undefined, label: string): Record<string, string> {
  if (!raw || !raw.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Invalid JSON for ${label}: ${(err as Error).message}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${label} must be a JSON object mapping keyId -> spkiBase64`);
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof v !== 'string' || !v.trim()) {
      throw new Error(`${label}[${k}] must be a non-empty base64 SPKI string`);
    }
    out[k.trim()] = v.trim();
  }
  return out;
}

function parseOrigins(raw: string | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  const origins = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const origin of origins) {
    if (origin === '*') {
      throw new Error('ALLOWED_ORIGINS must list explicit origins — wildcard "*" is prohibited');
    }
  }
  return origins;
}

function positiveInt(raw: string | undefined, fallback: number, label: string): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(`Invalid ${label}: ${raw}`);
  }
  return n;
}

export function loadConfig(
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd(),
): BookstoreConfig {
  const host = env.HOST?.trim() || '127.0.0.1';
  const port = Number(env.PORT ?? '8787');
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid PORT: ${env.PORT}`);
  }
  const licenseTtlDays = Number(env.LICENSE_TTL_DAYS ?? '30');
  if (!Number.isFinite(licenseTtlDays) || licenseTtlDays < 1 || licenseTtlDays > 365) {
    throw new Error(`Invalid LICENSE_TTL_DAYS: ${env.LICENSE_TTL_DAYS}`);
  }

  const allowAnonymousPlay = (env.ALLOW_ANONYMOUS_PLAY ?? 'true').trim().toLowerCase() !== 'false';
  const trustProxy = (env.TRUST_PROXY ?? 'false').trim().toLowerCase() === 'true';
  const auditLogEnabled = (env.AUDIT_LOG ?? 'true').trim().toLowerCase() !== 'false';
  const oidcIssuer = env.OIDC_ISSUER?.trim() || null;
  const oidcAudience = env.OIDC_AUDIENCE?.trim() || null;
  const oidcJwksUrl = env.OIDC_JWKS_URL?.trim() || null;

  if (!allowAnonymousPlay && (!oidcIssuer || !oidcAudience || !oidcJwksUrl)) {
    throw new Error('OIDC_ISSUER, OIDC_AUDIENCE, and OIDC_JWKS_URL are required when ALLOW_ANONYMOUS_PLAY=false');
  }
  if ((oidcIssuer || oidcAudience || oidcJwksUrl) && (!oidcIssuer || !oidcAudience || !oidcJwksUrl)) {
    throw new Error('Partial OIDC configuration: set all of OIDC_ISSUER, OIDC_AUDIENCE, and OIDC_JWKS_URL');
  }

  return {
    host,
    port,
    sqlitePath: resolve(cwd, requiredEnv(env, 'SQLITE_PATH')),
    contentRoot: resolve(cwd, requiredEnv(env, 'CONTENT_ROOT')),
    catalogPath: resolve(cwd, requiredEnv(env, 'CATALOG_PATH')),
    revenueCatProjectId: requiredEnv(env, 'REVENUECAT_PROJECT_ID'),
    revenueCatSecretKey: requiredEnv(env, 'REVENUECAT_SECRET_KEY'),
    revenueCatWebhookAuth: requiredEnv(env, 'REVENUECAT_WEBHOOK_AUTH'),
    editionSigningKeyId: requiredEnv(env, 'EDITION_SIGNING_KEY_ID'),
    editionSigningPrivateKey: parseEd25519PrivateKey(
      requiredEnv(env, 'EDITION_SIGNING_PRIVATE_KEY_PEM'),
      'EDITION_SIGNING_PRIVATE_KEY_PEM',
    ),
    editionExtraPublicKeys: parseExtraPublicKeys(
      env.EDITION_SIGNING_EXTRA_PUBLIC_KEYS_JSON,
      'EDITION_SIGNING_EXTRA_PUBLIC_KEYS_JSON',
    ),
    licenseSigningKeyId: requiredEnv(env, 'LICENSE_SIGNING_KEY_ID'),
    licenseSigningPrivateKey: parseEd25519PrivateKey(
      requiredEnv(env, 'LICENSE_SIGNING_PRIVATE_KEY_PEM'),
      'LICENSE_SIGNING_PRIVATE_KEY_PEM',
    ),
    licenseExtraPublicKeys: parseExtraPublicKeys(
      env.LICENSE_SIGNING_EXTRA_PUBLIC_KEYS_JSON,
      'LICENSE_SIGNING_EXTRA_PUBLIC_KEYS_JSON',
    ),
    licenseTtlDays,
    allowAnonymousPlay,
    allowedOrigins: parseOrigins(env.ALLOWED_ORIGINS),
    trustProxy,
    rateLimitWindowMs: positiveInt(env.RATE_LIMIT_WINDOW_MS, 60_000, 'RATE_LIMIT_WINDOW_MS'),
    rateLimitMaxPerIp: positiveInt(env.RATE_LIMIT_MAX_PER_IP, 30, 'RATE_LIMIT_MAX_PER_IP'),
    rateLimitMaxPerCustomer: positiveInt(
      env.RATE_LIMIT_MAX_PER_CUSTOMER,
      15,
      'RATE_LIMIT_MAX_PER_CUSTOMER',
    ),
    auditLogEnabled,
    oidcIssuer,
    oidcAudience,
    oidcJwksUrl,
  };
}

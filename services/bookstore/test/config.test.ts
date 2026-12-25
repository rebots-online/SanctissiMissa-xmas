import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { loadConfig } from '../src/config.ts';

function sampleEnv() {
  const ed = generateKeyPairSync('ed25519');
  const lic = generateKeyPairSync('ed25519');
  return {
    SQLITE_PATH: './tmp/test.db',
    CONTENT_ROOT: './tmp/content',
    CATALOG_PATH: './tmp/catalog.json',
    REVENUECAT_PROJECT_ID: 'proj_test',
    REVENUECAT_SECRET_KEY: 'sk_test_secret',
    REVENUECAT_WEBHOOK_AUTH: 'Bearer wh_secret',
    EDITION_SIGNING_KEY_ID: 'ed-k1',
    EDITION_SIGNING_PRIVATE_KEY_PEM: ed.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    LICENSE_SIGNING_KEY_ID: 'lic-k1',
    LICENSE_SIGNING_PRIVATE_KEY_PEM: lic.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
}

test('loadConfig succeeds in Anonymous Play mode without OIDC variables', () => {
  const cfg = loadConfig(sampleEnv(), '/tmp');
  assert.equal(cfg.allowAnonymousPlay, true);
  assert.equal(cfg.oidcIssuer, null);
  assert.equal(cfg.licenseTtlDays, 30);
});

test('loadConfig fails closed when required signing key or RevenueCat secret is absent', () => {
  const env = sampleEnv();
  delete (env as Record<string, string | undefined>).EDITION_SIGNING_PRIVATE_KEY_PEM;
  assert.throws(() => loadConfig(env, '/tmp'), /EDITION_SIGNING_PRIVATE_KEY_PEM/);
});

test('loadConfig rejects non-Ed25519 private keys', () => {
  const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const env = {
    ...sampleEnv(),
    LICENSE_SIGNING_PRIVATE_KEY_PEM: rsa.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
  assert.throws(() => loadConfig(env, '/tmp'), /must be an Ed25519 private key/);
});

test('loadConfig requires full OIDC config when ALLOW_ANONYMOUS_PLAY=false', () => {
  const env = { ...sampleEnv(), ALLOW_ANONYMOUS_PLAY: 'false' };
  assert.throws(() => loadConfig(env, '/tmp'), /OIDC_ISSUER/);
});

test('loadConfig rejects wildcard ALLOWED_ORIGINS and parses explicit origins + TRUST_PROXY', () => {
  assert.throws(
    () => loadConfig({ ...sampleEnv(), ALLOWED_ORIGINS: '*' }, '/tmp'),
    /wildcard/,
  );
  const cfg = loadConfig(
    {
      ...sampleEnv(),
      ALLOWED_ORIGINS: 'https://sanctissimissa.app, http://localhost:3000',
      TRUST_PROXY: 'true',
      RATE_LIMIT_MAX_PER_IP: '10',
      EDITION_SIGNING_EXTRA_PUBLIC_KEYS_JSON: JSON.stringify({ 'ed-prev': 'BASE64KEY' }),
    },
    '/tmp',
  );
  assert.deepEqual(cfg.allowedOrigins, ['https://sanctissimissa.app', 'http://localhost:3000']);
  assert.equal(cfg.trustProxy, true);
  assert.equal(cfg.rateLimitMaxPerIp, 10);
  assert.deepEqual(cfg.editionExtraPublicKeys, { 'ed-prev': 'BASE64KEY' });
});


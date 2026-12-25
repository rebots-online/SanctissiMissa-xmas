import { generateKeyPairSync } from 'node:crypto';
import { exportPublicKeySpkiBase64 } from './signing.ts';

/**
 * Generates fresh Ed25519 keypairs for edition manifests and offline licenses,
 * outputting ready-to-paste server environment lines plus the public-key ring
 * JSON for client `VITE_BOOKSTORE_PUBLIC_KEYS_JSON`.
 *
 * Usage:
 *   npm --prefix services/bookstore run keygen -- --tag 2026-q4
 */
const tagIdx = process.argv.indexOf('--tag');
const tag =
  tagIdx !== -1 && process.argv[tagIdx + 1]
    ? process.argv[tagIdx + 1].replace(/[^a-zA-Z0-9._-]/g, '')
    : new Date().toISOString().slice(0, 10);

const editionKeyId = `ed-edition-${tag}`;
const licenseKeyId = `ed-license-${tag}`;

const editionPair = generateKeyPairSync('ed25519');
const licensePair = generateKeyPairSync('ed25519');

const editionPem = editionPair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().trim();
const licensePem = licensePair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().trim();

const publicKeysJson = JSON.stringify({
  [editionKeyId]: exportPublicKeySpkiBase64(editionPair.privateKey),
  [licenseKeyId]: exportPublicKeySpkiBase64(licensePair.privateKey),
});

console.log('# ── Server secrets (store ONLY in Admin-Manual / server .env; NEVER commit) ──');
console.log(`EDITION_SIGNING_KEY_ID=${editionKeyId}`);
console.log(`EDITION_SIGNING_PRIVATE_KEY_PEM="${editionPem.replace(/\n/g, '\\n')}"`);
console.log(`LICENSE_SIGNING_KEY_ID=${licenseKeyId}`);
console.log(`LICENSE_SIGNING_PRIVATE_KEY_PEM="${licensePem.replace(/\n/g, '\\n')}"`);
console.log('');
console.log('# ── Client public key ring (safe to embed in Vite client build) ──');
console.log(`VITE_BOOKSTORE_PUBLIC_KEYS_JSON='${publicKeysJson}'`);

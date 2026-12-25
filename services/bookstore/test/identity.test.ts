import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { AnonymousPlaySessionSigner, OidcVerifier } from '../src/identity.ts';

function signEdJwt(
  claims: Record<string, unknown>,
  privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'],
  kid = 'k1',
): string {
  const header = Buffer.from(JSON.stringify({ alg: 'EdDSA', typ: 'JWT', kid })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const input = `${header}.${payload}`;
  const sig = sign(null, Buffer.from(input), privateKey).toString('base64url');
  return `${input}.${sig}`;
}

test('OidcVerifier accepts valid EdDSA JWT and rejects tampered or expired tokens', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'EdDSA' };
  const verifier = new OidcVerifier({
    issuer: 'https://id.robin.mba',
    audience: 'sanctissimissa-bookstore',
    jwksUrl: 'https://id.robin.mba/.well-known/jwks.json',
    fetcher: async () => ({ keys: [jwk] }),
  });

  const now = 1_800_000_000;
  const good = signEdJwt(
    { iss: 'https://id.robin.mba', aud: 'sanctissimissa-bookstore', sub: 'usr_123', exp: now + 600 },
    privateKey,
  );
  const principal = await verifier.verifyBearer(good, now);
  assert.equal(principal.accountId, 'oidc:usr_123');
  assert.equal(principal.channel, 'oidc');

  const expired = signEdJwt(
    { iss: 'https://id.robin.mba', aud: 'sanctissimissa-bookstore', sub: 'usr_123', exp: now - 5 },
    privateKey,
  );
  await assert.rejects(() => verifier.verifyBearer(expired, now), /expired/);

  const tampered = `${good.slice(0, -4)}AAAA`;
  await assert.rejects(() => verifier.verifyBearer(tampered, now), /signature/);
});

test('AnonymousPlaySessionSigner issues and verifies zero-sign-in Play download tokens', () => {
  const { privateKey } = generateKeyPairSync('ed25519');
  const signer = new AnonymousPlaySessionSigner(privateKey, 'lic-k1');
  const now = 1_800_000_000;
  const token = signer.issue('$RCAnonymousID:abc12345', 3600, now);
  const principal = signer.verify(token, now + 10);
  assert.ok(principal);
  assert.equal(principal.channel, 'play-anonymous');
  assert.equal(principal.rcAppUserId, '$RCAnonymousID:abc12345');
  assert.equal(signer.verify(token, now + 4000), null);
});

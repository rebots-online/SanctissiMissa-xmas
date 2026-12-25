import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { routeArtifact, verifyManifest, writeOversizeIgnores } from '../scripts/release-artifact-routing.mjs';

test('ordinary Git blobs below decimal 100 MB; release assets at or above', () => {
  assert.equal(routeArtifact(99_999_999), 'git');
  assert.equal(routeArtifact(100_000_000), 'release');
  assert.throws(() => routeArtifact(-1));
});

test('oversize paths are ignored individually, preserving existing rules and files', () => {
  const dir = join(process.cwd(), 'dist-routing-test-' + randomUUID());
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, '.gitignore'), 'existing.log\n');
  writeFileSync(join(dir, 'big.apk'), 'retained');
  writeOversizeIgnores(dir, [{ filename: 'big.apk', size_bytes: 100_000_000 }, { filename: 'small.aab', size_bytes: 10 }]);
  const content = readFileSync(join(dir, '.gitignore'), 'utf8');
  assert.match(content, /existing\.log/);
  assert.match(content, /\/big\.apk/);
  assert.doesNotMatch(content, /small\.aab/);
  assert.ok(existsSync(join(dir, 'big.apk')));
});

test('publish verifies source, complete manifest, artifact sizes and hashes', async () => {
  const dir = join(process.cwd(), 'dist-routing-test-' + randomUUID());
  mkdirSync(dir, { recursive: true });
  const payload = 'artifact';
  writeFileSync(join(dir, 'small.apk'), payload);
  const artifact = { filename: 'small.apk', size_bytes: payload.length, sha256: createHash('sha256').update(payload).digest('hex') };
  const manifest = { schema: 'mba.robin.release-manifest.v1', version: '3.8.00001', release_status: 'release-candidate', missing: [], source: { commit: 'a'.repeat(40) }, artifacts: [artifact] };
  assert.equal((await verifyManifest(manifest, dir))[0].route, 'git');
  await assert.rejects(verifyManifest({ ...manifest, release_status: 'partial' }, dir));
  await assert.rejects(verifyManifest({ ...manifest, artifacts: [{ ...artifact, sha256: 'bad' }] }, dir));
  await assert.rejects(verifyManifest({ ...manifest, artifacts: [{ ...artifact, filename: '../small.apk' }] }, dir));
});

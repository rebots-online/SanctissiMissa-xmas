import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readlinkSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';

test('symbols, partial manifests and both build gates share the versioned release directory', () => {
  const root = join(import.meta.dirname,'..','dist-tests',randomUUID());
  const run = (cmd: string, ...args: string[]) => execFileSync(cmd, args, {
    cwd: root, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, RELEASE_PARTIAL: '0' },
  }).trim();
  const put = (file: string, data: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), data);
  };
  for (const file of ['scripts/collect-artifacts.mjs', 'scripts/release-paths.mjs', 'scripts/pre-build-gate.mjs',
    'scripts/pre-build-gate.sh', 'package.json', 'version.json', 'version.txt', 'src-tauri/tauri.conf.json']) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(import.meta.dirname, '..', file), join(root, file));
  }
  const v = readFileSync(join(root, 'version.txt'), 'utf8').trim();
  const prefix = 'sanctissimissa-v' + v + '-';
  const name = prefix + 'android-native-debug-symbols.zip';
  const dir = join(root, 'dist', 'v'+v);
  run('git', 'init', '-q');
  run('git', '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.org', 'commit', '-qm', 'fixture', '--allow-empty');
  put('assets/missal.db', 'fixture');
  put('sanctissimissa-release-state.json', JSON.stringify({
    version: v, sourceHead: run('git', 'rev-parse', 'HEAD'), completedStages: ['symbols'],
    inputHashes: { 'assets/missal.db': createHash('sha256').update('fixture').digest('hex'), '.env': 'absent' },
  }));
  const stage = 'dist/v'+v+'/'+name;
  put('dist/0.0.1/sanctissimissa-v0.0.1-old.zip', 'previous');
  const gates = [() => run(process.execPath, 'scripts/pre-build-gate.mjs'), () => run('bash', 'scripts/pre-build-gate.sh')];
  for (const gate of gates) assert.match(gate(), /GATE PASS/);
  const collect = (arg: string) => run(process.execPath, 'scripts/collect-artifacts.mjs', arg);
  put(stage, 'fixture symbols');
  collect('--stage=symbols');
  assert.equal(readlinkSync(join(root,'dist',name)), 'v'+v+'/'+name);
  assert.deepEqual(readdirSync(dir), [name]);
  for (const gate of gates) assert.throws(gate, /already contains/);
  collect('--partial');
  for (const file of readdirSync(dir)) assert.equal(readlinkSync(join(root,'dist',file)), 'v'+v+'/'+file);
  const manifest = JSON.parse(readFileSync(join(dir, prefix + 'release-manifest.json'), 'utf8'));
  assert.equal(manifest.artifacts[0].locations[0].path, join(dir, name));
  renameSync(join(root,'dist',name), join(root,'saved-link'));
  put('dist/' + name, 'legacy');
  assert.throws(() => collect('--stage=symbols'), /conflicting root entry/);
  assert.equal(readFileSync(join(dir, name), 'utf8'), 'fixture symbols');
  renameSync(dir, join(root, 'saved'));
  for (const gate of gates) assert.throws(gate, /already contains/);
});

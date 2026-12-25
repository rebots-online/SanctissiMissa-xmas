import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { stamp } from '../scripts/stamp-version.mjs';

// §L.72: the real release.py, stamper and finish-run.sh in scratch repositories. Only the platform builds are stood in.
const FILES = ['scripts/release.py', 'scripts/stamp-version.mjs', 'scripts/finish-run.sh', 'version.txt', 'version.json',
  'package.json', 'package-lock.json', 'src-tauri/tauri.conf.json', 'src-tauri/Cargo.lock', 'src-tauri/Cargo.toml', 'Package.appxmanifest'];
const env = { ...process.env, GITHUB_ACTIONS: '', GITHUB_OUTPUT: '', GITHUB_RUN_ATTEMPT: '1', SOURCE_RUN_ID: '', LITE_FINISH_HANDOVER: '',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null' };
const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const RAISE = 'build: reserve next development version [skip ci]';

const driver = `
import json, os, sys, types
sys.path.insert(0, 'scripts'); sys.dont_write_bytecode = True
import release as r
fail = set(filter(None, os.environ.get('FAIL', '').split(',')))
r.platform = types.SimpleNamespace(system=lambda: 'Linux')
def lane(target, revision):
    r.require(revision == r.git('rev-parse', 'HEAD'), 'not the run commit')
    v = r.meta()['version']; folder = r.DIST / ('v' + v); folder.mkdir(parents=True, exist_ok=True)
    base = r.SLUG + '-v' + v + '-' + target + '-'; items = []
    print('LANE', target, v, flush=True)
    for n in range(0 if target in fail else r.ARTIFACT_COUNT[target]):
        p = folder / (base + str(n)); p.write_text(target + str(n))
        items.append(dict(name=p.name, bytes=p.stat().st_size, sha256=r.sha(p)))
    (folder / (base + 'manifest.json')).write_text(json.dumps(dict(product=r.SLUG, platform=target, version=v,
        versionCode=r.meta()['versionCode'], revision=revision, status='failed' if target in fail else 'built', artifacts=items)))
    r.require(target not in fail, 'stood-in failure')
r.lane = lane
if os.environ.get('MOVE'):
    real = r.subprocess.run; done = []
    def moving(args, *a, **k):
        if list(args[:2]) == ['git', 'push'] and not done:
            done.append(1); real(['bash', '-c', os.environ['MOVE']], check=True)
        return real(args, *a, **k)
    r.subprocess.run = moving
r.main()
`;

function scratch() {
  const home = mkdtempSync(join(tmpdir(), 'l72-'));
  const seed = join(home, 'seed');
  for (const f of FILES) { mkdirSync(dirname(join(seed, f)), { recursive: true }); cpSync(f, join(seed, f)); }
  writeFileSync(join(seed, '.gitignore'), 'dist/\n');
  git(home, 'init', '-q', '-b', 'master', 'seed');
  git(seed, 'add', '-A'); git(seed, 'commit', '-qm', 'seed');
  git(home, 'clone', '-q', '--bare', 'seed', 'origin.git');
  const clone = (name: string) => { git(home, 'clone', '-q', 'origin.git', name); return join(home, name); };
  const origin = join(home, 'origin.git');
  return { home, origin, clone, master: () => git(origin, 'show', 'master:version.txt'),
    raises: () => git(origin, 'log', '--format=%s', 'master').split('\n').filter((s) => s === RAISE).length };
}
const go = (cwd: string, args: string[] = [], extra: Record<string, string> = {}) => {
  const r = spawnSync('python3', ['-c', driver, ...args], { cwd, env: { ...env, ...extra }, encoding: 'utf8' });
  return { ok: r.status === 0, out: r.stdout + r.stderr, lanes: [...r.stdout.matchAll(/^LANE (\S+) (\S+)$/gm)].map((m) => [m[1], m[2]]) };
};
const minor = (v: string) => Number(v.split('.')[1]);

test('every platform builds: one version, web first, and master goes up once', () => {
  const s = scratch(); const before = s.master(); const a = s.clone('a');
  const r = go(a);
  assert.ok(r.ok, r.out);
  assert.deepEqual(r.lanes.map((l) => l[0]), ['web', 'android', 'windows', 'linux']);
  assert.equal(new Set(r.lanes.map((l) => l[1])).size, 1);
  const version = r.lanes[0][1];
  assert.equal(minor(version), minor(before));
  assert.equal(minor(s.master()), minor(before) + 1);
  assert.equal(s.raises(), 1);
  const receipt = JSON.parse(git(s.origin, 'show', `master:dist/sanctissimissa-v${version}-verified-build.json`));
  assert.deepEqual(receipt.platforms, ['web', 'android', 'windows', 'linux']);
  git(s.origin, 'merge-base', '--is-ancestor', receipt.reserved_revision, 'master');
  const tip = git(s.origin, 'rev-parse', 'master');
  assert.ok(go(a, ['--finish']).ok);
  assert.equal(git(s.origin, 'rev-parse', 'master'), tip, 'finishing twice changes nothing');
});

test('a failed run uses up no number, goes straight through, and --resume builds only what failed', () => {
  const s = scratch(); const before = s.master(); const tip = git(s.origin, 'rev-parse', 'master'); const a = s.clone('a');
  const r = go(a, [], { FAIL: 'android' });
  assert.equal(r.ok, false);
  assert.equal(r.lanes.length, 4);
  assert.equal(git(s.origin, 'rev-parse', 'master'), tip);
  assert.equal(go(a, ['--finish']).ok, false);
  assert.equal(s.master(), before);
  const again = go(a, ['--resume']);
  assert.ok(again.ok, again.out);
  assert.deepEqual(again.lanes, [['android', r.lanes[0][1]]]);
  assert.equal(minor(s.master()), minor(before) + 1);
});

test('after a failed run the next one has the same minor', () => {
  const s = scratch(); const a = s.clone('a');
  const first = go(a, [], { FAIL: 'web' }).lanes[0][1];
  execFileSync('mv', [join(a, 'dist', 'v' + first), join(a, 'dist', 'v' + first.replace(/\d+$/, '00001'))]);
  const r = go(a);
  assert.ok(r.ok, r.out);
  assert.equal(minor(r.lanes[0][1]), minor(first));
  assert.equal(s.raises(), 1);
});

test('a version that exists already is not used again: the stamper waits for the next minute', () => {
  const waits: number[] = []; const current = readFileSync('version.txt', 'utf8').trim();
  const [major, mid] = current.split('.');
  const out = stamp({ mode: 'run', now: 70001 * 60000 + 15000, wait: (ms: number) => { waits.push(ms); },
    io: { readFileSync, writeFileSync: () => {}, existsSync: ((f: string) => String(f).endsWith('.70001') || (!String(f).endsWith('release.lock') && !String(f).includes('/dist/') && existsSync(f))) as typeof existsSync } });
  assert.equal(out.version, `${major}.${mid}.70002`);
  assert.deepEqual(waits, [45000]);
});

test('two runs with one minor: the first to finish takes it, the other is refused', () => {
  const s = scratch(); const a = s.clone('a'); const b = s.clone('b');
  assert.equal(go(b, [], { FAIL: 'linux', GIT_AUTHOR_NAME: 'b' }).ok, false);
  assert.ok(go(a).ok);
  const taken = s.master();
  const late = go(b, ['--resume']);
  assert.equal(late.ok, false);
  assert.match(late.out, /another run took this minor/);
  assert.equal(s.master(), taken);
  assert.equal(s.raises(), 1);
});

test('master moves during the finish: both changes are kept, without a forced push', () => {
  const s = scratch(); const before = s.master(); const a = s.clone('a'); const other = s.clone('other');
  writeFileSync(join(other, 'other.txt'), 'x'); git(other, 'add', '-A'); git(other, 'commit', '-qm', 'other work');
  const r = go(a, [], { MOVE: `git -C '${other}' push -q origin master` });
  assert.ok(r.ok, r.out);
  assert.equal(git(s.origin, 'show', 'master:other.txt'), 'x');
  assert.equal(minor(s.master()), minor(before) + 1);
  assert.equal(s.raises(), 1);
});

test('a machine without a login hands over a bundle, and finish-run.sh finishes it without touching open files', () => {
  const s = scratch(); const before = s.master(); const a = s.clone('a'); const desk = s.clone('desk');
  const r = go(a, [], { LITE_FINISH_HANDOVER: '1' });
  assert.ok(r.ok, r.out);
  assert.equal(s.master(), before);
  assert.match(go(a).out, /still waits for its finish/);
  const version = r.lanes[0][1];
  const bundle = join(a, 'dist', 'v' + version, `sanctissimissa-v${version}-finish.bundle`);
  assert.ok(existsSync(bundle));
  writeFileSync(join(desk, 'version.txt'), 'being edited');
  for (let i = 0; i < 2; i++) execFileSync('bash', ['scripts/finish-run.sh', bundle], { cwd: desk, env, stdio: 'pipe' });
  assert.equal(minor(s.master()), minor(before) + 1);
  assert.equal(s.raises(), 1);
  assert.equal(readFileSync(join(desk, 'version.txt'), 'utf8'), 'being edited');
});

test('the stamper does nothing unless told which of the two it is', () => {
  const s = scratch(); const a = s.clone('a');
  assert.notEqual(spawnSync('node', ['scripts/stamp-version.mjs'], { cwd: a, env }).status, 0);
  assert.equal(git(a, 'status', '--porcelain'), '');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// Drives the publisher's real source() with GitHub's answers stood in (L.68.2).
const driver = `
import importlib.util, json, os, sys
spec = importlib.util.spec_from_file_location('pub', 'scripts/publish_verified_release.py')
p = importlib.util.module_from_spec(spec); spec.loader.exec_module(p)
c = json.loads(sys.argv[1]); v = '3.33.70000'; path = '.github/workflows/build-all-platforms.yml'
os.environ['GITHUB_REPOSITORY'] = p.REPO
def job(n, ok='success'): return {'name': 'release / ' + n, 'status': 'completed', 'conclusion': ok}
jobs = [job('reserve'), job('build (web, ubuntu-24.04)'), job('build (windows, windows-latest)'),
        job('build (linux, ubuntu-24.04)'), job('android')] + [job(f'android-native ({a})') for a in p.ANDROID_ABIS]
if c['job']: jobs.append(job('build (macos, macos-latest)', c['job']))
names = [p.prefix(v, x) for x in ('web', 'windows', 'linux', 'android')] + [p.prefix(v, 'android') + '-universal-release.apk'] \\
        + [f'android-native-{v}-{a}' for a in p.ANDROID_ABIS]
if c['file']: names.append(p.prefix(v, 'macos'))
arts = [{'name': n, 'id': i, 'expired': False, 'size_in_bytes': 1} for i, n in enumerate(names)]
run = {'id': 7, 'path': path, 'name': p.WORKFLOWS[path], 'repository': {'id': 1}, 'head_repository': {'id': 1},
       'head_branch': 'master', 'event': 'workflow_dispatch', 'run_attempt': 1, 'status': 'completed',
       'conclusion': 'success', 'head_sha': 'a' * 40, 'workflow_id': 3}
def api(q, **k):
    if q == '': return {'full_name': p.REPO, 'private': True, 'default_branch': 'master', 'id': 1}
    return run if q.startswith('/actions/runs/') else {'path': path, 'name': p.WORKFLOWS[path]}
p.api = api; p.pages = lambda q, key=None: jobs if key == 'jobs' else arts
try:
    p.source('7'); print(json.dumps({'ok': True, 'mac': any('macos' in n for n in p.public_artifact_names(v))}))
except RuntimeError as e: print(json.dumps({'ok': False, 'why': str(e)}))
`;
const ask = (job: string | null, file: boolean) =>
  JSON.parse(execFileSync('python3', ['-c', driver, JSON.stringify({ job, file })], { encoding: 'utf8' }));

test('no Mac job and no Mac file: accepted, and no Mac file is expected', () =>
  assert.deepEqual(ask(null, false), { ok: true, mac: false }));
test('no Mac job but a Mac file: refused', () => assert.equal(ask(null, true).ok, false));
test('Mac job and Mac file: accepted as before', () => assert.deepEqual(ask('success', true), { ok: true, mac: true }));
for (const end of ['failure', 'cancelled', 'skipped'])
  test(`Mac job ended ${end}: refused, never read as not asked for`, () => assert.equal(ask(end, false).ok, false));
test('Mac job succeeded without its file: refused', () => assert.equal(ask('success', false).ok, false));
test('a release already published with Mac still expects its Mac file', () => {
  const names = execFileSync('python3', ['-c', `
import importlib.util, json
spec = importlib.util.spec_from_file_location('pub', 'scripts/publish_verified_release.py')
p = importlib.util.module_from_spec(spec); spec.loader.exec_module(p)
print(json.dumps(sorted(p.public_artifact_names('3.32.69172'))))`], { encoding: 'utf8' });
  assert.ok((JSON.parse(names) as string[]).some((name) => name.includes('macos')));
});

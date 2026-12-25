"""Publish a verified hosted candidate, then commit its durable versioned archive."""
import argparse
import hashlib
import json
import os
from pathlib import Path
from urllib.parse import quote
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
REPO = 'rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05'
SLUG = 'sanctissimissa'
VERSION_RE = r'[0-9]+\.[0-9]+\.[0-9]+'
SHA_RE = r'[0-9a-f]{40}'
DIGEST_RE = r'[0-9a-f]{64}'
WORKFLOWS = {
    '.github/workflows/build-all-platforms.yml': 'Run canonical release',
    '.github/workflows/hosted-native.yml': 'Hosted native releases',
}
TARGETS = {
    'android': ('arm64-release.apk', 'arm64-release.aab', 'native-debug-symbols.zip'),
    'linux': ('release.deb', 'release.rpm', 'release.AppImage'),
    'windows': ('release.exe', 'setup.exe'),
    'macos': ('release.dmg',),
    'web': ('release.zip',),
}
MAC_JOB = 'build (macos, macos-latest)'
# L.68: set once from the source run's own job list by source(); one run per process.
mac_in_run = True


def platforms():
    return tuple(p for p in TARGETS if p != 'macos' or mac_in_run)


RUN_URL = 'https://github.com/' + REPO + '/actions/runs/'
RELEASE_URL = 'https://github.com/' + REPO + '/releases/'
GIT_LIMIT = 100_000_000
SYMBOL_PART_LIMIT = 94_000_000
CLEANED_HISTORIC = '3.16.66214'
MODERN_SOURCE_MIN = (3, 17)


def modern(version):
    return tuple(map(int, version.split('.')[:2])) >= MODERN_SOURCE_MIN


def target_endings(version, platform):
    endings = TARGETS[platform]
    if platform == 'android' and modern(version):
        endings = ('universal-release.apk', 'universal-release.aab', 'native-debug-symbols.zip')
    if platform == 'windows' and tuple(map(int, version.split('.')[:2])) < (3, 16):
        endings += ('release.msi', 'unsigned.msix')
    return endings


def public_artifact_names(version):
    return {prefix(version, platform) + '-' + ending
            for platform in platforms() for ending in target_endings(version, platform)
            if ending != 'native-debug-symbols.zip'}


def public_files(version, files):
    if not modern(version) and version != CLEANED_HISTORIC:
        return files  # Immutable historical releases keep their original inventory.
    names = public_artifact_names(version) | {checksum_name(version)}
    require(names <= set(files), 'Incomplete public distribution allowlist')
    return {name: files[name] for name in sorted(names)}


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def command(*args):
    return subprocess.check_output(args, cwd=ROOT, text=True).strip()


def api(path, *, method='GET', payload=None, paginate=False, missing=False):
    args = ['gh', 'api', '--method', method, '-H', 'Accept: application/vnd.github+json',
            'repos/' + REPO + path]
    if paginate:
        args += ['--paginate', '--slurp']
    if payload is not None:
        args += ['--input', '-']
    response = subprocess.run(args, input=json.dumps(payload) if payload is not None else None,
                              text=True, capture_output=True, cwd=ROOT)
    if response.returncode:
        if missing and re.search(r'HTTP 404\b', response.stderr):
            return None
        # Do not print API error response bodies, headers or credentials.
        raise RuntimeError('GitHub API rejected ' + method + ' ' + path)
    return json.loads(response.stdout)


def pages(path, key=None):
    result = api(path, paginate=True)
    require(isinstance(result, list), 'Invalid paginated response')
    return [item for page in result for item in (page[key] if key else page)]


def sha(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def prefix(version, platform):
    return f'{SLUG}-v{version}-{platform}'


def source(run_id):
    require(re.fullmatch(r'[1-9][0-9]*', run_id), 'Invalid numeric run ID')
    require(os.environ.get('GITHUB_REPOSITORY', '').lower() == REPO,
            'Unexpected publisher repository')
    repo = api('')
    require(repo['full_name'].lower() == REPO and repo['private'] is True
            and repo['default_branch'] == 'master', 'Repository identity or privacy mismatch')
    run = api('/actions/runs/' + run_id)
    path = run['path']
    require(path in WORKFLOWS and run['name'] == WORKFLOWS[path]
            and str(run['id']) == run_id and run['repository']['id'] == repo['id']
            and run['head_repository']['id'] == repo['id']
            and run['head_branch'] == 'master' and run['event'] == 'workflow_dispatch'
            and run['run_attempt'] == 1 and run['status'] == 'completed'
            and run['conclusion'] == 'success'
            and re.fullmatch(SHA_RE, run['head_sha']),
            'Source must be a successful first-attempt canonical master dispatch')
    workflow = api('/actions/workflows/' + str(run['workflow_id']))
    require(workflow['path'] == path and workflow['name'] == WORKFLOWS[path],
            'Source workflow identity mismatch')
    jobs = pages('/actions/runs/' + run_id + '/attempts/1/jobs?per_page=100', 'jobs')
    # A complete tracked archive remains verifiable even after source-run artifacts expire.
    # Only the matching run index may bypass an exact, unexpired source inventory.
    archived = []
    for folder in (ROOT / 'dist').glob('v*'):
        match = re.fullmatch('v(' + VERSION_RE + ')', folder.name)
        if not match or not folder.is_dir() or folder.is_symlink():
            continue
        candidate_index = folder / archive_name(match[1])
        if candidate_index.is_file() and not candidate_index.is_symlink():
            try:
                data = json.loads(candidate_index.read_text(encoding='utf-8'))
            except (ValueError, OSError):
                continue
            if isinstance(data, dict) and data.get('source_run_id') == run['id']:
                archived.append(match[1])
    require(len(archived) <= 1, 'Ambiguous tracked archive for source run')
    if archived:
        # Full archive, release and Git readback validation occurs before success.
        verify_jobs(path, jobs, archived[0])
        return run, archived[0], True

    artifacts = pages('/actions/runs/' + run_id + '/artifacts?per_page=100', 'artifacts')
    versions = {m[1] for a in artifacts
                if (m := re.fullmatch(rf'{SLUG}-v({VERSION_RE})-web', a['name']))}
    require(len(versions) == 1, 'Cannot derive unique source version')
    version = versions.pop()
    verify_jobs(path, jobs, version)
    expected = {prefix(version, p) for p in platforms()} | {
        prefix(version, 'android') + '-' + target_endings(version, 'android')[0]
    }
    if modern(version):
        expected |= {f'android-native-{version}-{abi}' for abi in ANDROID_ABIS}
    require(len(artifacts) == len(expected)
            and {a['name'] for a in artifacts} == expected
            and len({a['id'] for a in artifacts}) == len(expected)
            and all(a['expired'] is False and a['size_in_bytes'] > 0 for a in artifacts),
            'Missing, expired, duplicate or unexpected source artifacts')
    return run, version, False


ANDROID_ABIS = ('arm64-v8a', 'armeabi-v7a', 'x86', 'x86_64')


def verify_jobs(path, jobs, version):
    global mac_in_run
    group = 'release / ' if path.endswith('build-all-platforms.yml') else ''
    # An absent job means Mac was not asked for; a failed one is present and is refused below.
    mac_in_run = any(j['name'] == group + MAC_JOB for j in jobs)
    expected = {group + 'reserve'} | {
        group + 'build (' + platform + ', ' + runner + ')'
        for platform, runner in [('web', 'ubuntu-24.04'), ('windows', 'windows-latest'),
                                 ('macos', 'macos-latest'), ('linux', 'ubuntu-24.04')]
        if platform in platforms()
    }
    if modern(version):
        expected |= {group + f'android-native ({abi})' for abi in ANDROID_ABIS}
        expected.add(group + 'android')
    else:
        expected.add(group + 'build (android, ubuntu-24.04)')
    require(len(jobs) == len(expected) and {j['name'] for j in jobs} == expected
            and all(j['status'] == 'completed' and j['conclusion'] == 'success' for j in jobs),
            'Incomplete or unexpected source build job set')


def archive_name(version):
    return f'{SLUG}-v{version}-archive.json'


def checksum_name(version):
    return f'{SLUG}-v{version}-SHA256SUMS.txt'


def internal_checksum_name(version):
    return f'{SLUG}-v{version}-INTERNAL-SHA256SUMS.txt'


def regular(path):
    return path.is_file() and not path.is_symlink()


def exists(path):
    # Path.exists() is false for a dangling symlink, which must still be preserved.
    return path.exists() or path.is_symlink()


def ancestor(old, new):
    result = subprocess.run(['git', 'merge-base', '--is-ancestor', old, new], cwd=ROOT)
    require(result.returncode in (0, 1), 'Cannot establish Git revision ancestry')
    return result.returncode == 0


def verify_payload(path, size, digest):
    require(regular(path) and path.stat().st_size == size and sha(path) == digest,
            'Artifact missing or SHA-256/byte-count mismatch: ' + path.name)



def verify_android_build_receipt(report, files, version, revision, code):
    triples = {
        'arm64-v8a': 'aarch64-linux-android', 'armeabi-v7a': 'armv7-linux-androideabi',
        'x86': 'i686-linux-android', 'x86_64': 'x86_64-linux-android',
    }
    profile = report['androidBuildProfile']
    require(set(profile['abis']) == set(triples) and len(profile['abis']) == len(triples)
            and set(profile['cargoTargets']) == set(triples.values())
            and len(profile['cargoTargets']) == len(triples)
            and profile['crateTypes'] == ['cdylib'] and profile['profile'] == 'release'
            and profile['source'] == 'verified independent ABI lanes',
            'Android release ABI/profile verification missing')
    native = report['androidNativeReceipts']
    require(set(native) == set(triples), 'Incomplete Android native ABI receipts')
    frontend_hashes = set()
    for abi, target in triples.items():
        receipt = native[abi]
        require(receipt['abi'] == abi and receipt['target'] == target and receipt['revision'] == revision
                and receipt['version'] == version and receipt['versionCode'] == code
                and re.fullmatch(DIGEST_RE, receipt['frontendSha256']),
                'Android native ABI receipt identity mismatch')
        frontend_hashes.add(receipt['frontendSha256'])
        names = set()
        for item in receipt['files']:
            require(re.fullmatch(r'[A-Za-z0-9_.+-]+\.so', item['name']) and item['name'] not in names
                    and type(item['bytes']) is int and item['bytes'] > 0
                    and re.fullmatch(DIGEST_RE, item['sha256']), 'Malformed ABI native file receipt')
            names.add(item['name'])
        require('libsanctissimissa_lib.so' in names, 'Missing app native library receipt')
        for stage in ('before', 'after'):
            disk = receipt['diskBytes'][stage]
            require(all(type(disk[k]) is int and disk[k] >= 0 for k in ('total', 'used', 'free'))
                    and disk['total'] > 0, 'Missing ABI disk usage receipt')
    require(len(frontend_hashes) == 1, 'Android ABI frontend digests disagree')
    smoke = report['androidApkSmoke']
    apk_name = prefix(version, 'android') + '-universal-release.apk'
    require(smoke['versionCode'] == code and smoke['apkSha256'] == files[apk_name][1],
            'Exact universal APK must match the statically verified pre-bundle APK')
    require((smoke.get('mode') == 'build-only'
             and smoke['install'] == smoke['launch'] == 'not-run'
             and not smoke.get('device'))
            or (smoke.get('mode') is None and smoke.get('device')
                and smoke['install'] == smoke['launch'] == 'passed'),
            'APK receipt must record build-only verification or historical passed device smoke')
    require(report['androidBundleVerification'] == {
        'bundletool': '1.18.2', 'manifest': 'verified', 'pageAlignment': '16K'
    } and re.fullmatch(DIGEST_RE, report['androidProductionSignerSha256']),
            'Android bundle identity/alignment or configured signer receipt absent')


def verify_local(run, version, *, archived=False):
    folder = ROOT / 'dist' / ('v' + version)
    require(folder.is_dir() and not folder.is_symlink() and not folder.parent.is_symlink(),
            'Expected real versioned project-root artifact directory')
    files, expected_names = {}, set()
    revision = code = None
    symbol_parts = {}
    for platform in platforms():
        endings = target_endings(version, platform)
        base = prefix(version, platform)
        manifest = folder / (base + '-manifest.json')
        require(regular(manifest), 'Missing platform manifest')
        report = json.loads(manifest.read_text(encoding='utf-8'))
        require(report['product'] == SLUG and report['platform'] == platform
                and report['version'] == version and report['status'] == 'built'
                and re.fullmatch(SHA_RE, report['revision'])
                and type(report['versionCode']) is int and report['versionCode'] > 0,
                'Platform manifest identity or build status mismatch')
        if revision is None:
            revision, code = report['revision'], report['versionCode']
        require(report['revision'] == revision and report['versionCode'] == code,
                'Platform revision or versionCode mismatch')
        names = {base + '-' + ending for ending in endings}
        artifacts = report['artifacts']
        require(len(artifacts) == len(endings) and {a['name'] for a in artifacts} == names,
                'Platform artifact name or count mismatch')
        for item in artifacts:
            name = item['name']
            require(Path(name).name == name and name not in expected_names
                    and type(item['bytes']) is int and item['bytes'] > 0
                    and re.fullmatch(DIGEST_RE, item['sha256']),
                    'Unsafe, duplicate or malformed manifest artifact')
            path = folder / name
            if modern(version) and name.endswith('-native-debug-symbols.zip') and item['bytes'] >= GIT_LIMIT:
                parts = retain_symbol_parts(path, item['bytes'], item['sha256'], archived=archived)
                symbol_parts[name] = parts
            if not archived or item['bytes'] < GIT_LIMIT or exists(path):
                verify_payload(path, item['bytes'], item['sha256'])
            # On archived readback only, missing oversized bytes are expected;
            # the original manifest and verified Release retain their identity.
            files[name] = (item['bytes'], item['sha256'])
        if platform == 'android' and modern(version):
            verify_android_build_receipt(report, files, version, revision, code)
        expected_names.update(names)
        expected_names.add(manifest.name)
        require(0 < manifest.stat().st_size < GIT_LIMIT, 'Invalid manifest byte count')
        files[manifest.name] = (manifest.stat().st_size, sha(manifest))
    if not archived:
        expected_names.update(name for parts in symbol_parts.values() for name, _, _ in parts)
        require({p.name for p in folder.iterdir()} == expected_names,
                'Unexpected files in versioned artifact directory')

    require(command('git', 'show', '-s', '--format=%s', revision)
            == 'build: reserve release stamp [skip ci]', 'Not a reserved release revision')
    require(ancestor(revision, 'HEAD'), 'Reserved revision is not on master')
    require(ancestor(run['head_sha'], revision), 'Source run head is not ancestor of stamp')
    version_data = json.loads(command('git', 'show', revision + ':version.json'))
    require(version_data['version'] == version and version_data['versionCode'] == code
            and command('git', 'show', revision + ':version.txt') == version
            and version_data['packageName'] == 'mba.robin.helloword',
            'Reserved revision version identity mismatch')
    checksum = folder / checksum_name(version)
    checksum_input = {name: files[name] for name in public_artifact_names(version)} if modern(version) else files
    checksum_bytes = checksum_bytes_for(checksum_input)
    create_or_verify(checksum, checksum_bytes, archived=archived)
    files[checksum.name] = (checksum.stat().st_size, sha(checksum))

    if modern(version):
        for parts in symbol_parts.values():
            for name, size, digest in parts:
                files[name] = (size, digest)
        internal_checksum = folder / internal_checksum_name(version)
        create_or_verify(internal_checksum, checksum_bytes_for(files), archived=archived)
        files[internal_checksum.name] = (internal_checksum.stat().st_size, sha(internal_checksum))

    # The canonical archive is deterministic and independent of the Release ID.
    # Its entries describe original payloads, manifests and checksums; it has no circular self-hash.
    # Historical schema 1 remains immutable, including its original URLs.
    index = folder / archive_name(version)
    doc = {
        'schema': 2 if modern(version) else 1, 'product': SLUG, 'version': version,
        'reserved_revision': revision, 'source_run_id': run['id'],
        'source_run_url': RUN_URL + str(run['id']),
        'release_url': RELEASE_URL + 'tag/v' + version,
        'entries': [archive_entry(version, name, size, digest, symbol_parts)
                    for name, (size, digest) in sorted(files.items())],
    }
    if not mac_in_run:
        doc['macos'] = 'not built'
    index_bytes = (json.dumps(doc, ensure_ascii=False, sort_keys=True, indent=2) + '\n').encode('utf-8')
    create_or_verify(index, index_bytes, archived=archived)
    files[index.name] = (index.stat().st_size, sha(index))
    require(index.stat().st_size < GIT_LIMIT, 'Oversized archive index')
    return folder, files, revision


def checksum_bytes_for(files):
    return ''.join(digest + '  ' + name + '\n'
                   for name, (_, digest) in sorted(files.items())).encode('utf-8')


def archive_entry(version, name, size, digest, symbol_parts):
    entry = {'filename': name, 'bytes': size, 'sha256': digest}
    if not modern(version):
        entry.update(storage='git+release' if size < GIT_LIMIT else 'release',
                     asset_download_url=RELEASE_URL + 'download/v' + version + '/' + quote(name, safe=''))
        return entry
    if name in symbol_parts:
        entry.update(storage='git-parts', logical_dist_path=f'dist/v{version}/{name}',
                     parts=[{'filename': part, 'bytes': n, 'sha256': h,
                             'git_path': f'dist/v{version}/{part}'} for part, n, h in symbol_parts[name]])
        return entry
    public = name in public_artifact_names(version) or name == checksum_name(version)
    require(size < GIT_LIMIT or public, 'Oversized private payload needs explicit retention: ' + name)
    entry['storage'] = ('git+release' if size < GIT_LIMIT else 'release') if public else 'git'
    if size < GIT_LIMIT:
        entry['git_path'] = f'dist/v{version}/{name}'
    if public:
        entry['asset_download_url'] = RELEASE_URL + 'download/v' + version + '/' + quote(name, safe='')
    return entry


def retain_symbol_parts(path, size, digest, *, archived):
    # Exact byte ranges, no re-encoding or archive transformation. All parts are <95 MB.
    # A successful readback verifies the complete original digest before reconstruction.
    if not archived:
        verify_payload(path, size, digest)
    records = []
    remaining = size
    ordinal = 0
    combined = hashlib.sha256()
    source = None if archived else path.open('rb')
    try:
        while remaining:
            ordinal += 1
            n = min(remaining, SYMBOL_PART_LIMIT)
            part = path.with_name(f'{path.name}.part-{ordinal:04d}')
            if source is not None:
                chunk = source.read(n)
                require(len(chunk) == n, 'Native symbol bytes truncated')
                create_or_verify(part, chunk)
            require(regular(part) and part.stat().st_size == n, 'Missing/incomplete symbol part: ' + part.name)
            h = hashlib.sha256()
            with part.open('rb') as stream:
                while chunk := stream.read(1024 * 1024):
                    combined.update(chunk)
                    h.update(chunk)
            records.append((part.name, n, h.hexdigest()))
            remaining -= n
        require(combined.hexdigest() == digest, 'Native symbol reconstruction digest mismatch')
        if source is not None:
            require(not source.read(1), 'Unexpected excess symbol bytes')
    finally:
        if source is not None:
            source.close()
    expected = {name for name, _, _ in records}
    require({p.name for p in path.parent.glob(path.name + '.part-*')} == expected,
            'Unexpected symbol part or duplicate')
    if archived and not exists(path):
        # Reconstitute at the canonical logical dist path, once all chunks were verified.
        with path.open('xb') as out:
            for name, _, _ in records:
                with (path.parent / name).open('rb') as stream:
                    while chunk := stream.read(1024 * 1024):
                        out.write(chunk)
        verify_payload(path, size, digest)
    return records


def legacy_symbol_receipt_name(version):
    return f'{SLUG}-v{version}-internal-symbols-retention.json'


def legacy_symbol_info(folder, files, *, archived):
    version = folder.name[1:]
    require(version == CLEANED_HISTORIC, 'Only the operator-cleaned historical release is eligible')
    name = prefix(version, 'android') + '-native-debug-symbols.zip'
    size, digest = files[name]
    parts = retain_symbol_parts(folder / name, size, digest, archived=archived)
    receipt = folder / legacy_symbol_receipt_name(version)
    document = {
        'schema': 1, 'version': version, 'original_filename': name,
        'logical_dist_path': f'dist/v{version}/{name}', 'bytes': size, 'sha256': digest,
        'parts': [{'filename': part, 'bytes': n, 'sha256': h} for part, n, h in parts],
    }
    create_or_verify(receipt, (json.dumps(document, sort_keys=True, indent=2) + '\n').encode('utf-8'),
                     archived=archived)
    return receipt, [folder / part for part, _, _ in parts]


def verify_legacy_symbol_retention(folder, files):
    return legacy_symbol_info(folder, files, archived=True)


def create_or_verify(path, content, *, archived=False):
    if archived or exists(path):
        require(regular(path) and path.read_bytes() == content,
                'Refusing to replace conflicting archive file: ' + str(path))
        return
    with path.open('xb') as out:
        out.write(content)


def tag_revision(tag, *, missing=False):
    ref = api('/git/ref/tags/' + tag, missing=missing)
    if ref is None:
        return None
    require(ref['ref'] == 'refs/tags/' + tag, 'Unexpected release tag ref')
    obj = ref['object']
    # GitHub creates a lightweight tag; do not accept or change an unexpected tag object.
    require(obj['type'] == 'commit' and re.fullmatch(SHA_RE, obj['sha']), 'Unexpected tag object')
    return obj['sha']


def verify_assets(release_id, files, version, *, complete, published=False):
    existing = pages('/releases/' + str(release_id) + '/assets?per_page=100')
    names = [asset['name'] for asset in existing]
    require(len(names) == len(set(names)) and set(names) <= set(files),
            'Duplicate or unexpected remote release asset')
    for asset in existing:
        size, digest = files[asset['name']]
        require(asset['state'] == 'uploaded' and asset['size'] == size
                and asset.get('digest') == 'sha256:' + digest
                and (not published or asset['browser_download_url'] == (
                    RELEASE_URL + 'download/v' + version + '/' + quote(asset['name'], safe=''))),
                'Remote asset SHA-256/size mismatch or missing digest: ' + asset['name'])
    if complete:
        require(set(names) == set(files), 'Release asset inventory incomplete')
    return set(names)


def publish(run, version, folder, files, revision, *, verify_only=False):
    tag = 'v' + version
    title = 'SanctissiMissa ' + tag + ' — build candidate'
    url = RUN_URL + str(run['id'])
    legacy_body = ('Build-verified candidate only. Installation, paid purchase and deployment acceptance '
            'are not established. Windows unsigned MSIX is verification-only. No site deployment '
            'or Google Play upload.\n\nSource workflow: ' + url + '\n\nReserved revision: ' + revision
            + '\n\nAssets include original stamped platform files, five manifests, SHA-256 checksums and the archive index.')
    body = ('SanctissiMissa ' + tag + ' — build candidate.\n\n'
            'APK, AAB and desktop/web distribution packages are provided with SHA-256 checksums. '
            'Installation and paid purchase acceptance are not yet established.') if modern(version) else legacy_body
    assets = public_files(version, files)
    existing = [r for r in pages('/releases?per_page=100') if r['tag_name'] == tag]
    require(len(existing) <= 1, 'Ambiguous existing candidate release')
    tagged = tag_revision(tag, missing=True)
    require(tagged is None or tagged == revision, 'Existing release tag targets another revision')

    if existing:
        release = existing[0]
    else:
        require(version != CLEANED_HISTORIC, 'Cleaned historical release must already exist')
        require(not verify_only, 'Tracked archive has no matching GitHub Release')
        release = api('/releases', method='POST', payload={
            'tag_name': tag, 'target_commitish': revision, 'name': title, 'body': body,
            'draft': True, 'prerelease': True, 'make_latest': 'false',
        })
    # The operator already edited v3.16 customer notes; never rewrite them or restore excluded assets.
    def valid_notes(release):
        if version == CLEANED_HISTORIC:
            notes = release.get('body') or ''
            return release['draft'] is False and RUN_URL not in notes and 'Reserved revision:' not in notes
        return release['body'] == body

    require(release['tag_name'] == tag and release['target_commitish'] == revision
            and release['name'] == title and valid_notes(release)
            and release['prerelease'] is True, 'Conflicting release identity or promotion')
    release_id = release['id']
    if release['draft'] is True:
        require(not verify_only, 'Tracked archive references an unpublished draft')
        mounted = verify_assets(release_id, assets, version, complete=False)
        for name in sorted(set(assets) - mounted):
            # No --clobber: existing bytes are never deleted or replaced.
            subprocess.run(['gh', 'release', 'upload', tag, str(folder / name), '--repo', REPO],
                           cwd=ROOT, check=True)
        verify_assets(release_id, assets, version, complete=True)
        require(tag_revision(tag, missing=True) in (None, revision), 'Tag changed during upload')
        release = api('/releases/' + str(release_id), method='PATCH',
                      payload={'draft': False, 'prerelease': True, 'make_latest': 'false'})
    release = api('/releases/' + str(release_id))
    require(release['draft'] is False and release['prerelease'] is True
            and release['name'] == title and valid_notes(release)
            and release['tag_name'] == tag and release['target_commitish'] == revision
            and tag_revision(tag) == revision
            and release['html_url'] == RELEASE_URL + 'tag/' + tag,
            'Publication identity or tag verification failed')
    verify_assets(release_id, assets, version, complete=True, published=True)
    latest = api('/releases/latest', missing=True)
    require(latest is None or latest['id'] != release_id, 'Candidate became latest release')
    return release['html_url']



def rel(path):
    return str(path.relative_to(ROOT))


def index_entry(path, *, tree=None):
    """Return Git mode and object ID, including dangling symbolic links."""
    if tree is None:
        row = command('git', 'ls-files', '--stage', '--', rel(path))
        if not row:
            return None
        header, name = row.split('\t', 1)
        mode, oid, stage = header.split()
        require(stage == '0', 'Unmerged archive index entry')
    else:
        row = command('git', 'ls-tree', tree, '--', rel(path))
        if not row:
            return None
        header, name = row.split('\t', 1)
        mode, _, oid = header.split()
    require(name == rel(path), 'Unexpected Git archive path')
    return mode, oid


def blob_matches(path, *, tree=None, link=False):
    entry = index_entry(path, tree=tree)
    require(entry is not None, 'Missing Git archive entry: ' + rel(path))
    mode, oid = entry
    if link:
        require(path.is_symlink() and mode == '120000'
                and command('git', 'cat-file', 'blob', oid) == os.readlink(path),
                'Git symbolic link mismatch: ' + rel(path))
    else:
        require(regular(path) and path.stat().st_size < GIT_LIMIT
                and mode in ('100644', '100755')
                and oid == command('git', 'hash-object', '--no-filters', rel(path))
                and int(command('git', 'cat-file', '-s', oid)) == path.stat().st_size,
                'Git blob mismatch or filter/size violation: ' + rel(path))


def link_artifact(folder, name, *, archived):
    link = folder.parent / name
    target = folder.name + '/' + name
    if not archived and not exists(link):
        link.symlink_to(target)
    require(link.is_symlink() and os.readlink(link) == target,
            'Refusing to replace conflicting root artifact: ' + rel(link))
    # In a publisher with real payloads all links must resolve. On readback
    # an oversized release-only payload can be absent until hydrated.
    if not archived or exists(folder / name):
        require(link.is_file() and link.samefile(folder / name),
                'Root artifact link does not resolve: ' + rel(link))
    return link


def known_reservation(folder, version):
    index = folder / archive_name(version)
    if not regular(index) or folder.is_symlink():
        return None
    try:
        doc = json.loads(index.read_text(encoding='utf-8'))
        revision = doc.get('reserved_revision', '')
        if (doc.get('schema') in (1, 2) and doc.get('product') == SLUG
                and doc.get('version') == version and isinstance(revision, str)
                and re.fullmatch(SHA_RE, revision)
                and subprocess.run(['git', 'cat-file', '-e', revision + '^{commit}'],
                                   cwd=ROOT).returncode == 0
                and command('git', 'show', '-s', '--format=%s', revision)
                == 'build: reserve release stamp [skip ci]'
                and command('git', 'show', revision + ':version.txt') == version
                and ancestor(revision, 'HEAD')):
            return revision
    except (ValueError, OSError, AttributeError, subprocess.CalledProcessError):
        pass
    return None


def update_latest(folder, revision):
    """Repoint only latest, never an older version directory or stamped link."""
    latest = folder.parent / 'latest'
    if not exists(latest):
        latest.symlink_to(folder.name)
        return latest
    require(latest.is_symlink(), 'Refusing to replace non-symlink dist/latest')
    current = os.readlink(latest)
    match = re.fullmatch('v(' + VERSION_RE + ')', current)
    require(match is not None, 'Refusing to replace unrelated dist/latest')
    if current == folder.name:
        require(latest.is_dir() and latest.samefile(folder), 'Invalid current dist/latest')
        return latest
    prev_revision = known_reservation(folder.parent / current, match[1])
    if not prev_revision or prev_revision == revision or not ancestor(prev_revision, revision):
        print('Preserving dist/latest: candidate is older or chronology is unestablished')
        return None

    # Atomic symlink replacement. Never unlink or replace any version directory.
    replacement = folder.parent / ('.latest-' + folder.name + '-' + str(os.getpid()))
    replacement.symlink_to(folder.name)
    os.replace(replacement, latest)
    require(latest.is_dir() and latest.samefile(folder), 'Updated dist/latest does not resolve')
    return latest


def archive_paths(folder, files, *, archived):
    """Validate the complete tracked/Release split; return exact Git path scope."""
    names = sorted(files)
    version = folder.name[1:]
    big = {name for name, (size, _) in files.items() if size >= GIT_LIMIT}
    require(all(name not in (archive_name(folder.name[1:]), checksum_name(folder.name[1:]),
                                 internal_checksum_name(folder.name[1:]))
                and not name.endswith('-manifest.json') for name in big),
            'Only oversized binary payloads may be retained outside ordinary Git blobs')
    ignore = folder / '.gitignore'
    create_or_verify(ignore, ''.join('/' + name + '\n' for name in sorted(big)).encode('utf-8'),
                     archived=archived)
    readme = folder.parent / 'README.md'
    require(regular(readme) and index_entry(readme, tree='HEAD') is not None,
            'Tracked dist/README.md is absent or not a regular file')
    tracked = [ignore, readme]
    allowed_entries = set(names) | {'.gitignore'}
    if version == CLEANED_HISTORIC and archived and regular(folder / legacy_symbol_receipt_name(version)):
        receipt, retained = verify_legacy_symbol_retention(folder, files)
        tracked += retained + [receipt]
        allowed_entries |= {p.name for p in retained + [receipt]}
    require({p.name for p in folder.iterdir()} <= allowed_entries,
            'Unexpected file in versioned archive')
    for name in names:
        path = folder / name
        if name in big:
            require(index_entry(path) is None, 'Oversized payload must not be tracked: ' + name)
        else:
            verify_payload(path, *files[name])
            tracked.append(path)
        link = link_artifact(folder, name, archived=archived)
        tracked.append(link)
    if archived:
        expected = {rel(p) for p in tracked if p.parent == folder}
        actual = set(command('git', 'ls-tree', '-r', '--name-only', 'HEAD', '--', rel(folder)).splitlines())
        require(expected == actual, 'Versioned Git archive does not contain the exact tracked file set')
    return tracked


def verify_git_tree(paths, tree):
    for path in paths:
        blob_matches(path, tree=tree, link=path.is_symlink())


def fetch_master():
    # No force, reset, clean, or tag updates. Only inspect current canonical history.
    subprocess.run(['git', 'fetch', '--no-tags', 'origin',
                    'refs/heads/master:refs/remotes/origin/master'], cwd=ROOT, check=True)
    return command('git', 'rev-parse', 'refs/remotes/origin/master')


def verify_remote_tree(commit, paths):
    remote = fetch_master()
    require(ancestor(commit, remote), 'Archive commit is not in remote master history')
    for path in paths:
        require(index_entry(path, tree=remote) == index_entry(path, tree=commit),
                'Remote archive tree readback differs: ' + rel(path))
    print('Verified archive tree on remote master ' + remote)
    return remote


def staged_changes():
    data = subprocess.check_output(['git', 'diff', '--cached', '--name-status',
                                    '--no-renames', '-z'], cwd=ROOT, text=True)
    fields = data.split('\0')[:-1]
    require(len(fields) % 2 == 0, 'Unexpected staged archive changes')
    return dict(zip(fields[1::2], fields[::2]))


def commit_archive(folder, files, revision):
    require(not staged_changes(), 'Refusing to mix pre-existing staged changes into archive')
    base = command('git', 'rev-parse', 'HEAD')
    paths = archive_paths(folder, files, archived=False)
    latest = update_latest(folder, revision)
    if latest is not None:
        paths.append(latest)
    scope = {rel(p) for p in paths}
    for path in paths:
        if not path.is_symlink():
            attr = command('git', 'check-attr', 'filter', '--', rel(path))
            require(attr.endswith(': filter: unspecified') or attr.endswith(': filter: unset'),
                    'Unexpected Git filter for archive file: ' + rel(path))
    subprocess.run(['git', 'add', '--', *sorted(scope)], cwd=ROOT, check=True)
    changes = staged_changes()
    require(changes and set(changes) <= scope
            and all(status == 'A' or (name == 'dist/latest' and status == 'M')
                    for name, status in changes.items()),
            'Archive staging contains a deletion, overwrite or unrelated path')
    for path in paths:
        blob_matches(path, link=path.is_symlink())

    subprocess.run(['git', 'config', 'user.name', 'github-actions[bot]'], cwd=ROOT, check=True)
    subprocess.run(['git', 'config', 'user.email',
                    '41898282+github-actions[bot]@users.noreply.github.com'], cwd=ROOT, check=True)
    subprocess.run(['git', 'commit', '-m', 'build: retain verified archive ' + folder.name + ' [skip ci]'],
                   cwd=ROOT, check=True)
    # Fetch before every normal push. If master advances, replay only this scoped
    # commit onto its newer tip, and only if none of its intended paths overlap.
    # A conflicting change is preserved and causes a loud failure.
    for _ in range(3):
        remote = fetch_master()
        require(ancestor(base, remote), 'Canonical master history diverged from archive base')
        if remote != base:
            incoming = command('git', 'diff', '--name-only', '--no-renames', base, remote)
            require(not ((scope - {'dist/README.md'}) & set(incoming.splitlines())),
                    'Concurrent master change overlaps archive paths')
            # Also refuse to integrate a concurrent deletion of an older archive path.
            delta = command('git', 'diff', '--name-only', '--diff-filter=D', '--no-renames',
                            base, remote, '--', 'dist')
            require(not delta, 'Concurrent master deletes prior archive content')
            subprocess.run(['git', 'rebase', '--onto', remote, base], cwd=ROOT, check=True)
            base = remote
        commit = command('git', 'rev-parse', 'HEAD')
        verify_git_tree(paths, commit)
        result = subprocess.run(['git', 'push', 'origin', 'HEAD:refs/heads/master'], cwd=ROOT)
        if result.returncode == 0:
            verify_remote_tree(commit, paths)
            return commit
    raise RuntimeError('Archive push did not complete; verified Release retained for retry')


def commit_legacy_symbol_retention(folder, files):
    # Append only: retain the operator-removed 3.16 symbol ZIP by immutable parts.
    # The previous release asset set, schema-1 index, checksums and manifests stay unchanged.
    require(not staged_changes(), 'Refusing to mix existing staged changes into symbol retention')
    base = command('git', 'rev-parse', 'HEAD')
    receipt, parts = legacy_symbol_info(folder, files, archived=False)
    paths = parts + [receipt]
    scope = {rel(p) for p in paths}
    for p in paths:
        require(index_entry(p) is None, 'Conflicting existing historical symbol retention: ' + rel(p))
        attr = command('git', 'check-attr', 'filter', '--', rel(p))
        require(attr.endswith(': filter: unspecified') or attr.endswith(': filter: unset'),
                'Unexpected Git filter for historic symbol part')
    subprocess.run(['git', 'add', '--', *sorted(scope)], cwd=ROOT, check=True)
    changes = staged_changes()
    require(set(changes) == scope and all(status == 'A' for status in changes.values()),
            'Historical symbol retention must only append new files')
    for p in paths:
        blob_matches(p)
    subprocess.run(['git', 'config', 'user.name', 'github-actions[bot]'], cwd=ROOT, check=True)
    subprocess.run(['git', 'config', 'user.email',
                    '41898282+github-actions[bot]@users.noreply.github.com'], cwd=ROOT, check=True)
    subprocess.run(['git', 'commit', '-m', 'build: retain historical native symbols [skip ci]'], cwd=ROOT, check=True)
    for _ in range(3):
        remote = fetch_master()
        require(ancestor(base, remote), 'Canonical master diverged during historic symbol retention')
        if remote != base:
            incoming = command('git', 'diff', '--name-only', '--no-renames', base, remote)
            require(not (scope & set(incoming.splitlines())), 'Concurrent historic symbol retention overlaps')
            subprocess.run(['git', 'rebase', '--onto', remote, base], cwd=ROOT, check=True)
            base = remote
        commit = command('git', 'rev-parse', 'HEAD')
        verify_git_tree(paths, commit)
        if subprocess.run(['git', 'push', 'origin', 'HEAD:refs/heads/master'], cwd=ROOT).returncode == 0:
            verify_remote_tree(commit, paths)
            return commit
    raise RuntimeError('Historical symbol retention push did not complete')


def verify_archived(folder, files, revision):
    paths = archive_paths(folder, files, archived=True)
    latest = folder.parent / 'latest'
    require(latest.is_symlink() and re.fullmatch('v' + VERSION_RE, os.readlink(latest)),
            'Missing or unrelated archived dist/latest')
    target = os.readlink(latest)
    if target == folder.name:
        require(latest.is_dir() and latest.samefile(folder), 'Archived dist/latest does not resolve')
    else:
        prev = known_reservation(folder.parent / target, target[1:])
        require(not prev or prev == revision or not ancestor(prev, revision),
                'Archived dist/latest incorrectly points to a known older reservation')
    paths.append(latest)
    # Git readback is mandatory even when no source archive is downloaded.
    verify_git_tree(paths, 'HEAD')
    commit = command('git', 'log', '-1', '--format=%H', '--', rel(folder / archive_name(folder.name[1:])))
    require(re.fullmatch(SHA_RE, commit) and ancestor(revision, commit),
            'Cannot establish archive commit identity')
    remote = fetch_master()
    require(ancestor(commit, remote), 'Archive commit is not in remote master history')
    # Check the current checkout's exact tree, including possibly newer latest.
    for path in paths:
        require(index_entry(path, tree=remote) == index_entry(path, tree='HEAD'),
                'Remote archive tree readback differs: ' + rel(path))
    print('Verified existing archive tree on remote master ' + remote)
    return commit



def verified_build_receipt(run, version, revision, files):
    # This receipt records fully verified immutable build bytes from Actions,
    # not successful delivery of a Release or complete durable archive.
    receipt = ROOT / 'dist' / f'{SLUG}-v{version}-verified-build.json'
    doc = {
        'schema': 1, 'product': SLUG, 'version': version,
        'reserved_revision': revision, 'source_run_id': run['id'],
        'inventory_sha256': hashlib.sha256(checksum_bytes_for(files)).hexdigest(),
        'disposition': 'verified-build-only',
    }
    data = (json.dumps(doc, sort_keys=True, indent=2) + '\n').encode('utf-8')
    create_or_verify(receipt, data)
    if index_entry(receipt):
        blob_matches(receipt, tree='HEAD')
        commit = command('git', 'log', '-1', '--format=%H', '--', rel(receipt))
        verify_remote_tree(commit, [receipt])
        return commit
    require(not staged_changes(), 'Refusing to mix existing staged changes into build receipt')
    base = command('git', 'rev-parse', 'HEAD')
    subprocess.run(['git', 'config', 'user.name', 'github-actions[bot]'], cwd=ROOT, check=True)
    subprocess.run(['git', 'config', 'user.email',
                    '41898282+github-actions[bot]@users.noreply.github.com'], cwd=ROOT, check=True)
    subprocess.run(['git', 'add', '-f', '--', rel(receipt)], cwd=ROOT, check=True)
    require(staged_changes() == {rel(receipt): 'A'}, 'Unexpected build receipt staging scope')
    blob_matches(receipt)
    subprocess.run(['git', 'commit', '-m', 'build: verify immutable hosted build ' + version + ' [skip ci]'],
                   cwd=ROOT, check=True)
    for _ in range(3):
        remote = fetch_master()
        require(ancestor(base, remote), 'Canonical master diverged during build receipt')
        if remote != base:
            require(not index_entry(receipt, tree=remote), 'Conflicting concurrent build receipt')
            subprocess.run(['git', 'rebase', '--onto', remote, base], cwd=ROOT, check=True)
            base = remote
        commit = command('git', 'rev-parse', 'HEAD')
        verify_git_tree([receipt], commit)
        if subprocess.run(['git', 'push', 'origin', 'HEAD:refs/heads/master'], cwd=ROOT).returncode == 0:
            verify_remote_tree(commit, [receipt])
            return commit
    raise RuntimeError('Verified build receipt push incomplete')

def source_version_at(tree):
    value = command('git', 'show', tree + ':version.txt')
    require(re.fullmatch(r'[0-9]+\.[0-9]+(?:\.[0-9]+)?', value), 'Invalid working-source version')
    return value


def verified_next_source(version, revision, build_commit, remote):
    receipt_path = 'dist/' + SLUG + '-v' + version + '-next-development.json'
    value = source_version_at(remote)
    current_minor = tuple(map(int, value.split('.')[:2]))
    built_minor = tuple(map(int, version.split('.')[:2]))
    if current_minor <= built_minor:
        return None
    metadata = json.loads(command('git', 'show', remote + ':version.json'))
    metadata_version = metadata['version']
    require(re.fullmatch(VERSION_RE, metadata_version)
            and metadata['versionCode'] == int(metadata_version.split('.')[0]) * 1000000
                + int(metadata_version.split('.')[1]),
            'Later working-source metadata is invalid')
    if re.fullmatch(VERSION_RE, value):
        require(value == metadata_version, 'Later working-source version mirrors differ')
    else:
        require(tuple(map(int, metadata_version.split('.')[:2])) < current_minor,
                'Later pending source reservation contradicts its previous release metadata')
    receipt_entry = command('git', 'ls-tree', remote, '--', receipt_path)
    if receipt_entry:
        receipt = json.loads(command('git', 'show', remote + ':' + receipt_path))
        reserved = receipt['nextSourceVersion']
        require(receipt['artifactVersion'] == version and receipt['artifactRevision'] == revision
                and receipt['verifiedBuildCommit'] == build_commit
                and receipt['disposition'] == 'next-development-only'
                and re.fullmatch(VERSION_RE, reserved)
                and tuple(map(int, reserved.split('.')[:2])) == (built_minor[0], built_minor[1] + 1)
                and receipt['nextSourceVersionCode'] == built_minor[0] * 1000000 + built_minor[1] + 1
                and re.fullmatch(SHA_RE, receipt['priorSourceCommit'])
                and ancestor(build_commit, receipt['priorSourceCommit'])
                and ancestor(receipt['priorSourceCommit'], remote)
                and tuple(map(int, reserved.split('.')[:2])) <= current_minor,
                'Next-development receipt is invalid or not in verified master ancestry')
        return 'Reserved ' + reserved + '; current working source ' + value + '.'
    # A competing reservation (including an explicit pending source increment)
    # wins. Its actual tracked version and metadata above are verified, not inferred
    # from a release title. Never stamp a second time to manufacture a receipt.
    return 'Preserved independently advanced working source ' + value + '.'


def reserve_next_development(version, revision, build_commit):
    remote = fetch_master()
    require(ancestor(build_commit, remote), 'Verified build receipt not in canonical master')
    result = verified_next_source(version, revision, build_commit, remote)
    if result:
        return result
    require(source_version_at(remote) == version, 'Canonical working source is not this artifact stamp')
    head = command('git', 'rev-parse', 'HEAD')
    if head != remote:
        require(ancestor(head, remote), 'Publisher checkout diverged from canonical master')
        subprocess.run(['git', 'merge', '--ff-only', remote], cwd=ROOT, check=True)
    # The canonical stamper performs a second remote CAS, scopes the stamp and
    # receipt commit to mirrors, and normal-pushes exactly once. The publisher
    # never stamps independently and never rebuilds.
    completed = subprocess.run(
        ['python', 'scripts/release.py', '--reserve-next', '--expected-version', version,
         '--expected-head', remote, '--verified-build', build_commit, '--verified-revision', revision],
        cwd=ROOT)
    latest = fetch_master()
    require(ancestor(build_commit, latest), 'Verified build receipt lost from canonical master')
    result = verified_next_source(version, revision, build_commit, latest)
    require(result is not None, 'Next source reservation incomplete; verified build receipt retained')
    if completed.returncode:
        # Never replay a local unpushed losing stamp as part of the archive commit.
        require(ancestor(command('git', 'rev-parse', 'HEAD'), latest),
                'Concurrent source won CAS; local losing commit must not be published. Retry against canonical master.')
        print('Concurrent advancement won the source reservation CAS; no retry bump.')
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('phase', choices=('inventory', 'publish'))
    args = parser.parse_args()
    run_id = os.environ['SOURCE_RUN_ID']
    run, version, archived = source(run_id)
    if args.phase == 'inventory':
        folder = ROOT / 'dist' / ('v' + version)
        require(not folder.parent.is_symlink() and (archived or not exists(folder)),
                'Refusing to overwrite an existing artifact directory')
        recovery = archived and version == CLEANED_HISTORIC and not regular(folder / legacy_symbol_receipt_name(version))
        if recovery:
            source_artifacts = pages('/actions/runs/' + run_id + '/artifacts?per_page=100', 'artifacts')
            available = [a for a in source_artifacts if a['name'] == prefix(version, 'android')
                         and a['expired'] is False and a['size_in_bytes'] > 0]
            require(len(available) == 1, 'Historical native symbols require the original verified Android artifact')
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as out:
            print('version=' + version, file=out)
            print('archived=' + ('true' if archived else 'false'), file=out)
            print('recover_cleaned_symbols=' + ('true' if recovery else 'false'), file=out)
        return
    require(os.environ.get('SOURCE_VERSION') == version, 'Artifact source version changed')
    folder, files, revision = verify_local(run, version, archived=archived)
    source_result = None
    if modern(version):
        build_commit = verified_build_receipt(run, version, revision, files)
        source_result = reserve_next_development(version, revision, build_commit)
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as out:
            print(f'Verified immutable build {version} (receipt {build_commit}). {source_result}', file=out)
    url = publish(run, version, folder, files, revision, verify_only=archived)
    commit = (verify_archived(folder, files, revision) if archived
              else commit_archive(folder, files, revision))
    if version == CLEANED_HISTORIC and archived and not regular(folder / legacy_symbol_receipt_name(version)):
        commit = commit_legacy_symbol_retention(folder, files)
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as out:
        print(f'### Published and archived build candidate: [{version}]({url})', file=out)
        print(f'Source: [run {run_id}]({RUN_URL}{run_id}); reserved revision: {revision}.', file=out)
        print(f'Verified {len(public_files(version, files))} distribution asset names, sizes '
              'and SHA-256 digests, including unarchived APK. Not latest; acceptance remains pending.', file=out)
        print(f'Git archive: [{folder.name}](https://github.com/{REPO}/tree/{commit}/dist/{folder.name}); '
              f'archive commit {commit}. Verified on remote master.', file=out)
        if modern(version):
            print('Only customer distribution assets are attached; manifests, complete checksums, '
                  'native debug symbols (bounded Git parts if needed) and provenance remain in dist.', file=out)
        elif version == CLEANED_HISTORIC:
            print('Historical v3.16 index retained unchanged; customer assets verified against cleaned '
                  'allowlist. Original native symbols retained by bounded Git parts with separate receipt.', file=out)
        else:
            print('Historical oversized payloads remain original Release assets; original index retained.', file=out)
    print('Verified published candidate and Git archive: ' + url)


if __name__ == '__main__':
    main()

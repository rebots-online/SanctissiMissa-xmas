"""Release controller shared by both Lite apps. Run from the repository root."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
import platform
import re
import shutil
import ssl
import subprocess
import sys
import contextlib
import tempfile
import time
import zipfile

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
SAM = (ROOT / 'scripts/stamp-version.mjs').is_file()
SLUG = 'sanctissimissa' if SAM else 'enzime'
APP = 'mba.robin.helloword' if SAM else 'mba.robin.enzime'
PLATFORMS = ('web', 'linux', 'windows', 'macos', 'android')
DIST = ROOT / 'dist'
GRADLE = ROOT / 'src-tauri/gen/android'
CREDENTIAL_NAMES = ('ANDROID_KEYSTORE_BASE64', 'ANDROID_KEYSTORE_PASSWORD',
                    'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD')
SECRETS = {k: os.environ.pop(k, '') for k in CREDENTIAL_NAMES}


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def run(*args, read=False, env=None, network=False):
    if os.name == 'nt' and args[0] in ('npm', 'pnpm', 'npx'):
        args = (shutil.which(args[0] + '.cmd') or args[0], *args[1:])
    for attempt in range(3 if network else 1):
        try:
            return subprocess.run(args, check=True, text=True, env=env,
                                  stdout=subprocess.PIPE if read else None).stdout
        except subprocess.CalledProcessError:
            if not network or attempt == 2:
                raise
            time.sleep(2 ** attempt)


def git(*args):
    return run('git', *args, read=True).strip()


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def approved_corpus():
    # One place names the approved missal.db: scripts/sync-db.mjs.
    text = (ROOT / 'scripts/sync-db.mjs').read_text()
    found = re.findall(r"^const expected = '([0-9a-f]{64})';$", text, re.M)
    require(len(found) == 1, 'scripts/sync-db.mjs does not name one approved corpus')
    return found[0]


def meta():
    data = json.loads(Path('version.json').read_text())
    v = data['version']
    require(re.fullmatch(r'\d+\.\d+\.\d+', v) and
            Path('version.txt').read_text().strip() == v, 'Version mirrors disagree')
    major, minor, _ = map(int, v.split('.'))
    require(data['versionCode'] == major * (1000000 if SAM else 100000) + minor
            and data['packageName'] == APP, 'Unexpected package or version code')
    return data


RUN_SUBJECT = 'build: run {} [skip ci]'
RAISE_SUBJECT = 'build: reserve next development version [skip ci]'
RUN_PLATFORMS = ('web', 'android', 'windows', 'linux')  # §L.72.2, in this order on one machine
ARTIFACT_COUNT = {'android': 3, 'linux': 3, 'windows': 2 if SAM else 3, 'macos': 1, 'web': 1}
RUN_REF = 'refs/release-runs/'
FINISH_REF = 'refs/release-finish/'


def write_version(mode):
    """Write every version file of the current directory's checkout; return its metadata and files (§L.72.3)."""
    for mirror in ('version.txt', 'version.json'):
        if not Path(mirror).exists():
            Path(mirror).write_bytes(subprocess.check_output(['git','show','HEAD:'+mirror]))
    source_version = Path('version.txt').read_text().strip()
    if SAM and re.fullmatch(r'\d+\.\d+', source_version):
        old = json.loads(Path('version.json').read_text())
        require(re.fullmatch(r'\d+\.\d+\.\d+', old['version'])
                and old['packageName'] == APP, 'Invalid previous release metadata')
        source_major, source_minor = map(int, source_version.split('.'))
        require(source_major * 1000000 + source_minor > old['versionCode'],
                'Source reservation must advance the previous release')
    else:
        old = meta()
    lock = 'src-tauri/Cargo.lock' if SAM else 'Cargo.lock'
    files = ['version.txt', 'version.json', 'package.json', 'src-tauri/tauri.conf.json', lock]
    files += (['src-tauri/Cargo.toml', 'package-lock.json', 'Package.appxmanifest']
              if SAM else ['Cargo.toml', 'src-tauri/gen/android/tauri.properties'])
    files = [p for p in files if git('ls-files', '--', p)]
    # Do not let a scoped stamp commit sweep up an operator's manifest edits.
    conflicts = git('status', '--porcelain', '--', *files)
    require(not conflicts, 'Conflicting edits in managed stamp files: ' + conflicts)
    # Preserve a legacy freeze for diagnosis. Never source a checkout as shell code.
    freeze = Path('release.lock')
    if freeze.exists():
        require(not git('ls-files', '--', 'release.lock'), 'Resolve tracked release lock first')
        outbox = Path.home() / 'outbox' / SLUG
        outbox.mkdir(parents=True, exist_ok=True)
        shutil.move(freeze, outbox / ('release.lock.' + str(time.time_ns())))
    if SAM:
        run('node', 'scripts/stamp-version.mjs', mode)
    else:
        run('bash', 'scripts/update-version.sh')
    data = meta()
    floor = old['versionCode']
    if SAM and re.fullmatch(r'\d+\.\d+', source_version):
        floor = max(floor, source_major * 1000000 + source_minor)
    require(data['versionCode'] >= floor + (mode == 'raise'), 'Version code did not come out as asked')
    semver = '.'.join(str(int(x)) for x in data['version'].split('.'))
    # Keep display padding in version.txt; Cargo, npm and Tauri require valid SemVer.
    for name in ('package.json', 'src-tauri/tauri.conf.json', 'package-lock.json'):
        if name not in files:
            continue
        path = Path(name)
        obj = json.loads(path.read_text())
        obj['version'] = semver
        if name == 'package-lock.json' and '' in obj.get('packages', {}):
            obj['packages']['']['version'] = semver
        if name.endswith('tauri.conf.json'):
            obj.setdefault('bundle', {}).setdefault('android', {}).update(
                versionCode=data['versionCode'], autoIncrementVersionCode=False)
        path.write_text(json.dumps(obj, indent=2, ensure_ascii=False) + '\n')
    toml = Path('src-tauri/Cargo.toml' if SAM else 'Cargo.toml')
    toml.write_text(re.sub(r'(?m)^version\s*=\s*"[^"]+"', 'version = "' + semver + '"',
                           toml.read_text(), count=1))
    path = Path(lock)
    name = 'sanctissimissa' if SAM else 'reader'
    updated, count = re.subn(r'(?m)(^name = "' + name + r'"\nversion = ")[^"]+"',
                             lambda m: m[1] + semver + '"', path.read_text())
    require(count == 1, 'Expected exactly one application Cargo.lock entry')
    if not SAM:
        old_workspace = re.search(r'(?m)^name = "reader"\nversion = "([^"]+)"', path.read_text())[1]
        updated = re.sub(r'(?m)(^name = "[^"]+"\nversion = ")' + re.escape(old_workspace) +
                         r'"(?!\nsource = )', lambda m: m[1] + semver + '"', updated)
    path.write_text(updated)
    return data, files


def is_ancestor(old, new):
    return subprocess.run(['git', 'merge-base', '--is-ancestor', old, new]).returncode == 0


def fetch_master():
    run('git', 'fetch', '--no-tags', 'origin', '+refs/heads/master:refs/remotes/origin/master', network=True)
    return git('rev-parse', 'refs/remotes/origin/master')


def minor_of(version):
    return tuple(map(int, version.split('.')[:2]))


def receipt_name(version):
    return f'dist/{SLUG}-v{version}-verified-build.json'


def show(revision, path):
    done = subprocess.run(['git', 'show', revision + ':' + path], capture_output=True, text=True)
    return done.stdout if done.returncode == 0 else None


def unfinished_path():
    return Path(git('rev-parse', '--path-format=absolute', '--git-path', 'lite-release-unfinished.json'))


def check_run_commit(version, revision):
    require(re.fullmatch(r'\d+\.\d+\.\d+', version or '') and re.fullmatch(r'[0-9a-f]{40}', revision or ''),
            'A run is named by its version and its commit')
    require(git('show', '-s', '--format=%s', revision) == RUN_SUBJECT.format(version)
            and git('show', revision + ':version.txt') == version, 'Not the commit of run ' + version)


def start_run():
    """§L.72.3: one commit on the newest master, which every platform builds from. Master is not pushed."""
    require(os.environ.get('GITHUB_RUN_ATTEMPT', '1') == '1', 'Dispatch a fresh workflow for retries')
    master = fetch_master()
    waiting = unfinished_path()
    if waiting.exists():
        held = json.loads(waiting.read_text())
        require(minor_of(git('show', master + ':version.txt')) > minor_of(held['version']),
                'Run ' + held['version'] + ' is complete and still waits for its finish; '
                'do that first (build_all.sh --finish)')
        waiting.unlink()
    head = git('rev-parse', 'HEAD')
    require(is_ancestor(head, master) or git('for-each-ref', '--points-at', head, RUN_REF),
            'This copy holds commits that are not on master; push them first')
    run('git', 'checkout', '--quiet', '--detach', master)
    data, files = write_version('run')
    version = data['version']
    run('git', 'commit', '--quiet', '--only', '-m', RUN_SUBJECT.format(version), '--', *files)
    revision = git('rev-parse', 'HEAD')
    run('git', 'update-ref', RUN_REF + version, revision)
    if os.getenv('GITHUB_ACTIONS') == 'true':
        run('git', 'push', 'origin', 'HEAD:refs/heads/release-run/' + os.environ['GITHUB_RUN_ID'], network=True)
    print('Run', version, revision, flush=True)
    if os.getenv('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a') as out:
            print('revision=' + revision, file=out)
            print('version=' + version, file=out)
    return revision


def complete_run(version, revision):
    """§L.72.2: every platform built, one identity, every listed file unchanged."""
    folder = DIST / ('v' + version)
    code = minor_of(version)[0] * (1000000 if SAM else 100000) + minor_of(version)[1]
    mac = (folder / f'{SLUG}-v{version}-macos-manifest.json').exists()
    inventory = {}
    for target in RUN_PLATFORMS + (('macos',) if mac else ()):
        record = folder / f'{SLUG}-v{version}-{target}-manifest.json'
        require(record.is_file(), 'Run is not complete: no manifest for ' + target)
        report = json.loads(record.read_text())
        require(report['status'] == 'built', 'Run is not complete: ' + target + ' is ' + report['status'])
        require((report['product'], report['platform'], report['version'], report['versionCode'], report['revision'])
                == (SLUG, target, version, code, revision), 'Manifest belongs to another run: ' + target)
        require(len({a['name'] for a in report['artifacts']}) == ARTIFACT_COUNT[target],
                'Run is not complete: files missing for ' + target)
        for item in report['artifacts']:
            path = folder / item['name']
            require(path.parent == folder and path.is_file() and path.stat().st_size == item['bytes']
                    and sha(path) == item['sha256'], 'File differs from its manifest: ' + item['name'])
            inventory[item['name']] = item['sha256']
    listing = ''.join(digest + '  ' + name + '\n' for name, digest in sorted(inventory.items()))
    return dict(schema=2, product=SLUG, version=version, versionCode=code, reserved_revision=revision,
                platforms=[*RUN_PLATFORMS, *(['macos'] if mac else [])],
                source_run_id=int(os.environ['SOURCE_RUN_ID']) if os.getenv('SOURCE_RUN_ID') else None,
                inventory_sha256=hashlib.sha256(listing.encode()).hexdigest(), disposition='verified-build-only')


@contextlib.contextmanager
def scratch_checkout(revision):
    """A detached temporary worktree without dist/, so files being edited here are not touched."""
    home = Path.cwd()
    place = Path(tempfile.mkdtemp(prefix='lite-finish-')) / 'tree'
    run('git', 'worktree', 'add', '--quiet', '--detach', '--no-checkout', place, revision)
    try:
        os.chdir(place)
        run('git', 'sparse-checkout', 'set', '--no-cone', '/*', '!/dist/', '!/assets/', '!/public/', '!/node_modules/')
        run('git', 'checkout', '--quiet', '--detach', revision)
        yield
    finally:
        os.chdir(home)
        run('git', 'worktree', 'remove', '--force', place)
        place.parent.rmdir()


def finish_run(version, revision, receipt, handover=False):
    """§L.72.4. With handover the commits are made here and leave as one git bundle beside the files."""
    check_run_commit(version, revision)
    path = receipt_name(version)
    for attempt in range(5):
        master = fetch_master()
        done = json.loads(show(master, path) or 'null')
        if done and done['reserved_revision'] == revision:
            unfinished_path().unlink(missing_ok=True)
            print('Run', version, 'is finished already; master carries', git('show', master + ':version.txt'))
            return
        carried = git('show', master + ':version.txt')
        if done or minor_of(carried) != minor_of(version):
            unfinished_path().unlink(missing_ok=True)
            raise RuntimeError(f'Master carries {carried}: another run took this minor. '
                               f'The files of {version} are not released')
        with scratch_checkout(master):
            run('git', 'merge', '--quiet', '--no-ff', '-m', 'build: merge run ' + version + ' [skip ci]', revision)
            Path(path).parent.mkdir(exist_ok=True)
            Path(path).write_text(json.dumps(receipt, indent=2) + '\n')
            data, files = write_version('raise')
            run('git', 'add', '--sparse', '-f', '--', path)
            run('git', 'commit', '--quiet', '--only', '-m', RAISE_SUBJECT, '--', *files, path)
            tip = git('rev-parse', 'HEAD')
            if not handover:
                pushed = subprocess.run(['git', 'push', 'origin', 'HEAD:refs/heads/master']).returncode == 0
        if handover:
            run('git', 'update-ref', FINISH_REF + version, tip)
            bundle = DIST / ('v' + version) / f'{SLUG}-v{version}-finish.bundle'
            run('git', 'bundle', 'create', bundle, RUN_REF + version, FINISH_REF + version, '^' + master)
            print('Complete. Take', bundle, 'to a copy that can push, and run scripts/finish-run.sh on it.')
            return
        if pushed:
            unfinished_path().unlink(missing_ok=True)
            fetch_master()
            print('Finished run', version + '; master carries', data['version'], tip)
            return
        print('Push', attempt + 1, 'did not go through', file=sys.stderr)
        time.sleep(min(2 ** attempt, 8) if fetch_master() == master else 0)
    raise RuntimeError('The files of ' + version + ' are good; the push failed. Repeat only build_all.sh --finish')


def finish(args):
    waiting = unfinished_path()
    if args.bundled:
        version = args.version
        revision = git('rev-parse', RUN_REF + version)
        tip = git('rev-parse', FINISH_REF + version)
        check_run_commit(version, revision)
        receipt = json.loads(show(tip, receipt_name(version)) or '{}')
        require(git('show', '-s', '--format=%s', tip) == RAISE_SUBJECT and is_ancestor(revision, tip)
                and receipt.get('version') == version and receipt.get('reserved_revision') == revision
                and receipt.get('disposition') == 'verified-build-only'
                and set(RUN_PLATFORMS) <= set(receipt.get('platforms', [])), 'The bundle does not hold a complete run')
        return finish_run(version, revision, receipt)
    if args.version:
        version, revision = args.version, args.revision
    elif waiting.exists():
        held = json.loads(waiting.read_text())
        version, revision = held['version'], held['reserved_revision']
    else:
        version, revision = meta()['version'], git('rev-parse', 'HEAD')
    check_run_commit(version, revision)
    receipt = complete_run(version, revision)
    waiting.write_text(json.dumps(receipt) + '\n')
    finish_run(version, revision, receipt, handover=os.getenv('LITE_FINISH_HANDOVER') == '1')


def signing():
    root = Path(os.getenv('ADMIN_MANUAL_ROOT', Path.home() / 'Admin-Manual'))
    candidates = [root, ROOT.parent / 'Admin-Manual', Path('/workspace/Admin-Manual')]
    vals = {k: v for k, v in SECRETS.items() if v}
    path = os.getenv('ANDROID_KEYSTORE_PATH', '')
    if vals.get('ANDROID_KEYSTORE_BASE64'):
        require(os.getenv('RUNNER_TEMP') and os.getenv('GITHUB_ACTIONS') == 'true',
                'Base64 signing input is for ephemeral Actions hosts only')
        key = Path(os.environ['RUNNER_TEMP']) / ('play-' + str(os.getpid()) + '.keystore')
        with os.fdopen(os.open(key, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'wb') as f:
            f.write(base64.b64decode(''.join(vals.pop('ANDROID_KEYSTORE_BASE64').split()), validate=True))
        path = str(key)
    if not path:
        for manual in candidates:
            directory = manual / 'CREDENTIALS/PlayStore'
            if not (directory / 'production.keystore').is_file():
                continue
            path = str(directory / 'production.keystore')
            for fn in ('signing.env', 'keystore.properties'):
                source = directory / fn
                if not source.is_file():
                    continue
                for line in source.read_text().splitlines():
                    k, sep, value = line.removeprefix('export ').partition('=')
                    k = dict(storePassword='ANDROID_KEYSTORE_PASSWORD', keyAlias='ANDROID_KEY_ALIAS',
                             keyPassword='ANDROID_KEY_PASSWORD').get(k.strip(), k.strip())
                    if sep and k in CREDENTIAL_NAMES[1:]:
                        vals.setdefault(k, value.strip().strip('"').strip("'"))
            break
    require(Path(path).is_file() and all(vals.get(k) for k in CREDENTIAL_NAMES[1:]),
            'Missing production PlayStore credentials. No unsigned Android output permitted.')
    require('debug' not in Path(path).name.lower() and 'debug' not in vals['ANDROID_KEY_ALIAS'].lower(),
            'Debug signing is prohibited')
    return dict(vals, ANDROID_KEYSTORE_PATH=str(Path(path).resolve()))


def current(path):
    link = DIST / path.name
    if not link.is_symlink() and not link.exists():
        try:
            link.symlink_to(path.relative_to(DIST))
        except OSError:
            if os.name != 'nt':
                raise
            os.link(path, link)
    require(link.is_file() and link.samefile(path), 'Invalid current link: ' + str(link))


def single(folder, pattern, since):
    files = [p for p in folder.glob(pattern) if p.is_file() and p.stat().st_mtime >= since - 2]
    require(len(files) == 1, f'Expected one fresh {pattern}, found {len(files)}')
    return files[0]



ANDROID_ABIS = {
    'arm64-v8a': ('aarch64', 'aarch64-linux-android'),
    'armeabi-v7a': ('armv7', 'armv7-linux-androideabi'),
}
ANDROID_LIB = 'libsanctissimissa_lib.so'
BUNDLETOOL_SHA256 = '378b5434cd1378bef6b2bc527b8c7f0ff2584b273830335bce54d6d0813c8584'


def stream_digest(stream):
    return hashlib.file_digest(stream, 'sha256').hexdigest()


def frontend_digest(web):
    h = hashlib.sha256()
    for path in sorted(web.rglob('*')):
        if path.is_file():
            name = path.relative_to(web).as_posix().encode()
            h.update(name + b'\0' + bytes.fromhex(sha(path)))
    return h.hexdigest()


def android_tools():
    sdk = Path(os.getenv('ANDROID_HOME') or os.environ['ANDROID_SDK_ROOT'])
    tools = max((p for p in (sdk / 'build-tools').iterdir() if re.fullmatch(r'\d+\.\d+\.\d+', p.name)),
                key=lambda p: tuple(map(int, p.name.split('.'))))
    return sdk, tools


def native_entries(package, root=''):
    return {n[len(root):] for n in package.namelist()
            if re.fullmatch(re.escape(root) + r'lib/[^/]+/[^/]+\.so', n)}


def assert_elf_alignment(stream, name):
    # Android 16 KiB compatibility applies to 64-bit native code. Check PT_LOAD
    # program-header alignment directly instead of trusting ZIP alignment alone.
    import struct
    header = stream.read(64)
    require(header[:4] == b'\x7fELF', 'Non-ELF native object: ' + name)
    if header[4] == 1:
        return
    require(header[4] == 2 and header[5] == 1, 'Unknown native ELF format: ' + name)
    phoff = struct.unpack_from('<Q', header, 32)[0]
    entsize, count = struct.unpack_from('<HH', header, 54)
    require(entsize >= 56 and 0 < count <= 1024, 'Malformed ELF headers: ' + name)
    stream.seek(phoff)
    loads = 0
    for _ in range(count):
        record = stream.read(entsize)
        require(len(record) == entsize, 'Truncated ELF header: ' + name)
        kind = struct.unpack_from('<I', record, 0)[0]
        if kind == 1:
            loads += 1
            require(struct.unpack_from('<Q', record, 48)[0] >= 16384,
                    'Native PT_LOAD segment is not 16 KiB aligned: ' + name)
    require(loads > 0, 'ELF has no loadable segment: ' + name)


def gnu_build_id(payload, name):
    # L.18: Play and the symbols archive are matched by this identifier.
    note = re.search(rb'\x04\0\0\0(.)\0\0\0\x03\0\0\0GNU\0', payload, re.S)
    require(note and note[1][0] >= 8, name + ': GNU build ID is missing')
    return payload[note.end():note.end() + note[1][0]].hex()


def verify_apk(apk, data, abis, tools):
    label = run(tools / 'aapt', 'dump', 'badging', apk, read=True)
    header = label.splitlines()[0]
    names = [data['version'], '.'.join(str(int(n)) for n in data['version'].split('.'))]
    require(any("versionName='" + n + "'" in header for n in names), 'APK version name mismatch')
    require("name='" + APP + "'" in header and
            "versionCode='" + str(data['versionCode']) + "'" in header and
            'application-debuggable' not in label, 'Android identity mismatch')
    if SAM:
        require("sdkVersion:'24'" in label and "targetSdkVersion:'36'" in label,
                'Android SDK coverage regressed')
    run(tools / 'zipalign', '-c', '-P', '16', '4', apk)
    run(tools / 'apksigner', 'verify', apk)
    with zipfile.ZipFile(apk) as package:
        entries = native_entries(package)
        require({n.split('/')[1] for n in entries} == set(abis), 'APK ABI coverage mismatch')
        app_lib = ANDROID_LIB if SAM else 'libenzime_reader_lib.so'
        for abi in abis:
            require('lib/' + abi + '/' + app_lib in entries, 'Missing native application library: ' + abi)
        if SAM:
            for entry in sorted(entries):
                with package.open(entry) as stream:
                    assert_elf_alignment(stream, entry)
    return label


def smoke_apk(apk, data):
    # An actual signed APK launch on a connected device precedes AAB creation.
    sdk, _ = android_tools()
    adb = sdk / 'platform-tools/adb'
    serial = os.getenv('ANDROID_SERIAL')
    if not serial:
        connected = [line.split()[0] for line in run(adb, 'devices', read=True).splitlines()[1:]
                     if line.endswith('\tdevice')]
        require(len(connected) == 1, 'Connect one Android device or set ANDROID_SERIAL for signed APK smoke')
        serial = connected[0]
    def device(*args, read=False):
        return run(adb, '-s', serial, *args, read=read)
    require('Success' in device('install', '-r', apk, read=True), 'Signed APK installation failed')
    installed = device('shell', 'dumpsys', 'package', APP, read=True)
    require(re.search(r'\bversionCode=' + str(data['versionCode']) + r'\b', installed),
            'Installed Android package has wrong version')
    launch = device('shell', 'cmd', 'package', 'resolve-activity', '--brief', APP, read=True).strip().splitlines()
    require(launch and launch[-1].startswith(APP + '/'), 'No launchable activity for smoke')
    launched = device('shell', 'am', 'start', '-W', '-n', launch[-1], read=True)
    require('Status: ok' in launched and 'Error:' not in launched, 'Android activity failed to launch')
    time.sleep(8)
    require(device('shell', 'pidof', APP, read=True).strip(), 'Android app did not remain running')
    return dict(device=serial, versionCode=data['versionCode'], install='passed', launch='passed',
                apkSha256=sha(apk))


def validate_bundle(aab, data):
    import urllib.request
    jar = Path(os.environ['BUNDLETOOL_JAR']) if os.getenv('BUNDLETOOL_JAR') else (
        ROOT / 'target' / ('v' + data['version']) / 'android' / 'tools' / 'bundletool-all-1.18.2.jar')
    if not jar.exists():
        jar.parent.mkdir(parents=True, exist_ok=True)
        url = 'https://github.com/google/bundletool/releases/download/1.18.2/bundletool-all-1.18.2.jar'
        with urllib.request.urlopen(url, timeout=60) as source, jar.open('xb') as dest:
            shutil.copyfileobj(source, dest)
    require(sha(jar) == BUNDLETOOL_SHA256, 'Unexpected bundletool SHA-256')
    run('java', '-jar', jar, 'validate', '--bundle=' + str(aab))
    config = run('java', '-jar', jar, 'dump', 'config', '--bundle=' + str(aab), read=True)
    require('PAGE_ALIGNMENT_16K' in config, 'Bundle does not request 16 KiB ZIP alignment')
    import xml.etree.ElementTree as ET
    root = ET.fromstring(run('java', '-jar', jar, 'dump', 'manifest',
                             '--bundle=' + str(aab), '--module=base', read=True))
    ns = '{http://schemas.android.com/apk/res/android}'
    names = [data['version'], '.'.join(str(int(n)) for n in data['version'].split('.'))]
    sdk = root.find('uses-sdk')
    require(root.get('package') == APP and root.get(ns+'versionCode') == str(data['versionCode'])
            and root.get(ns+'versionName') in names and sdk is not None
            and sdk.get(ns+'minSdkVersion') == '24' and sdk.get(ns+'targetSdkVersion') == '36',
            'AAB manifest does not match APK release identity and device coverage')
    return dict(bundletool='1.18.2', manifest='verified', pageAlignment='16K')
    
 
def apk_signer_sha256(signed):
    label = r'^[ \t]*(Signer[ \t]+#[1-9]\d*|V[1-4](?:\.\d+)?[ \t]+Signer[^:\n]*:)[ \t]+certificate'
    signers = set(re.findall(label + r'(?:[ \t]|:)', signed, re.M | re.I))
    require(signers, 'Cannot read APK signer identity from apksigner output')
    # A rotated key is printed as "Signer (minSdkVersion=...)". Never accept one silently.
    require(not re.search(r'^[ \t]*Signer[ \t]*\(', signed, re.M | re.I),
            'APK must have exactly one signing identity')
    digests = re.findall(label + r'[ \t]+SHA-256[ \t]+digest:[ \t]*([0-9a-f:]+)[ \t]*$',
                         signed, re.M | re.I)
    require(len(digests) == len(signers) and {name for name, _ in digests} == signers and
            all(re.fullmatch(r'(?:[0-9a-f]{2}:?){31}[0-9a-f]{2}', value, re.I) for _, value in digests),
            'Cannot read exactly one APK signer leaf certificate SHA-256 digest')
    numbered = [name for name in signers if '#' in name]
    values = {value.replace(':', '').lower() for _, value in digests}
    require(len(values) == 1 and (not numbered or len(signers) == 1),
            'APK must have exactly one signing identity')
    return values.pop()


def verify_android_signer(apk, aab, tools, env):
    # This checks the sole configured production keystore, not a freshly
    # generated credential. It does not imply the same certificate as Play's
    # delivered APK; that must be checked separately on the installed device.
    keytool = shutil.which('keytool')
    require(keytool, 'Production signer verification needs keytool')
    pem_re = re.compile(
        r'-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\r\n]+'
        r'-----END CERTIFICATE-----'
    )

    def cert_sha256(pem, source):
        try:
            der = ssl.PEM_cert_to_DER_cert(pem)
            require(der, f'Cannot read {source} certificate DER')
            return hashlib.sha256(der).hexdigest()
        except (ValueError, TypeError):
            raise RuntimeError(f'Cannot read {source} certificate PEM') from None

    def read_evidence(source, *args, command_env=None):
        try:
            return run(*args, env=command_env, read=True)
        except (OSError, subprocess.CalledProcessError):
            raise RuntimeError(f'Cannot extract {source} certificate evidence') from None

    # -exportcert exports just this configured alias's leaf certificate, not
    # the chain or a localized keytool fingerprint label. Password remains
    # in the existing command environment and is never put on the command line.
    store = read_evidence(
        'configured production alias', keytool, '-J-Duser.language=en',
        '-J-Duser.country=US', '-exportcert', '-rfc', '-keystore',
        env['ANDROID_KEYSTORE_PATH'], '-storepass:env', 'ANDROID_KEYSTORE_PASSWORD',
        '-alias', env['ANDROID_KEY_ALIAS'], command_env=env)
    store_certs = pem_re.findall(store)
    require(len(store_certs) == 1,
            'Cannot read exactly one configured production alias certificate PEM')
    production_digest = cert_sha256(store_certs[0], 'configured production alias')

    # AAB JAR signature verification has already passed in android(). Read
    # actual signer sections, rather than trusting the first arbitrary
    # fingerprint in a chain or timestamp certificate. The first certificate
    # belonging to each signer is its leaf. Exactly one signer is mandatory.
    jar = read_evidence(
        'AAB signer', keytool, '-J-Duser.language=en', '-J-Duser.country=US',
        '-printcert', '-rfc', '-jarfile', aab)
    signer_headers = list(re.finditer(
        r'^[ \t]*Signer[ \t]+#([1-9]\d*)[ \t]*:[ \t]*$', jar, re.M | re.I))
    require(signer_headers, 'Cannot read AAB signer sections from keytool RFC output')
    require(len(signer_headers) == 1, 'AAB must have exactly one signing identity')
    require(not pem_re.search(jar[:signer_headers[0].start()]),
            'Cannot associate AAB certificate PEM with its signer section')
    signer_certs = pem_re.findall(jar[signer_headers[0].end():])
    require(signer_certs, 'Cannot read AAB signer leaf certificate PEM')
    aab_digest = cert_sha256(signer_certs[0], 'AAB signer leaf')

    # APK verification has already passed the release gates; this command also
    # runs verification before printing signer properties. Build-tools up to
    # 36.1 label the leaf "Signer #1 certificate ..."; 37 labels the same leaf
    # once per signature scheme, "V3.0 Signer: certificate ...". Match only
    # those exact labels, never chain, lineage, stamp or public-key hashes.
    signed = read_evidence(
        'APK signer', tools / 'apksigner', 'verify', '--print-certs', apk)
    apk_digest = apk_signer_sha256(signed)

    require(production_digest == aab_digest == apk_digest,
            'APK/AAB signer does not match configured production keystore')
    return production_digest

def android(data, folder, prefix, started, env, report):
    _, tools = android_tools()
    outputs = GRADLE / 'app/build/outputs'
    apk = single(outputs / 'apk', '**/release/*.apk', started)
    aab = single(outputs / 'bundle', '**/*.aab', started)
    abis = tuple(ANDROID_ABIS) if SAM else ('arm64-v8a',)
    verify_apk(apk, data, abis, tools)
    verifier = (['jarsigner', '-J-Duser.language=en'] if shutil.which('jarsigner') else
                ['java','-Duser.language=en','-m','jdk.jartool/sun.security.tools.jarsigner.Main'])
    sig = run(*verifier, '-verify', aab, read=True)
    require('jar verified.' in sig and 'unsigned entries' not in sig, 'Bundle signing failed')
    if SAM:
        report['androidBundleVerification'] = validate_bundle(aab, data)
        report['androidProductionSignerSha256'] = verify_android_signer(apk, aab, tools, env)
    symbols = folder / (prefix + 'native-debug-symbols.zip')
    with zipfile.ZipFile(apk) as package, zipfile.ZipFile(aab) as bundle:
        apk_entries = native_entries(package)
        require(apk_entries == native_entries(bundle, 'base/'), 'APK/AAB native inventory mismatch')
        for entry in sorted(apk_entries):
            with package.open(entry) as left, bundle.open('base/' + entry) as right:
                require(stream_digest(left) == stream_digest(right),
                        'APK/AAB native payload mismatch: ' + entry)
        with zipfile.ZipFile(symbols, 'x', zipfile.ZIP_DEFLATED) as z:
            for abi in abis:
                entry = 'lib/' + abi + '/' + (ANDROID_LIB if SAM else 'libenzime_reader_lib.so')
                sym = 'BUNDLE-METADATA/com.android.tools.build.debugsymbols/' + entry[4:] + '.dbg'
                # AGP FULL symbols are preferred; a genuinely unstripped lib is
                # accepted only when the symbols section is actually present.
                payload = bundle.read(sym) if sym in bundle.namelist() else package.read(entry)
                require(b'.debug_info' in payload, 'Missing native symbol information: ' + abi)
                if SAM:
                    require(gnu_build_id(payload, abi) == gnu_build_id(package.read(entry), abi),
                            abi + ': symbols do not belong to the packaged library')
                z.writestr(entry[4:], payload)
    files = [symbols]
    label = 'universal-release' if SAM else 'arm64-release'
    for native in (apk, aab):
        out = folder / (prefix + label + native.suffix)
        os.link(native, out)
        files.append(out)
    return files


def prepare_android_native_env(env):
    env.update(LITE_SIGN_RELEASE='1', LITE_ANDROID_CLI='npx', CARGO_PROFILE_RELEASE_DEBUG='1',
               CARGO_PROFILE_RELEASE_STRIP='none', CARGO_PROFILE_RELEASE_LTO='false',
               CARGO_INCREMENTAL='0')
    # RUSTFLAGS replaces the rustflags of src-tauri/.cargo/config.toml, so what
    # that file asks for is repeated here (page size, and L.18's build identifier).
    flags = ' '.join('-C link-arg=-Wl,' + option for option in (
        '-z,max-page-size=16384', '-z,common-page-size=16384', '--build-id'))
    env['RUSTFLAGS'] = (env.get('RUSTFLAGS', '') + ' ' + flags).strip()


def native_abi_lane(abi, revision):
    """One native Rust target per hosted runner; versioned exact JNI transfer."""
    require(SAM and abi in ANDROID_ABIS and git('rev-parse', 'HEAD') == revision,
            'Invalid Android native lane or revision')
    data = meta()
    v = data['version']
    folder = DIST / ('v' + v) / 'android-native' / abi
    folder.mkdir(parents=True, exist_ok=False)
    target, triple = ANDROID_ABIS[abi]
    env = dict(os.environ, CI='true', VITE_COMMERCE_CHANNEL='play',
               CARGO_TARGET_DIR=str(ROOT / 'target' / ('v' + v) / 'android-native' / abi))
    env.update(signing())
    prepare_android_native_env(env)
    configure_commerce(env)
    run('npm', 'ci', env=env, network=True)
    run('node', 'scripts/generate-storage-config.mjs', env=env)
    run('npm', 'run', 'build:vite', env=env)
    web = ROOT / 'dist-web'
    require(sha(web/'missal.db') == approved_corpus(),
            'Unexpected missal')
    conf = ROOT / 'target' / ('v' + v) / 'android-native' / (abi + '-tauri.json')
    conf.parent.mkdir(parents=True, exist_ok=True)
    conf.write_text(json.dumps({'version':'.'.join(str(int(n)) for n in v.split('.')),
                                'build':{'beforeBuildCommand':'echo Frontend prepared'},
                                'bundle':{'android':{'versionCode':data['versionCode'],
                                                     'autoIncrementVersionCode':False}}}))
    started = time.time()
    disk_before = dict(shutil.disk_usage(ROOT)._asdict())
    print('Native ABI disk before:', abi, disk_before, flush=True)
    (GRADLE/'gradlew').chmod(0o755)
    with android_manifest_projection():
        run('npx', '--no-install', 'tauri', 'android', 'build', '--ci', '--target', target,
            '--config', conf, '--apk', env=env)
    _, tools = android_tools()
    apk = single(GRADLE / 'app/build/outputs/apk', '**/release/*.apk', started)
    verify_apk(apk, data, (abi,), tools)
    jni = GRADLE / 'app/src/main/jniLibs' / abi
    app = Path(env['CARGO_TARGET_DIR']) / triple / 'release' / ANDROID_LIB
    candidates = list(jni.glob('*.so'))
    if not any(p.name == ANDROID_LIB for p in candidates):
        candidates.append(app)
    names = set()
    files = []
    for p in sorted(candidates):
        require(p.is_file() and p.name not in names, 'Missing or duplicate native input: ' + str(p))
        names.add(p.name)
        source = p.resolve()
        dest = folder / p.name
        os.link(source, dest)
        with dest.open('rb') as stream:
            assert_elf_alignment(stream, str(dest))
        files.append(dict(name=dest.name, bytes=dest.stat().st_size, sha256=sha(dest)))
    require(ANDROID_LIB in names, 'Missing compiled app library')
    compiled = (folder / ANDROID_LIB).read_bytes()
    require(b'.debug_info' in compiled, 'Native source symbols absent')
    gnu_build_id(compiled, abi)
    (folder/'native-receipt.json').write_text(json.dumps(dict(
        abi=abi, target=triple, revision=revision, version=v, versionCode=data['versionCode'],
        frontendSha256=frontend_digest(web), files=files,
        diskBytes=dict(before=disk_before, after=dict(shutil.disk_usage(ROOT)._asdict()))), indent=2) + '\n')
    print('Verified ABI native transfer:', abi, files, flush=True)


def validate_prebuilt_native(root, data, revision, web):
    frontend = frontend_digest(web)
    receipts = {}
    for abi, (_, triple) in ANDROID_ABIS.items():
        part = root / abi
        receipt = json.loads((part/'native-receipt.json').read_text())
        require(receipt['abi'] == abi and receipt['target'] == triple and
                receipt['revision'] == revision and receipt['version'] == data['version'] and
                receipt['versionCode'] == data['versionCode'] and receipt['frontendSha256'] == frontend,
                'Prebuilt JNI lane identity or frontend differs: ' + abi)
        names = set()
        for item in receipt['files']:
            name = item['name']
            require(re.fullmatch(r'[A-Za-z0-9_.+-]+\.so', name) and name not in names,
                    'Invalid native transfer filename')
            names.add(name)
            path = part / name
            require(path.is_file() and not path.is_symlink() and path.stat().st_size == item['bytes']
                    and sha(path) == item['sha256'], 'Native input changed: ' + name)
        require(ANDROID_LIB in names and names == {p.name for p in part.glob('*.so')},
                'Incomplete native ABI transfer: ' + abi)
        receipts[abi] = receipt
    return receipts

def msix(folder, prefix, exe, data):
    import xml.etree.ElementTree as ET
    manifest = ROOT / 'Package.appxmanifest'
    identity = ET.parse(manifest).find('{*}Identity')
    require(identity.get('Name') == APP and identity.get('Version') == data['versionBase']+'.0.0',
            'MSIX identity mismatch')
    sdk = Path(os.environ['ProgramFiles(x86)']) / 'Windows Kits/10/bin'
    tool = max(sdk.glob('*/x64/makeappx.exe'), key=lambda p: p.parts[-3])
    mapping = folder / (prefix + 'makeappx.map')
    files = [(exe, 'sanctissimissa.exe'), (manifest, 'AppxManifest.xml'), (ROOT/'version.json','version.json')]
    for logo in ('StoreLogo','Square44x44Logo','Square150x150Logo','Square310x310Logo','Square71x71Logo'):
        files.append((ROOT/'src-tauri/icons'/(logo+'.png'), 'Assets\\'+logo+'.png'))
    mapping.write_text('[Files]\n'+''.join(f'"{src}" "{dest}"\n' for src,dest in files))
    out = folder / (prefix + 'unsigned.msix')
    run(tool, 'pack', '/f', mapping, '/p', out)
    with zipfile.ZipFile(out) as z:
        require(hashlib.sha256(z.read('sanctissimissa.exe')).hexdigest() == sha(exe), 'MSIX mismatch')
    return out


def configure_commerce(env):
    """Populate the release storefront from pinned public inputs; preserve explicit overrides."""
    snapshot = json.loads((ROOT / 'content/library/commerce-build.public.json').read_text(encoding='utf-8'))
    require(snapshot.get('schemaVersion') == 1, 'Unsupported commerce build snapshot')
    bookstore = snapshot['bookstore']
    rc = snapshot['revenueCat']
    require(rc['projectId'] == 'proja6953637' and rc['playAppId'] == 'app3f13788948'
            and rc['webAppId'] == 'app714b760e8a', 'Unexpected RevenueCat app identity')

    def fill(name, default):
        if not env.get(name, '').strip():
            env[name] = default
        return env[name]

    api = fill('VITE_BOOKSTORE_API_URL', bookstore['apiUrl'])
    url = urlsplit(api)
    require(url.scheme == 'https' and url.hostname and not url.username
            and not url.password and not url.query and not url.fragment
            and not any(c.isspace() for c in api), 'Invalid HTTPS bookstore API URL')

    keys_json = fill('VITE_BOOKSTORE_PUBLIC_KEYS_JSON',
                     json.dumps(bookstore['publicKeys'], separators=(',', ':')))
    try:
        keys = json.loads(keys_json)
        require(isinstance(keys, dict) and bool(keys), 'Invalid bookstore signing key ring')
        # The catalogue and licence verifier expect DER Ed25519 SPKI public keys.
        for key_id, spki in keys.items():
            require(isinstance(key_id, str) and bool(key_id.strip()) and isinstance(spki, str),
                    'Invalid bookstore signing key entry')
            der = base64.b64decode(spki, validate=True)
            require(len(der) == 44 and der[:12] == bytes.fromhex('302a300506032b6570032100'),
                    'Invalid Ed25519 bookstore signing key')
    except (ValueError, TypeError):
        raise RuntimeError('Malformed bookstore signing key ring') from None

    channel = env['VITE_COMMERCE_CHANNEL']
    require(channel in ('play', 'web'), 'Unsupported release commerce channel')
    if channel == 'play':
        name, other, prefix, default = ('VITE_REVENUECAT_ANDROID_API_KEY',
                                        'VITE_REVENUECAT_WEB_API_KEY', 'goog_', rc['playPublicSdkKey'])
    else:
        name, other, prefix, default = ('VITE_REVENUECAT_WEB_API_KEY',
                                        'VITE_REVENUECAT_ANDROID_API_KEY', 'rcb_', rc['webPublicSdkKey'])
    env.pop(other, None)
    key = fill(name, default)
    require(key.startswith(prefix) and len(key) > len(prefix)
            and not any(c.isspace() for c in key), 'Invalid release RevenueCat SDK key prefix or format')



@contextlib.contextmanager
def android_manifest_projection():
    """Project the Android shared library, restoring the original manifest even on failure."""
    manifest = ROOT / 'src-tauri/Cargo.toml'
    original = manifest.read_bytes()
    lines = original.splitlines(keepends=True)
    sections = [i for i, line in enumerate(lines) if line.rstrip(b'\r\n') == b'[lib]']
    require(len(sections) == 1, 'Expected exactly one [lib] section for Android projection')
    start = sections[0] + 1
    end = next((i for i in range(start, len(lines)) if lines[i].lstrip().startswith(b'[')),
               len(lines))
    declarations = [i for i in range(start, end)
                    if re.match(rb'^\s*crate-type\s*=', lines[i])]
    require(len(declarations) == 1, 'Expected exactly one [lib] crate-type for Android projection')
    index = declarations[0]
    expected = b'crate-type = ["staticlib", "cdylib", "rlib"]'
    require(lines[index].rstrip(b'\r\n') == expected,
            'Unexpected [lib] crate-type; refusing ambiguous Android projection')
    lines[index] = b'crate-type = ["cdylib"]' + lines[index][len(expected):]
    projected = b''.join(lines)
    try:
        manifest.write_bytes(projected)
        require(manifest.read_bytes() == projected, 'Android manifest projection did not persist')
        yield
    finally:
        manifest.write_bytes(original)
        require(manifest.read_bytes() == original, 'Failed to restore original Cargo.toml bytes')


def android_disk_usage(report, stage):
    usage = shutil.disk_usage(ROOT)
    snapshot = dict(total=usage.total, used=usage.used, free=usage.free)
    report.setdefault('androidDiskBytes', {})[stage] = snapshot
    print('Android disk bytes', stage, json.dumps(snapshot), flush=True)


def lane(target, revision):
    require(git('rev-parse', 'HEAD') == revision, 'Wrong source revision')
    data = meta()
    v = data['version']
    folder = DIST / ('v' + v)
    folder.mkdir(parents=True, exist_ok=True)
    prefix = f'{SLUG}-v{v}-{target}-'
    record = folder / (prefix + 'manifest.json')
    start = time.time()
    if record.exists():
        # The same run builds a failed platform again (§L.72.1): its first attempt is kept aside.
        require(json.loads(record.read_text())['status'] != 'built', target + ' is built already in this run')
        aside = Path.home() / 'outbox' / SLUG / str(time.time_ns())
        aside.mkdir(parents=True)
        for old in folder.glob(prefix + '*'):
            shutil.move(old, aside / old.name)
    report = dict(product=SLUG, platform=target, version=v, versionCode=data['versionCode'],
                  revision=revision, builtAt=int(start), status='building', artifacts=[],
                  acceptance='pending', dirty=bool(git('status','--porcelain','-uno')))
    with record.open('x') as f:
        json.dump(report, f)
    try:
        env = dict(os.environ, CI='true', VITE_COMMERCE_CHANNEL='play' if target=='android' else 'web',
                   CARGO_TARGET_DIR=str(ROOT / 'target' / ('v'+v) / target))
        credentials = signing() if target == 'android' else {}
        if SAM:
            configure_commerce(env)
            run('npm', 'ci', env=env, network=True)
            run('node', 'scripts/generate-storage-config.mjs', env=env)
            run('npm', 'run', 'build:vite', env=env)
        else:
            run('pnpm', 'install', '--frozen-lockfile', env=env, network=True)
            run('pnpm', 'exec', 'vite', 'build', env=env)
        web = ROOT / 'dist-web'
        require((web / 'index.html').is_file(), 'Frontend missing')
        if SAM:
            require(sha(web/'missal.db') == approved_corpus(),
                    'Unexpected missal')
        if target == 'web':
            package = folder / (prefix + 'release.zip')
            with zipfile.ZipFile(package, 'x', zipfile.ZIP_DEFLATED) as z:
                for p in sorted(web.rglob('*')):
                    if p.is_file():
                        require(not p.is_symlink() and not p.name.startswith('.env'), 'Invalid web asset')
                        z.write(p, p.relative_to(web))
            artifacts = [package]
        else:
            semver = '.'.join(str(int(n)) for n in v.split('.'))
            config = {'version':semver, 'build':{'beforeBuildCommand':'echo Frontend prepared'},
                      'bundle':{'android':{'versionCode':data['versionCode'],'autoIncrementVersionCode':False}}}
            if target == 'windows':
                config['bundle']['icon'] = ['icons/icon.ico','icons/icon.png']
                # NSIS + standalone EXE only; no MSI or MSIX.
            config_path = folder / (prefix + 'tauri.json')
            config_path.write_text(json.dumps(config))
            cli = ['npx','--no-install','tauri'] if SAM else (['tauri'] if shutil.which('tauri') else ['cargo','tauri'])
            if target == 'android':
                # Keep prior hard-linked release bytes immutable if Gradle reuses filenames.
                previous = GRADLE / 'app/build/outputs'
                if previous.exists():
                    saved = Path.home() / 'outbox' / SLUG / str(time.time_ns())
                    saved.parent.mkdir(parents=True, exist_ok=True)
                    shutil.move(previous, saved)
                env.update(credentials, LITE_SIGN_RELEASE='1', LITE_ANDROID_CLI=cli[0], CARGO_PROFILE_RELEASE_DEBUG='1',
                           CARGO_PROFILE_RELEASE_STRIP='none')
                if SAM:
                    prepare_android_native_env(env)
                    prebuilt = os.getenv('SM_ANDROID_PREBUILT_JNI')
                    if prebuilt:
                        native_root = Path(prebuilt).resolve()
                        report['androidNativeReceipts'] = validate_prebuilt_native(native_root, data, revision, web)
                        env['SM_ANDROID_PREBUILT_JNI'] = str(native_root)
                    targets = [entry[0] for entry in ANDROID_ABIS.values()]
                    report['androidBuildProfile'] = dict(
                        cargoTargets=[entry[1] for entry in ANDROID_ABIS.values()],
                        abis=list(ANDROID_ABIS), crateTypes=['cdylib'], profile='release',
                        source='verified independent ABI lanes' if prebuilt else 'local universal compilation',
                        overrides={key: env[key] for key in ('CARGO_PROFILE_RELEASE_LTO',
                                   'CARGO_PROFILE_RELEASE_DEBUG', 'CARGO_PROFILE_RELEASE_STRIP')})
                    print('Android build profile', json.dumps(report['androidBuildProfile']), flush=True)
                    android_disk_usage(report, 'before')
                else:
                    targets = ['aarch64']
                try:
                    (GRADLE/'gradlew').chmod(0o755)
                    with android_manifest_projection() if SAM else contextlib.nullcontext():
                        cmd = (*cli, 'android', 'build', '--ci', '--target', *targets, '--config', config_path)
                        run(*cmd, '--apk', env=env)
                        if SAM:
                            _, tools = android_tools()
                            tested = single(GRADLE / 'app/build/outputs/apk', '**/release/*.apk', start)
                            verify_apk(tested, data, tuple(ANDROID_ABIS), tools)
                            report['androidApkSmoke'] = dict(
                                mode='build-only', versionCode=data['versionCode'],
                                install='not-run', launch='not-run', apkSha256=sha(tested))
                            print('Signed APK build verification:', json.dumps(report['androidApkSmoke']), flush=True)
                        run(*cmd, '--aab', env=env)
                    artifacts = android(data, folder, prefix, start, env, report)
                    if SAM:
                        actual_apk = next(p for p in artifacts if p.suffix == '.apk')
                        require(sha(actual_apk) == report['androidApkSmoke']['apkSha256'],
                                'Published APK differs from verified pre-bundle APK')
                finally:
                    if SAM:
                        android_disk_usage(report, 'after')
            else:
                bundles = dict(windows=('nsis' if SAM else 'nsis,msi'),linux='deb,rpm,appimage',macos='app,dmg')[target]
                if target == 'windows' and platform.system() == 'Linux':
                    # The script crosses to Windows and keeps its own target folder.
                    env.pop('CARGO_TARGET_DIR')
                    run('bash', 'scripts/build-windows.sh', env=env)
                    base = ROOT / 'src-tauri/target/x86_64-pc-windows-msvc/release'
                else:
                    run(*cli, 'build', '--ci', '--bundles', bundles, '--config', config_path, env=env)
                    base = Path(env['CARGO_TARGET_DIR']) / 'release'
                patterns = dict(windows=['sanctissimissa.exe' if SAM else 'reader.exe',
                                         'bundle/nsis/*.exe'] + ([] if SAM else ['bundle/msi/*.msi']),
                                linux=['bundle/deb/*.deb','bundle/rpm/*.rpm','bundle/appimage/*.AppImage'],
                                macos=['bundle/dmg/*.dmg'])[target]
                artifacts = []
                for pattern in patterns:
                    native = single(base, pattern, start)
                    if SAM and native.suffix == '.AppImage':
                        run('node', 'scripts/verify-linux-media.mjs', native)
                    label = 'setup' if 'nsis' in pattern else 'release'
                    out = folder / (prefix + label + native.suffix)
                    os.link(native, out)
                    artifacts.append(out)
        for path in artifacts:
            require(path.stat().st_size > 0, 'Empty artifact')
            report['artifacts'].append(dict(name=path.name, bytes=path.stat().st_size, sha256=sha(path)))
        for path in artifacts:
            current(path)
            print(path.relative_to(ROOT), flush=True)
        report['status'] = 'built'
        current(record)
    except BaseException as error:
        report.update(status='failed', failure=type(error).__name__)
        raise
    finally:
        record.write_text(json.dumps(report, indent=2) + '\n')


def accept(evidence):
    data = meta()
    folder = DIST / ('v'+data['version'])
    proof = json.loads(evidence.read_text())
    require(proof['version'] == data['version'], 'Evidence is for another version')
    require(re.fullmatch(r'[0-9a-f]{40}', proof['revision']), 'Missing source revision')
    for target in PLATFORMS:
        report = json.loads((folder / (SLUG+'-v'+data['version']+'-'+target+'-manifest.json')).read_text())
        require(report['version']==data['version'] and report['product']==SLUG
                and report['versionCode']==data['versionCode'], 'Mismatched build identity')
        require(len({a['name'] for a in report['artifacts']}) == ARTIFACT_COUNT[target],
                'Incomplete platform artifact inventory')
        require(report['status']=='built' and report['revision']==proof['revision']
                and report['platform']==target and report['artifacts'], 'Incomplete build set')
        for item in report['artifacts']:
            path = folder / item['name']
            require(path.parent == folder and not path.is_symlink() and path.is_file()
                    and path.name.startswith(SLUG+'-v'+data['version']+'-'+target+'-')
                    and path.stat().st_size == item['bytes'] and sha(path) == item['sha256'],
                    'Artifact changed')
            current(path)
        current(folder / (SLUG+'-v'+data['version']+'-'+target+'-manifest.json'))
    for step in ('installation','functionality','purchase','deployment'):
        check = proof[step]
        require(check['file'] and not Path(check['file']).is_absolute(), 'Use relative evidence paths')
        path = (evidence.parent / check['file']).resolve()
        require(path.is_relative_to(evidence.parent.resolve()), 'Evidence outside review directory')
        require(check['passed'] is True and path.is_file() and path.stat().st_size
                and sha(path)==check['sha256'], 'Missing or mismatched evidence: '+step)
    print('Build set and evidence files agree. Operator review required before publication.')


@contextlib.contextmanager
def reservation_lock():
    # The OS releases this lock after an interrupt. Concurrent processes cannot share a stamp.
    path = Path(git('rev-parse', '--git-path', 'lite-release.lock'))
    with path.open('a+b') as guard:
        if os.name == 'nt':
            import msvcrt
            guard.seek(0)
            msvcrt.locking(guard.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(guard.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--platform', choices=PLATFORMS)
    parser.add_argument('--android-native-abi', choices=tuple(ANDROID_ABIS), help=argparse.SUPPRESS)
    parser.add_argument('--build-only', action='store_true', help='Default. Never publishes.')
    parser.add_argument('--accept', type=Path, metavar='EVIDENCE_JSON')
    parser.add_argument('--doctor', action='store_true')
    parser.add_argument('--hosted', action='store_true')
    parser.add_argument('--reserve', action='store_true', help=argparse.SUPPRESS)
    parser.add_argument('--finish', action='store_true', help='Finish a complete run: merge it and raise the version')
    parser.add_argument('--resume', action='store_true', help='Build again only what failed in the run checked out here')
    parser.add_argument('--bundled', action='store_true', help=argparse.SUPPRESS)
    parser.add_argument('--version', help=argparse.SUPPRESS)
    parser.add_argument('--revision', help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.finish:
        with reservation_lock():
            return finish(args)
    if args.doctor:
        print(SLUG, meta()['version'], 'metadata available')
        signing()
        print('Production signing inputs located. Credentials were not displayed.')
        return
    if args.accept:
        return accept(args.accept)
    if args.hosted:
        require(not args.platform, 'Hosted dispatch builds the full matrix')
        return run('gh','workflow','run','hosted-native.yml','--ref','master')
    if args.revision:
        require((args.platform or args.android_native_abi) and os.getenv('GITHUB_ACTIONS') == 'true' and
                os.getenv('GITHUB_RUN_ATTEMPT') == '1' and
                git('log','-1','--format=%s') == RUN_SUBJECT.format(meta()['version']),
                'Use a new manual dispatch for a fresh attempt')
        if args.android_native_abi:
            require(not args.platform, 'Native ABI lane is not a distribution lane')
            return native_abi_lane(args.android_native_abi, args.revision)
        return lane(args.platform, args.revision)
    with reservation_lock():
        if args.resume:
            revision = git('rev-parse', 'HEAD')
            check_run_commit(meta()['version'], revision)
        else:
            revision = start_run()
        if args.reserve:
            return
        local_build(args, revision)


def built(target):
    version = meta()['version']
    record = DIST / ('v' + version) / f'{SLUG}-v{version}-{target}-manifest.json'
    return record.is_file() and json.loads(record.read_text())['status'] == 'built'


def local_build(args, revision):
    native = {'Linux':['android','windows','linux'], 'Windows':['windows'], 'Darwin':['macos']}
    targets = [args.platform] if args.platform else ['web', *native[platform.system()]]
    if args.resume:
        targets = [target for target in targets if not built(target)]
    failures = []
    for target in targets:
        try:
            lane(target, revision)
        except Exception as error:
            print(target, 'failed:', error, file=sys.stderr)
            failures.append(target)
    if failures:
        sys.exit('Unfinished: ' + ', '.join(failures) + '. Master keeps its version')
    if all(built(target) for target in RUN_PLATFORMS):
        finish(args)
    else:
        print('Not a complete run, so master keeps its version')


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, RuntimeError, KeyError, subprocess.CalledProcessError) as error:
        sys.exit('Release incomplete: ' + str(error))

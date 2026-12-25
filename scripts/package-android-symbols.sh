#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
project=$ROOT
cd "$ROOT"

if [[ "${1:-}" == --current ]]; then
  VERSION=$(node --input-type=module -e "import {version} from './scripts/release-paths.mjs'; console.log(version)")
  if [[ -n ${SAM_INTEGRATION_PIN:-} ]]; then
    ROOT="$project/dist-integration/$SAM_INTEGRATION_PIN/source"
    cd "$ROOT"
    [[ $(git rev-parse HEAD) == "$SAM_INTEGRATION_PIN" ]]
  fi
else
VERSION="$(python3 - "$ROOT" <<'RELEASE_GUARD'
import json
from pathlib import Path
import re
import subprocess
import sys

root = Path(sys.argv[1])

def refuse(message):
    raise SystemExit(f'Native symbols release guard: {message}')

try:
    version = (root / 'version.txt').read_text().strip()
    metadata = json.loads((root / 'version.json').read_text())
    state = json.loads((root / 'sanctissimissa-release-state.json').read_text())
except (OSError, UnicodeError, json.JSONDecodeError):
    refuse('cannot read valid version metadata and frozen release state')

if not isinstance(metadata, dict) or not isinstance(state, dict):
    refuse('version metadata and release state must be objects')
if not re.fullmatch(r'\d+\.\d+\.\d+', version):
    refuse('version.txt must contain MAJOR.MINOR.BUILD')
if metadata.get('version') != version or state.get('version') != version:
    refuse('version.txt, version.json and release state versions do not match')
try:
    head = subprocess.check_output(
        ['git', 'rev-parse', 'HEAD'], cwd=root, text=True, stderr=subprocess.PIPE,
    ).strip()
except (OSError, subprocess.CalledProcessError):
    refuse('cannot resolve the current source commit')
if state.get('sourceHead') != head:
    refuse('current HEAD does not match the frozen release source commit')
if state.get('stampPending', False) is not False:
    refuse('release stamping is pending or its state is invalid')
completed = state.get('completedStages')
if (not isinstance(completed, list) or not all(isinstance(stage, str) for stage in completed)
        or 'android-release' not in completed):
    refuse('the frozen release has no completed android-release stage')
print(version)
RELEASE_GUARD
)"
fi
SOURCE="src-tauri/gen/android/app/build/intermediates/merged_native_libs/universalRelease/mergeUniversalReleaseNativeLibs/out/lib"
NAME="sanctissimissa-v${VERSION}-android-native-debug-symbols.zip"
OUTPUT="$project/dist/v$VERSION/$NAME"
AAB="$project/dist/v$VERSION/sanctissimissa-v${VERSION}-android-universal-release.aab"
node "$project/scripts/release-paths.mjs" prepare "$NAME"
test -s "$AAB" || { echo "Missing signed bundle: $AAB" >&2; exit 1; }

abis=(arm64-v8a armeabi-v7a x86 x86_64)
libraries=()
for abi in "${abis[@]}"; do
  lib="$SOURCE/$abi/libsanctissimissa_lib.so"
  if [ ! -f "$lib" ]; then
    echo "Missing native symbols input: $lib" >&2
    exit 1
  fi
  # Standard-library DWARF can survive even when this application's debug
  # information was never generated. Inspect compilation units, not sections.
  python3 - "$lib" "$ROOT" <<'PY'
import os
from pathlib import Path
import re
import subprocess
import sys

library = Path(sys.argv[1])
app_source = Path(sys.argv[2]) / 'src-tauri/src/lib.rs'

def fail(message):
    raise SystemExit(f'{library.parent.name}: {message}')

def readelf(*arguments):
    try:
        return subprocess.run(
            ['readelf', *arguments, str(library)],
            check=True, capture_output=True, text=True,
        ).stdout
    except (OSError, subprocess.CalledProcessError) as error:
        fail(f'cannot inspect native library: {error}')

units = []
unit = None
for line in readelf('--debug-dump=info', '--dwarf-depth=1').splitlines():
    if 'DW_TAG_compile_unit' in line:
        unit = {}
        units.append(unit)
    elif unit is not None:
        attribute = re.search(r'DW_AT_(name|comp_dir)\s*:\s*(.*)', line)
        if attribute:
            value = re.sub(r'^\([^)]*\):\s*', '', attribute.group(2)).strip()
            unit.setdefault(attribute.group(1), value)

def is_application_unit(unit):
    name = unit.get('name', '')
    if re.search(r'(?<![A-Za-z0-9_])sanctissimissa_lib(?![A-Za-z0-9_])', name):
        return True
    # Also accept the exact app source under its compilation directory, so
    # a generic dependency src/lib.rs cannot satisfy application coverage.
    source = Path(name.split('/@/', 1)[0])
    if not source.is_absolute():
        directory = unit.get('comp_dir')
        if not directory:
            return False
        source = Path(directory) / source
    return os.path.normpath(source) == os.path.normpath(app_source)

if not any(is_application_unit(unit) for unit in units):
    fail('application DWARF is missing; rebuild Android release with '
         'CARGO_PROFILE_RELEASE_DEBUG=2 and CARGO_PROFILE_RELEASE_STRIP=false')

segments = [line.split() for line in readelf('-lW').splitlines()
            if line.lstrip().startswith('LOAD ')]
if not segments:
    fail('native library has no LOAD segments')
for segment in segments:
    try:
        offset, address, alignment = (int(segment[index], 16) for index in (1, 2, -1))
    except (IndexError, ValueError):
        fail('cannot parse native LOAD segment')
    if alignment < 0x4000 or alignment & (alignment - 1):
        fail(f'LOAD alignment {alignment:#x} does not support 16 KB pages')
    if offset % alignment != address % alignment:
        fail('LOAD file offset and virtual address are not congruent')

print(f'{library.parent.name}: application DWARF and 16 KB LOAD alignment verified')
PY
  libraries+=("$abi/libsanctissimissa_lib.so")
done

# Compare ELF notes in memory. Do not unpack the bundle to a staging directory.
APK="${AAB%.aab}.apk"
objcopy="${NDK_HOME:?}/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-objcopy"
test -x "$objcopy"
python3 - "$AAB" "$APK" "$objcopy" "$SOURCE" "$OUTPUT" "${libraries[@]}" <<'PY'
from pathlib import Path
import sys, zipfile, struct, hashlib
import subprocess
aab, apk, objcopy, source, output, *libs = sys.argv[1:]

def build_id(data):
    if data[:4] != b'\x7fELF' or data[5] != 1 or data[4] not in (1, 2):
        raise SystemExit("Expected little-endian ELF library")
    wide = data[4] == 2
    start = struct.unpack_from('<Q' if wide else '<I', data, 32 if wide else 28)[0]
    size, count = struct.unpack_from('<HH', data, 54 if wide else 42)
    for i in range(count):
        ph = start + i * size
        if struct.unpack_from('<I', data, ph)[0] != 4:
            continue
        off = struct.unpack_from('<Q' if wide else '<I', data, ph + (8 if wide else 4))[0]
        end = off + struct.unpack_from('<Q' if wide else '<I', data, ph + (32 if wide else 16))[0]
        while off+12 <= end:
            n,d,t = struct.unpack_from('<III',data,off)
            off += 12
            name = data[off:off+n]
            off += (n+3)&~3
            if t==3 and name==b'GNU\0' and d and off+d <= end:
                return data[off:off+d].hex()
            off += (d+3)&~3
    raise SystemExit('Missing ELF build ID')

digests = {}
ids = {}
with zipfile.ZipFile(aab) as bundle, zipfile.ZipFile(apk) as package:
    for lib in libs:
        data = (Path(source)/lib).read_bytes()
        ident = build_id(data)
        ids[lib] = ident
        del data
        if ident != build_id(bundle.read('base/lib/'+lib)):
            raise SystemExit('Mismatched bundle and symbols: '+lib)
        if ident != build_id(package.read('lib/'+lib)):
            raise SystemExit('Mismatched APK and symbols: '+lib)
        print(lib, ident)
with zipfile.ZipFile(output, 'x', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
    for lib in libs:
        debug = subprocess.check_output([objcopy, '--only-keep-debug', str(Path(source)/lib), '-'])
        if build_id(debug) != ids[lib] or b'.debug_info' not in debug:
            raise SystemExit('Invalid extracted debug information: '+lib)
        digests[lib] = hashlib.sha256(debug).digest()
        z.writestr(lib, debug)
        del debug
with zipfile.ZipFile(output) as z:
    if z.namelist()!=libs or any(hashlib.sha256(z.read(lib)).digest()!=digests[lib] for lib in libs):
        raise SystemExit('Symbol ZIP verification failed')
PY
node "$project/scripts/release-paths.mjs" link "$NAME"

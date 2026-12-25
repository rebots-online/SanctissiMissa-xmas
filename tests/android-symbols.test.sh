#!/usr/bin/env bash
# Audit the exact release files without extracting to disk.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 - <<'PY'
from pathlib import Path
import json, zipfile, subprocess, re
version=json.loads(Path('version.json').read_text())['version']
def artifact(suffix):
    p=Path('dist')/f'sanctissimissa-v{version}-android-{suffix}'
    assert p.is_symlink() and p.readlink()==Path('v'+version)/p.name, p
    assert p.resolve(strict=True)==p.parent.resolve()/('v'+version)/p.name
    return zipfile.ZipFile(p)
with artifact('native-debug-symbols.zip') as symbols, artifact('universal-release.apk') as apk, artifact('universal-release.aab') as aab:
    entries=[abi+'/libsanctissimissa_lib.so' for abi in ['arm64-v8a','armeabi-v7a','x86','x86_64']]
    assert sorted(symbols.namelist())==sorted(entries)
    for name in entries:
        lib=Path('src-tauri/gen/android/app/src/main/jniLibs')/name
        notes=subprocess.check_output(['readelf','-n',lib],text=True)
        identifier=bytes.fromhex(re.search(r'Build ID: ([a-f0-9]+)',notes)[1])
        debug=symbols.read(name)
        assert debug.startswith(b'\x7fELF') and b'.debug_info' in debug and identifier in debug
        assert identifier in apk.read('lib/'+name)
        assert identifier in aab.read('base/lib/'+name)
        print(name,identifier.hex())
PY

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// §L.71: every file that builds or checks Android names the same two ARM types.
const KOTLIN = 'src-tauri/gen/android/buildSrc/src/main/java/mba/robin/sanctissimissa/kotlin/';
const ARM_ABIS = ['arm64-v8a', 'armeabi-v7a'];
const ARM_TRIPLES = ['aarch64-linux-android', 'armv7-linux-androideabi'];
const FILES: Record<string, string[]> = {
  'scripts/release.py': [...ARM_ABIS, ...ARM_TRIPLES],
  'scripts/publish_verified_release.py': [...ARM_ABIS, ...ARM_TRIPLES],
  'scripts/package-android-symbols.sh': ARM_ABIS,
  [`${KOTLIN}RustPlugin.kt`]: [...ARM_ABIS, '"aarch64"', '"armv7"'],
  [`${KOTLIN}BuildTask.kt`]: [...ARM_ABIS, '"aarch64"', '"armv7"'],
  'src-tauri/gen/android/app/build.gradle.kts': ARM_ABIS,
  'src-tauri/.cargo/config.toml': ARM_TRIPLES,
  '.github/workflows/hosted-native.yml': [...ARM_ABIS, ...ARM_TRIPLES],
};
const INTEL = /i686|x86_64-linux-android|['"/ :-]x86(_64)?['"/,}\s]/;

for (const [file, names] of Object.entries(FILES)) {
  test(`${file} names arm64 and armv7, and no Intel Android type`, () => {
    const text = readFileSync(file, 'utf8');
    for (const name of names) assert.ok(text.includes(name), `${file} lacks ${name}`);
    const intel = text.split('\n').filter((line) => INTEL.test(line) && !/windows|Windows Kits/.test(line));
    assert.deepEqual(intel, []);
  });
}

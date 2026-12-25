#!/usr/bin/env node
// stamp-version.mjs — canonical version stamper for SanctissiMissa.
//
// Node port of the WORKING pattern (Kintsugi-Unbroken tauri2/scripts/
// update-version.sh): the bump lives INSIDE the stamper. A stamper that only
// reads produces the impossible 1.0.x-forever pattern this replaced.
//
//   MAJOR = manual milestone (edit version.txt by hand, once per milestone)
//   MINOR = raised once, after a complete run (mode `raise`); a run itself
//           builds with the minor master already carries (mode `run`). §L.72
//           (resets to 0 when MAJOR changes)
//   BUILD = epoch-minutes % 100000, 5-digit zero-padded (display only)
//
//   versionName = MAJOR.MINOR.BUILD     e.g. 1.1.30295
//   versionCode = MAJOR*1000000 + MINOR (BUILD excluded — Play needs monotonic)
//
// Canonical source: version.txt (single line MAJOR.MINOR.BUILD).
// Mirror: version.json (runtime metadata). Stamped: package.json,
// src-tauri/tauri.conf.json, src-tauri/Cargo.toml, and package-lock.json.
//
// release.lock (JSON {"major":N,"minor":N,"build":N}) freezes values so
// multi-artifact releases stamp identical strings; delete it to resume bumping.
// Every read and every check runs before the first write. Importing this
// module touches nothing: it stamps only when executed directly
// (`node scripts/stamp-version.mjs run|raise`). Invoked by the release driver,
// `run` at the start of a run and `raise` at the end of a complete one. SOP:
// ~/Admin-Manual/versioning/ and ~/.claude/CLAUDE.md § Build & Version Numbering.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const p = (rel) => resolve(ROOT, rel);

const PRODUCT = "SanctissiMissa";
const INTERNAL = 'sanctissimissa';
const PACKAGE = 'mba.robin.helloword'; // must match tauri.conf.json identifier — no underscores, no hyphens

// ── version code (DOCS/ARCHITECTURE.md §L.4) ─────────────────────────────────

/** versionCode = MAJOR * VERSION_CODE_MULTIPLIER + MINOR; BUILD is excluded. */
export const VERSION_CODE_MULTIPLIER = 1000000;

/** Google Play rejects any versionCode above this value. */
export const PLAY_MAX_VERSION_CODE = 2100000000;

/**
 * Highest versionCode that may ever have reached Play Console. UNVERIFIED until
 * the Play maximum is read in the console; the floor never drops below it, so
 * a new code can never collide with an uploaded build.
 */
export const HIGHEST_KNOWN_PLAY_VERSION_CODE = 2133612;

const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

/**
 * Parse `MAJOR.MINOR.BUILD` into its three integers.
 * @param {string} version
 * @returns {{ major: number, minor: number, build: number }}
 */
export function parseVersion(version) {
  if (typeof version !== 'string' || !VERSION_PATTERN.test(version)) {
    throw new Error(`Invalid version.txt value: ${JSON.stringify(version)}`);
  }
  const [major, minor, build] = version.split('.').map(Number);
  return { major, minor, build };
}

/**
 * @param {number} major
 * @param {number} minor
 * @returns {number}
 */
export function computeVersionCode(major, minor) {
  return major * VERSION_CODE_MULTIPLIER + minor;
}

/**
 * The exclusive lower bound a new versionCode must clear: the highest code Play
 * may have seen, the code the previous release recorded, and the previous
 * release's MAJOR.MINOR under the current formula — whichever is largest.
 * @param {{ major?: number, minor?: number, versionCode?: number }} [prior]
 * @returns {number}
 */
export function versionCodeFloor(prior) {
  const { major = 0, minor = 0, versionCode } = prior ?? {};
  const priorCode = Number.isSafeInteger(versionCode) ? versionCode : 0;
  return Math.max(
    HIGHEST_KNOWN_PLAY_VERSION_CODE,
    priorCode,
    computeVersionCode(major, minor),
  );
}

/**
 * @param {number} code
 * @param {number} floor
 * @returns {void}
 */
export function assertReleaseVersionCode(code, floor) {
  if (!Number.isSafeInteger(code) || code <= 0 || code > PLAY_MAX_VERSION_CODE) {
    throw new Error(
      `versionCode ${code} must be a safe positive integer at most ${PLAY_MAX_VERSION_CODE}`,
    );
  }
  if (!(code > floor)) {
    throw new Error(
      `versionCode ${code} is not above the highest known prior code ${floor}; ` +
        'raise MAJOR as an operator milestone and record the Play high-water evidence',
    );
  }
}

/**
 * Stamp every version surface with one version, writing nothing until every
 * check has passed.
 *
 * Order: (1) `release.lock` — or the injected `lock` — freezes MAJOR/MINOR/BUILD,
 * otherwise MINOR is kept (`run`) or raised by one (`raise`) and BUILD is derived
 * from `now`; a `run` whose full version exists already waits for the next minute;
 * (2) the previous `version.json` is read as `prior`; (3) MAJOR, MINOR and BUILD
 * must be non-negative safe integers; (4) the versionCode must clear the floor.
 * Only then are the files written, all carrying the same version string.
 *
 * @param {{
 *   mode: 'run' | 'raise',
 *   now?: number,
 *   wait?: (ms: number) => void,
 *   lock?: {{ major: number, minor: number, build: number }} | null,
 *   io?: {{ readFileSync: typeof readFileSync, writeFileSync: typeof writeFileSync, existsSync: typeof existsSync }},
 * }} [options]
 * @returns {{ version: string, versionCode: number, versionCodeFloor: number }}
 */
export function stamp({
  mode,
  now = Date.now(),
  wait = (ms) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); },
  lock = null,
  io = { readFileSync, writeFileSync, existsSync },
} = {}) {
  if (mode !== 'run' && mode !== 'raise') {
    throw new Error('Say which: `run` keeps the minor for a new run, `raise` adds one after a complete run');
  }
  let MAJOR, MINOR, BUILD;
  let sourceFloor = 0;
  const lockPath = p('release.lock');
  const frozen = lock ?? (io.existsSync(lockPath) ? JSON.parse(io.readFileSync(lockPath, 'utf8')) : null);
  if (frozen) {
    console.log('[stamp-version] Using frozen release.lock values');
    ({ major: MAJOR, minor: MINOR, build: BUILD } = frozen);
  } else {
    // Read canonical version.txt (seeded from the last stamped manifest on
    // first run), then bump MINOR unconditionally.
    const current = io.existsSync(p('version.txt'))
      ? io.readFileSync(p('version.txt'), 'utf8').trim()
      : JSON.parse(io.readFileSync(p('package.json'), 'utf8')).version ?? '1.0.0';
    const pending = /^(\d+)\.(\d+)$/.exec(current);
    const { major: curMajor, minor: curMinor } = pending
      ? { major: Number(pending[1]), minor: Number(pending[2]) }
      : parseVersion(current);
    MAJOR = curMajor;
    // `run` may equal the code master carries, `raise` must be above it.
    sourceFloor = computeVersionCode(curMajor, curMinor) - (mode === 'run' ? 1 : 0);
    MINOR = curMinor + (mode === 'raise' ? 1 : 0);
    if (MINOR >= 100000) throw new Error('MINOR must remain below 100000 (Play versionCode lane exhausted)');
    BUILD = Math.floor(now / 60000) % 100000;
    const named = () => `${MAJOR}.${MINOR}.${String(BUILD).padStart(5, '0')}`;
    while (mode === 'run' && (named() === current || io.existsSync(p(`dist/v${named()}`)))) {
      const pause = 60000 - (now % 60000);
      console.log(`[stamp-version] ${named()} exists already; waiting for the next minute`);
      wait(pause);
      now += pause;
      BUILD = Math.floor(now / 60000) % 100000;
    }
  }

  // The previous release, read before the first write: its MAJOR.MINOR and the
  // versionCode it recorded bound the new code from below.
  let prior = { major: 0, minor: 0, versionCode: 0 };
  if (io.existsSync(p('version.json'))) {
    const previous = JSON.parse(io.readFileSync(p('version.json'), 'utf8'));
    const { major, minor } = parseVersion(previous.version);
    prior = { major, minor, versionCode: previous.versionCode };
  }

  const BUILD_PADDED = String(BUILD).padStart(5, '0');
  const VERSION = `${MAJOR}.${MINOR}.${BUILD_PADDED}`;
  const VERSION_CODE = computeVersionCode(MAJOR, MINOR);

  // Every check runs before the first write.
  for (const [name, value] of [['MAJOR', MAJOR], ['MINOR', MINOR], ['BUILD', BUILD]]) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`${name} must be a safe integer of at least 0, got ${value}`);
    }
  }
  const FLOOR = mode === 'run'
    ? Math.max(sourceFloor, HIGHEST_KNOWN_PLAY_VERSION_CODE, versionCodeFloor(prior) - 1)
    : Math.max(sourceFloor, versionCodeFloor(prior));
  assertReleaseVersionCode(VERSION_CODE, FLOOR);

  console.log(`Stamping version: ${VERSION} (versionCode: ${VERSION_CODE})`);

  // ── canonical + runtime mirror ───────────────────────────────────────────────
  io.writeFileSync(p('version.txt'), `${VERSION}\n`);
  io.writeFileSync(
    p('version.json'),
    JSON.stringify(
      {
        version: VERSION,
        versionBase: `${MAJOR}.${MINOR}`,
        buildNumber: BUILD_PADDED,
        versionCode: VERSION_CODE,
        buildDate: new Date().toISOString(),
        productName: PRODUCT,
        internalName: INTERNAL,
        packageName: PACKAGE,
        versionCodeFormula: 'MAJOR*1000000+MINOR',
        versionCodeFloor: FLOOR,
        playHighWater: {
          code: HIGHEST_KNOWN_PLAY_VERSION_CODE,
          status: 'UNVERIFIED',
          evidence: [
            'Play Console closed-testing report 2026-12-16: 2079002 installed, 300002 rejected',
            'historical build 2133612, upload unverified',
          ],
        },
      },
      null,
      2,
    ) + '\n',
  );

  // ── stamp platform manifests ─────────────────────────────────────────────────
  const pkg = JSON.parse(io.readFileSync(p('package.json'), 'utf8'));
  pkg.version = VERSION;
  io.writeFileSync(p('package.json'), JSON.stringify(pkg, null, 2) + '\n');

  const pkgLock = JSON.parse(io.readFileSync(p('package-lock.json'), 'utf8'));
  pkgLock.version = VERSION;
  if (pkgLock.packages?.['']) pkgLock.packages[''].version = VERSION;
  io.writeFileSync(p('package-lock.json'), JSON.stringify(pkgLock, null, 2) + '\n');

  const conf = JSON.parse(io.readFileSync(p('src-tauri/tauri.conf.json'), 'utf8'));
  conf.version = VERSION;
  conf.bundle ??= {};
  conf.bundle.android ??= {};
  conf.bundle.android.versionCode = VERSION_CODE;
  conf.bundle.android.autoIncrementVersionCode = false;
  io.writeFileSync(p('src-tauri/tauri.conf.json'), JSON.stringify(conf, null, 2) + '\n');

  const cargo = io.readFileSync(p('src-tauri/Cargo.toml'), 'utf8')
    .replace(/^version\s*=\s*"[^"]*"/m, `version = "${VERSION}"`);
  io.writeFileSync(p('src-tauri/Cargo.toml'), cargo);

  /**
   * MSIX package identity.
   *
   * Appx `Identity/@Version` is `Major.Minor.Build.Revision`, every part must be
   * <= 65535, and the Microsoft Store additionally requires the revision part to
   * be 0. Our display BUILD is `epoch-minutes % 100000`, so roughly a third of
   * all builds mint a number above 65535 — those would produce a package Windows
   * rejects outright, intermittently and for no reason visible at the call site.
   *
   * So the package version carries MAJOR.MINOR only, exactly as `versionCode`
   * does for Play and for the same reason: BUILD is display-only, and the store
   * needs a value that increases monotonically per release. MINOR bumps on every
   * release, which is precisely that.
   *
   * Nothing stamped this file before, so it sat two releases behind at
   * 1.24.37311.0 — a version that is also structurally invalid for MSIX.
   */
  const APPX_VERSION = `${MAJOR}.${MINOR}.0.0`;
  const appxPath = p('Package.appxmanifest');
  if (io.existsSync(appxPath)) {
    const appx = io.readFileSync(appxPath, 'utf8')
      .replace(/(<Identity[^>]*?\sVersion=")[^"]*(")/s, `$1${APPX_VERSION}$2`);
    io.writeFileSync(appxPath, appx);
    console.log(`  ✓ Package.appxmanifest → ${APPX_VERSION}`);
  }

  for (const f of [
    'version.txt',
    'version.json',
    'package.json',
    'package-lock.json',
    'src-tauri/tauri.conf.json',
    'src-tauri/Cargo.toml',
  ])
    console.log(`  ✓ ${f} → ${VERSION}`);

  return { version: VERSION, versionCode: VERSION_CODE, versionCodeFloor: FLOOR };
}

// ── stamps only when executed directly ────────────────────────────────────────
const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) stamp({ mode: process.argv[2] });

#!/usr/bin/env node
// Strict CC12 collector: one stamped release set, slug-first names, no deletion
// of historical artifacts, hashes from the final files, and fail-closed gaps.
//
// Archive layout (DOCS/ARCHITECTURE.md §L.2, §L.10, §L.14, §L.17):
//   dist/v<VERSION>/sanctissimissa-v<VERSION>-…  every real file: payloads, the
//                                               web ZIP, manifests and notes
//   dist/<filename>                              one relative root link per
//                                               artifact — strict collection
//                                               only
//   dist/latest -> v<VERSION>                    strict collection only; it
//                                               never moves to an older build
//                                               and is never replaced when it
//                                               is a real file or directory
// The web ZIP is written by `zip -X -r` straight to its final path; the old
// throw-away directory is gone. An archive that already exists at that path
// is never rewritten in place: it is reused only when every entry is exactly
// today's dist-web file.
//
// Native Windows packages come from a receipt that declares
// `signing: 'unsigned'` with `verification.signatures === false` (§L.14). When
// the release state excludes both native Windows stages (§L.17) the three
// native Windows artifacts are skipped and listed under `excluded`.

import {
  constants,
  copyFileSync,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  closeSync,
  openSync,
  readFileSync,
  readlinkSync,
  readSync,
  rmdirSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { writeOversizeIgnores } from './release-artifact-routing.mjs';

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SLUG = 'sanctissimissa';
const PRODUCT = 'SanctissiMissa';
const PACKAGE_NAME = 'mba.robin.helloword';
/** Frozen release inputs (§L.8): each is a sha256 or `absent` in the release state. */
const INPUTS = ['assets/missal.db', '.env', '.env.local'];
/** Release profiles (§L.1 closed set). The collector records the one the state carries. */
const PROFILES = ['default', 'build-only'];
const NATIVE_WINDOWS_IDS = ['windows-native-standalone', 'windows-msi', 'windows-msix'];
const NATIVE_WINDOWS_STAGES = ['windows-msi', 'windows-msix'];
const EXCLUDED_REASON = 'not produced in this release (operator directive 2026-12-17: MSI and MSIX need a native Windows boot)';

function readJson(path) {
  const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object');
    return value;
  } catch {
    const error = new Error(`Invalid JSON object: ${path}`);
    error.code = 'INVALID_RELEASE_JSON';
    throw error;
  }
}

/**
 * Hash in-process. This shelled out to `sha256sum`, which a stock Windows host
 * does not have — so the collection aborted after every artifact had already
 * been copied into dist/, leaving a release staged but unmanifested. Node's
 * crypto is portable and streams, so the 194 MB corpus zip does not have to be
 * held in memory.
 */
export function sha256(path) {
  const hash = createHash('sha256');
  const CHUNK = 1 << 20;
  const buf = Buffer.allocUnsafe(CHUNK);
  const fd = openSync(path, 'r');
  try {
    let bytes;
    while ((bytes = readSync(fd, buf, 0, CHUNK, null)) > 0) hash.update(buf.subarray(0, bytes));
  } finally {
    closeSync(fd);
  }
  return hash.digest('hex');
}

// CRC-32 of a file and the central directory of a ZIP archive. The web ZIP is
// the one artifact whose source is its own final path, so a second collection
// at the same version cannot compare it to a fresh candidate: it reuses the
// archive only when every entry (name, size, CRC-32) is exactly today's
// dist-web file, and never rewrites it in place.
const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32File(path) {
  let crc = 0xFFFFFFFF;
  const buf = Buffer.allocUnsafe(1 << 20);
  const fd = openSync(path, 'r');
  try {
    let bytes;
    while ((bytes = readSync(fd, buf, 0, buf.length, null)) > 0) {
      for (let i = 0; i < bytes; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
    }
  } finally {
    closeSync(fd);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

/** Map every entry of a ZIP central directory to `{ crc, size }` (size = uncompressed). */
function readZipEntries(path) {
  const fd = openSync(path, 'r');
  try {
    const size = fstatSync(fd).size;
    const tailLength = Math.min(size, 22 + 0xFFFF);
    const tail = Buffer.alloc(tailLength);
    readExactly(fd, tail, size - tailLength);
    let eocd = -1;
    for (let i = tailLength - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50 && i + 22 + tail.readUInt16LE(i + 20) === tailLength) { eocd = i; break; }
    }
    if (eocd === -1) throw new Error('no end-of-central-directory record');
    const count = tail.readUInt16LE(eocd + 10);
    const directorySize = tail.readUInt32LE(eocd + 12);
    const directoryOffset = tail.readUInt32LE(eocd + 16);
    if (count === 0xFFFF || directorySize === 0xFFFFFFFF || directoryOffset === 0xFFFFFFFF) {
      throw new Error('ZIP64 archives are not verified');
    }
    if (directorySize > 64 << 20) throw new Error('central directory is implausibly large');
    const directory = Buffer.alloc(directorySize);
    readExactly(fd, directory, directoryOffset);
    const entries = new Map();
    let offset = 0;
    for (let n = 0; n < count; n++) {
      if (offset + 46 > directory.length || directory.readUInt32LE(offset) !== 0x02014b50) {
        throw new Error('central directory is damaged');
      }
      const crc = directory.readUInt32LE(offset + 16);
      const uncompressedSize = directory.readUInt32LE(offset + 24);
      const nameLength = directory.readUInt16LE(offset + 28);
      const extraLength = directory.readUInt16LE(offset + 30);
      const commentLength = directory.readUInt16LE(offset + 32);
      const name = directory.subarray(offset + 46, offset + 46 + nameLength).toString('utf8').replaceAll('\\', '/');
      entries.set(name, { crc, size: uncompressedSize });
      offset += 46 + nameLength + extraLength + commentLength;
    }
    return entries;
  } finally {
    closeSync(fd);
  }
}

function readExactly(fd, buffer, position) {
  let read = 0;
  while (read < buffer.length) {
    const bytes = readSync(fd, buffer, read, buffer.length - read, position + read);
    if (bytes <= 0) throw new Error('file is shorter than its central directory');
    read += bytes;
  }
}

/**
 * Change notes are a build INPUT, not an afterthought. `DOCS/CHANGELOG.md`
 * carries one `## v<version>` section per release; the section matching this
 * build is embedded in both manifests and written out as RELEASE_NOTES.
 *
 * The section is found by the full version first (`## v3.5.56954`) and then by
 * MAJOR.MINOR (`## v3.5`, §L.10), so notes are written per MINOR before the
 * stamp. `text` is the changelog content; a missing file is passed as null.
 *
 * A missing section yields empty notes that say so. It deliberately does NOT
 * fall back to boilerplate — the previous RELEASE_NOTES stub was hardcoded
 * prose about the "v0.5 browser-verified wave" that every later release
 * silently reprinted, which is worse than nothing because it reads as true.
 */
export function readChangeNotes(version, text) {
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const empty = {
    source: 'DOCS/CHANGELOG.md',
    present: false,
    heading: null,
    highlights: [],
    markdown: `No changelog section for v${version}. Add a "## v${version}" section to DOCS/CHANGELOG.md.`,
  };
  if (typeof text !== 'string') return empty;
  const lines = text.split('\n');
  const fullVersion = new RegExp(`^##\\s+v${escapeRe(version)}(\\s|$)`);
  const majorMinor = new RegExp(`^##\\s+v${escapeRe(version.split('.').slice(0, 2).join('.'))}(?![.\\d])(\\s|$)`);
  let start = lines.findIndex((l) => fullVersion.test(l));
  if (start === -1) start = lines.findIndex((l) => majorMinor.test(l));
  if (start === -1) return empty;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+v/.test(lines[i]) || /^---\s*$/.test(lines[i])) { end = i; break; }
  }
  const body = lines.slice(start + 1, end);
  // Highlights are the top-level bullets before the first sub-heading.
  const firstSub = body.findIndex((l) => /^###\s/.test(l));
  const highlightScope = firstSub === -1 ? body : body.slice(0, firstSub);
  const highlights = highlightScope
    .filter((l) => /^-\s+/.test(l))
    .map((l) => l.replace(/^-\s+/, '').trim());
  return {
    source: 'DOCS/CHANGELOG.md',
    present: true,
    heading: lines[start].replace(/^##\s+/, '').trim(),
    highlights,
    markdown: body.join('\n').trim(),
  };
}

/** Compare two `MAJOR.MINOR.BUILD` versions numerically: -1, 0 or 1. */
function compareVersions(a, b) {
  const [pa, pb] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  return 0;
}

/** lstat, or null when nothing is at the path (a dangling link still counts as present). */
function lstatOrNull(path) {
  try {
    return lstatSync(path);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

/** `<what is there>` for a conflict message. */
function describeEntry(path) {
  const st = lstatSync(path);
  if (st.isSymbolicLink()) return `a symlink to ${readlinkSync(path)}`;
  if (st.isDirectory()) return 'a directory';
  if (st.isFile()) return 'a regular file';
  return 'an entry of another kind';
}

/**
 * Collect one stamped release set into `dist/v<VERSION>/` and return the
 * manifest. `root` is the checkout (the repository root by default), `partial`
 * selects per-host collection, and `exec` runs the external tools (git, zip,
 * apksigner, aapt2, jarsigner) — `execFileSync` unless a caller injects one.
 *
 * Per-host collection (`--partial` / `RELEASE_PARTIAL=1`).
 *
 * Linux produces deb/AppImage/rpm and cross EXE/NSIS; native Windows produces
 * the unsigned EXE/MSI/MSIX. Strict collection requires both hosts' same-release
 * outputs and the native verification receipt to have been gathered into this
 * checkout, unless the release state excludes both native Windows stages
 * (§L.17), in which case those three artifacts are listed under `excluded`.
 *
 * In partial mode a missing artifact is recorded with its reason and skipped,
 * the manifest is marked `partial`, and `missing[]` names exactly what still
 * has to come from another host. Strict mode is unchanged and remains the
 * default, so a genuine single-host complete set still fails loudly if it is
 * incomplete.
 */
export function collectArtifacts({ root = REPOSITORY_ROOT, partial = false, exec = execFileSync } = {}) {
  root = resolve(root);
  const DIST = resolve(root, 'dist');
  const WEBDIST = resolve(root, 'dist-web');
  const PARTIAL = Boolean(partial);
  const missing = [];

  const versionJson = readJson(resolve(root, 'version.json'));
  const VERSION = versionJson.version;
  if (typeof VERSION !== 'string' || !/^\d+\.\d+\.\d+$/.test(VERSION) ||
    !Number.isSafeInteger(versionJson.versionCode) || versionJson.versionCode <= 0 ||
    typeof versionJson.buildDate !== 'string' || !Number.isFinite(Date.parse(versionJson.buildDate))) {
    throw new Error('version.json has an invalid release version, versionCode or buildDate');
  }
  const VERSION_CODE = String(versionJson.versionCode);
  const PREFIX = `${SLUG}-v${VERSION}`;
  const ARCHIVE_DIR = join(root, 'dist', `v${VERSION}`);
  const ARCHIVE_REL = `dist/v${VERSION}`;
  const [windowsMajor, windowsMinor] = VERSION.split('.');
  const WINDOWS_VERSIONS = { canonical: VERSION, msi: `${windowsMajor}.${windowsMinor}.0`, msix: `${windowsMajor}.${windowsMinor}.0.0` };

  if (readFileSync(resolve(root, 'version.txt'), 'utf8').trim() !== VERSION) {
    throw new Error('version.txt and version.json disagree');
  }
  const packageJson = readJson(resolve(root, 'package.json'));
  const tauriConfig = readJson(resolve(root, 'src-tauri/tauri.conf.json'));
  if (versionJson.productName !== PRODUCT || versionJson.internalName !== SLUG ||
    versionJson.packageName !== PACKAGE_NAME || packageJson.name !== SLUG ||
    packageJson.productName !== PRODUCT || packageJson.version !== VERSION ||
    tauriConfig.productName !== PRODUCT || tauriConfig.identifier !== PACKAGE_NAME ||
    tauriConfig.version !== VERSION || tauriConfig.bundle?.android?.versionCode !== versionJson.versionCode) {
    throw new Error('Release package, Tauri and version metadata must agree on the SanctissiMissa identity/version');
  }
  const releaseState = readJson(resolve(root, `${SLUG}-release-state.json`));
  const sourceCommit = exec('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const sourceBranch = exec('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8' }).trim();
  if (releaseState.stampPending || releaseState.version !== VERSION || releaseState.sourceHead !== sourceCommit) {
    throw new Error('Release state does not match the current stamped version and source commit');
  }
  const isHash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  const inputHashes = releaseState.inputHashes;
  if (!inputHashes || typeof inputHashes !== 'object' || Array.isArray(inputHashes) ||
    !isHash(inputHashes['assets/missal.db']) ||
    !['.env', '.env.local'].every((name) => inputHashes[name] === 'absent' || isHash(inputHashes[name]))) {
    throw new Error('Release state requires frozen hashes for assets/missal.db, .env and .env.local');
  }
  if (!Array.isArray(releaseState.completedStages) ||
    !releaseState.completedStages.every((stage) => typeof stage === 'string')) {
    throw new Error('Release state requires a completedStages array');
  }
  for (const [name, expected] of Object.entries(inputHashes)) {
    if (!INPUTS.includes(name) || !(expected === 'absent' || isHash(expected))) {
      throw new Error('Release state contains an invalid input hash');
    }
    const path = resolve(root, name);
    if ((existsSync(path) ? sha256(path) : 'absent') !== expected) {
      throw new Error(`Release input changed since the frozen build: ${name}`);
    }
  }
  const profile = releaseState.profile ?? 'default';
  if (!PROFILES.includes(profile)) {
    throw new Error(`Release state carries an unknown profile: ${String(profile)}`);
  }
  // §L.17: only the exclusion of both native Windows stages lifts the
  // requirement for the three native Windows artifacts.
  const excludedStages = Array.isArray(releaseState.excludedStages) ? releaseState.excludedStages : [];
  const nativeWindowsExcluded = NATIVE_WINDOWS_STAGES.every((stage) => excludedStages.includes(stage));
  const excluded = nativeWindowsExcluded ? NATIVE_WINDOWS_IDS.map((id) => ({ id, reason: EXCLUDED_REASON })) : [];

  // dist/ is an append-only release archive. Older versions remain in place;
  // cleanup and deployment retention are separate, explicit operator actions.

  const sourceStages = {
    'web-pwa': 'web',
    'linux-deb': 'linux',
    'linux-appimage': 'linux',
    'linux-rpm': 'linux',
    'windows-standalone': 'windows',
    'windows-nsis': 'windows',
    'windows-native-standalone': 'windows-msi',
    'windows-msi': 'windows-msi',
    'windows-msix': 'windows-msix',
    'android-apk-release': 'android-release',
    'android-aab-release': 'android-release',
    'android-native-debug-symbols': 'symbols',
  };

  function exactOne(dir, predicate, label) {
    if (!existsSync(dir)) throw new Error(`${label}: missing directory ${dir}`);
    const matches = readdirSync(dir).filter(predicate).sort();
    if (matches.length !== 1) {
      throw new Error(`${label}: expected exactly one current artifact in ${dir}, found ${matches.join(', ') || 'none'}`);
    }
    return join(dir, matches[0]);
  }

  /** Wrap a source entry so partial mode records the gap instead of aborting. */
  function optional(id, platform, kind, build) {
    try {
      if (!releaseState.completedStages.includes(sourceStages[id])) {
        throw new Error(`Required build stage is still pending: ${sourceStages[id]}`);
      }
      return build();
    } catch (err) {
      if (!PARTIAL || err.code === 'INVALID_RELEASE_JSON') throw err;
      missing.push({ id, platform, kind, reason: err.message });
      console.warn(`  ⏭  ${id}: unavailable or unverified — ${err.message}`);
      return null;
    }
  }

  // A native receipt ties installer-format versions and exact binary hashes to
  // the frozen full release, so an old mapped-version MSI cannot be collected.
  // It is accepted only when it declares unsigned packaging (§L.14): the
  // packages are produced without signing keys and the Store signs on submission.
  function nativeWindowsArtifact(kind) {
    const target = resolve(root, 'src-tauri/target/windows-native');
    const receipt = readJson(join(target, `${PREFIX}-windows-native-metadata.json`));
    if (receipt.version !== VERSION || receipt.sourceHead !== sourceCommit ||
      receipt.msiVersion !== WINDOWS_VERSIONS.msi || receipt.msixVersion !== WINDOWS_VERSIONS.msix) {
      throw new Error('Native Windows receipt does not match the frozen release or package verification');
    }
    if (receipt.signing !== 'unsigned' || receipt.verification?.signatures !== false) {
      throw new Error('Native Windows receipt does not declare unsigned packaging for the frozen release');
    }
    const artifact = receipt.artifacts?.[kind];
    if (!artifact || typeof artifact.path !== 'string' || isAbsolute(artifact.path) ||
      /^[A-Za-z]:|^\\\\/.test(artifact.path) || !/^[a-f0-9]{64}$/.test(artifact.sha256)) {
      throw new Error(`Native Windows receipt has no valid ${kind} artifact`);
    }
    const path = resolve(target, artifact.path.replaceAll('\\', '/'));
    const inside = relative(target, path);
    if (!inside || inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside)) {
      throw new Error('Native Windows receipt path escapes its target directory');
    }
    if (!existsSync(path) || !statSync(path).isFile() || sha256(path) !== artifact.sha256) {
      throw new Error(`Native Windows ${kind} does not match its release receipt hash`);
    }
    return path;
  }

  const sourceSpecs = [
    {
      id: 'linux-deb', platform: 'linux', kind: 'deb', filename: `${PREFIX}-linux-amd64.deb`,
      build: () => exactOne(resolve(root, 'src-tauri/target/release/bundle/deb'),
        (f) => f.endsWith('.deb') && [SLUG, PRODUCT].some((name) => f.startsWith(`${name}_${VERSION}_`)), 'Linux deb'),
    },
    {
      id: 'linux-appimage', platform: 'linux', kind: 'appimage', filename: `${PREFIX}-linux-amd64.AppImage`,
      build: () => exactOne(resolve(root, 'src-tauri/target/release/bundle/appimage'),
        (f) => f.endsWith('.AppImage') && [SLUG, PRODUCT].some((name) => f.startsWith(`${name}_${VERSION}_`)), 'Linux AppImage'),
    },
    {
      // §L.3: the single .rpm under bundle/rpm whose name carries the version.
      id: 'linux-rpm', platform: 'linux', kind: 'rpm', filename: `${PREFIX}-linux-amd64.rpm`,
      build: () => exactOne(resolve(root, 'src-tauri/target/release/bundle/rpm'),
        (f) => f.endsWith('.rpm') && f.includes(VERSION), 'Linux rpm'),
    },
    {
      id: 'windows-standalone', platform: 'windows', kind: 'exe', filename: `${PREFIX}-windows-x64-standalone.exe`,
      build: () => resolve(root, 'src-tauri/target/x86_64-pc-windows-msvc/release/sanctissimissa.exe'),
    },
    {
      id: 'windows-nsis', platform: 'windows', kind: 'nsis', filename: `${PREFIX}-windows-x64-setup.exe`,
      build: () => exactOne(resolve(root, 'src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis'),
        (f) => f === `SanctissiMissa_${VERSION}_x64-setup.exe`, 'Windows NSIS'),
    },
    {
      id: 'windows-native-standalone', platform: 'windows', kind: 'exe-native', filename: `${PREFIX}-windows-x64-native-standalone.exe`,
      build: () => nativeWindowsArtifact('exe'),
    },
    {
      id: 'windows-msi', platform: 'windows', kind: 'msi', filename: `${PREFIX}-windows-x64.msi`, installer_version: WINDOWS_VERSIONS.msi,
      build: () => nativeWindowsArtifact('msi'),
    },
    {
      id: 'windows-msix', platform: 'windows', kind: 'msix', filename: `${PREFIX}-windows-x64.msix`, installer_version: WINDOWS_VERSIONS.msix,
      build: () => nativeWindowsArtifact('msix'),
    },
    {
      id: 'android-apk-release', platform: 'android', kind: 'apk-release', filename: `${PREFIX}-android-universal-release.apk`,
      build: () => exactOne(resolve(root, 'src-tauri/gen/android/app/build/outputs/apk/universal/release'),
        (f) => f === `${PREFIX}-universal-release.apk`, 'Android release APK'),
    },
    {
      id: 'android-aab-release', platform: 'android', kind: 'aab-release', filename: `${PREFIX}-android-universal-release.aab`,
      build: () => exactOne(resolve(root, 'src-tauri/gen/android/app/build/outputs/bundle/universalRelease'),
        (f) => f === `${PREFIX}-universal-release.aab`, 'Android release AAB'),
    },
    {
      id: 'android-native-debug-symbols', platform: 'android', kind: 'native-debug-symbols', filename: `${PREFIX}-android-native-debug-symbols.zip`,
      build: () => exactOne(resolve(root, 'src-tauri/gen/android/app/build/outputs/native-debug-symbols/universalRelease'),
        (f) => f === `${PREFIX}-android-native-debug-symbols.zip`, 'Android native debug symbols'),
    },
  ];
  const sources = [];
  for (const { id, platform, kind, filename, installer_version, build } of sourceSpecs) {
    if (nativeWindowsExcluded && NATIVE_WINDOWS_IDS.includes(id)) continue;
    sources.push({
      id, platform, kind, filename,
      ...(installer_version ? { installer_version } : {}),
      source: optional(id, platform, kind, build),
    });
  }

  // `optional()` yields null for anything this host cannot produce (partial mode).
  const present = sources.filter((a) => a.source !== null);
  for (const artifact of present) {
    if (!existsSync(artifact.source)) {
      if (!PARTIAL) throw new Error(`${artifact.id}: missing ${artifact.source}`);
      missing.push({ id: artifact.id, platform: artifact.platform, kind: artifact.kind, reason: `missing ${artifact.source}` });
    }
  }
  const staged = present.filter((a) => existsSync(a.source));

  // Web/PWA is another required matrix row, including when it is absent on a
  // partial host. Validate inputs first; the ZIP is then written by zip at its
  // final path in the archive and never rewritten in place.
  const webReady = optional('web-pwa', 'web', 'pwa-zip', () => {
    // registerSW.js no longer emitted since AM.08: registration is bundled via
    // virtual:pwa-register (src/pwa/pwaUpdate.ts initSelfApplyingUpdates).
    for (const required of [
      'index.html', 'assets', 'icon.png', 'icon-192.png', 'manifest.webmanifest',
      'sw.js', 'missal.db',
    ]) {
      if (!existsSync(join(WEBDIST, required))) throw new Error(`Web build missing dist-web/${required}`);
    }
    if (!readdirSync(WEBDIST).some((entry) => /^workbox-[\w-]+\.js$/.test(entry))) {
      throw new Error('Web build missing generated Workbox runtime');
    }
    return true;
  });

  const apkSources = staged.filter((a) => a.kind.startsWith('apk-'));
  // Android identity/signature verification only runs when Android artifacts are
  // actually present. Skipping it must be RECORDED, never silently implied by an
  // empty loop — `android_signatures_verified` is a claim the manifest makes.
  const androidVerified = apkSources.length > 0;
  if (!androidVerified) {
    if (!PARTIAL) throw new Error('no Android artifacts to verify — refusing to write a manifest claiming otherwise');
    console.warn('  ⏭  Android signature verification skipped: no Android artifacts on this host.');
  }
  if (androidVerified) {
    const buildToolsInner = resolve(process.env.ANDROID_HOME || join(homedir(), 'Android', 'Sdk'), 'build-tools');
    const latestBuildTools = readdirSync(buildToolsInner).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).at(-1);
    if (!latestBuildTools) throw new Error('Android build-tools are required to verify APKs');
    const apksigner = resolve(buildToolsInner, latestBuildTools, 'apksigner');
    const aapt2 = resolve(buildToolsInner, latestBuildTools, 'aapt2');
    for (const artifact of apkSources) {
      exec(apksigner, ['verify', '--verbose', artifact.source], { stdio: 'pipe' });
      const badging = exec(aapt2, ['dump', 'badging', artifact.source], { encoding: 'utf8' });
      const pkg = badging.match(/^package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'/m);
      if (!pkg || pkg[1] !== versionJson.packageName || pkg[2] !== VERSION_CODE || pkg[3] !== VERSION) {
        throw new Error(`${artifact.id}: embedded Android identity/version does not match version.json`);
      }
    }
  }
  const aab = staged.find((a) => a.kind === 'aab-release');
  if (aab) exec('jarsigner', ['-verify', aab.source], { stdio: 'pipe' });

  const changelogPath = resolve(root, 'DOCS/CHANGELOG.md');
  const changeNotes = readChangeNotes(VERSION, existsSync(changelogPath) ? readFileSync(changelogPath, 'utf8') : null);
  if (!changeNotes.present) {
    console.warn(`  ⚠ no DOCS/CHANGELOG.md section for v${VERSION} — manifests will carry empty change notes.`);
  } else {
    console.log(`  ⟳ change notes: ${changeNotes.highlights.length} highlight(s) from DOCS/CHANGELOG.md`);
  }

  const jsonName = `${PREFIX}-release-manifest.json`;
  const xmlName = `${PREFIX}-release-manifest.xml`;
  const notesName = `${PREFIX}-release-notes.md`;
  // Validate predecessor metadata before any durable-file mutation. Its hashes
  // are never proof that a destination still contains those bytes.
  if (existsSync(join(ARCHIVE_DIR, jsonName))) {
    const previous = readJson(join(ARCHIVE_DIR, jsonName));
    if (previous.schema !== 'mba.robin.release-manifest.v1' || previous.slug !== SLUG ||
      previous.project !== PRODUCT || previous.version !== VERSION ||
      previous.versionCode !== versionJson.versionCode || previous.source?.commit !== sourceCommit) {
      throw new Error('Existing release manifest belongs to a different release identity/source');
    }
  }
  if (existsSync(join(ARCHIVE_DIR, xmlName)) &&
    !readFileSync(join(ARCHIVE_DIR, xmlName), 'utf8').includes(`version="${VERSION}" versionCode="${VERSION_CODE}"`)) {
    throw new Error('Existing release XML does not match this version');
  }
  if (existsSync(join(ARCHIVE_DIR, notesName)) &&
    !readFileSync(join(ARCHIVE_DIR, notesName), 'utf8').startsWith(`# ${PRODUCT} v${VERSION}\n`)) {
    throw new Error('Existing release notes do not match this product/version');
  }

  const location = (path) => [{ role: 'canonical-checkout-dist', transport: 'local-fs', host: 'developer-workstation', path, public: false }];

  // Check the entire set before copying any absent artifact. A conflict is an
  // error even in partial mode; it cannot be relabeled or silently overwritten.
  for (const artifact of staged) {
    if (!statSync(artifact.source).isFile()) throw new Error(`${artifact.id}: source is not a file`);
    artifact.expectedHash = sha256(artifact.source);
    const destination = join(ARCHIVE_DIR, artifact.filename);
    if (existsSync(destination) && (!statSync(destination).isFile() || sha256(destination) !== artifact.expectedHash)) {
      throw new Error(`Conflicting bytes at existing release artifact: ${destination}`);
    }
  }
  mkdirSync(ARCHIVE_DIR, { recursive: true });
  const copied = [];
  for (const artifact of staged) {
    const destination = join(ARCHIVE_DIR, artifact.filename);
    const reused = existsSync(destination);
    if (!reused) copyFileSync(artifact.source, destination, constants.COPYFILE_EXCL);
    const hash = sha256(destination);
    if (hash !== artifact.expectedHash) throw new Error(`${artifact.id}: staged bytes changed during collection`);
    copied.push({
      id: artifact.id, platform: artifact.platform, kind: artifact.kind, filename: artifact.filename,
      ...(artifact.platform === 'windows' ? { canonical_version: VERSION } : {}),
      ...(artifact.installer_version ? { installer_version: artifact.installer_version } : {}),
      size_bytes: statSync(destination).size,
      sha256: hash,
      locations: location(destination),
      link: `dist/${artifact.filename}`,
    });
    console.log(`  ✓ ${artifact.id} → ${ARCHIVE_REL}/${artifact.filename}${reused ? ' (matching bytes reused)' : ''}`);
  }

  /** Every file under `dir`, keyed by its `/`-separated relative name. */
  function listWebFiles(dir, prefix = '') {
    const files = new Map();
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const name = `${prefix}${entry.name}`;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        for (const [nested, nestedPath] of listWebFiles(path, `${name}/`)) files.set(nested, nestedPath);
      } else if (statSync(path).isFile()) {
        files.set(name, path);
      } else {
        throw new Error(`Web build entry is not a regular file: dist-web/${name}`);
      }
    }
    return files;
  }

  /** The archive must hold exactly today's dist-web files, by name, size and CRC-32. */
  function verifyWebArchive(destination) {
    const conflict = (detail) => new Error(`Conflicting bytes at existing release artifact: ${destination} — ${detail}`);
    let entries;
    try {
      entries = readZipEntries(destination);
    } catch (err) {
      throw conflict(err.message);
    }
    const files = listWebFiles(WEBDIST);
    for (const [name, path] of files) {
      const entry = entries.get(name);
      if (!entry) throw conflict(`no entry for dist-web/${name}`);
      if (entry.size !== statSync(path).size || entry.crc !== crc32File(path)) {
        throw conflict(`entry ${name} differs from dist-web/${name}`);
      }
    }
    for (const name of entries.keys()) {
      if (!name.endsWith('/') && !files.has(name)) throw conflict(`entry ${name} has no file in dist-web/`);
    }
  }

  function archiveWeb(destination) {
    if (existsSync(destination)) {
      if (!statSync(destination).isFile()) {
        throw new Error(`Conflicting entry at ${ARCHIVE_REL}/${basename(destination)}: ${describeEntry(destination)}`);
      }
      verifyWebArchive(destination);
      return 'matching archive reused';
    }
    const entries = readdirSync(WEBDIST).sort();
    let method = 'zip -X -r';
    try {
      // -X excludes access-time extra fields: reading the same inputs a second
      // time must produce the same bytes on the same host. The archive is
      // written at its final path, from dist-web/ as the working directory.
      exec('zip', ['-X', '-r', destination, ...entries], { cwd: WEBDIST, stdio: 'inherit' });
    } catch (err) {
      if (err.code !== 'ENOENT' || process.platform !== 'win32') throw err;
      method = 'Compress-Archive';
      exec('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-Command',
        `Compress-Archive -Path ${entries.map((e) => `'${e.replace(/'/g, "''")}'`).join(',')} ` +
        `-DestinationPath '${destination.replace(/'/g, "''")}' -CompressionLevel Optimal`,
      ], { cwd: WEBDIST, stdio: 'inherit' });
    }
    verifyWebArchive(destination);
    return method;
  }

  if (webReady) {
    const filename = `${PREFIX}-web-pwa.zip`;
    const destination = join(ARCHIVE_DIR, filename);
    const method = archiveWeb(destination);
    copied.unshift({
      id: 'web-pwa', platform: 'web', kind: 'pwa-zip', filename,
      size_bytes: statSync(destination).size,
      sha256: sha256(destination),
      locations: location(destination),
      link: `dist/${filename}`,
    });
    console.log(`  ✓ web-pwa → ${ARCHIVE_REL}/${filename} (${method})`);
  }

  // Strict, complete collection only: one relative root link per artifact. An
  // entry already there must be a symlink to this very target. Partial mode
  // creates no link at all.
  function linkRootArtifacts() {
    for (const artifact of copied) {
      const linkPath = join(DIST, artifact.filename);
      const target = `v${VERSION}/${artifact.filename}`;
      const existing = lstatOrNull(linkPath);
      if (existing) {
        const sameTarget = existing.isSymbolicLink() &&
          (readlinkSync(linkPath) === target || resolve(dirname(linkPath), readlinkSync(linkPath)) === resolve(DIST, target));
        if (!sameTarget) throw new Error(`Conflicting entry at dist/${artifact.filename}: ${describeEntry(linkPath)}`);
        console.log(`  ↺ dist/${artifact.filename} → ${target} (already linked)`);
      } else {
        symlinkSync(target, linkPath, 'file');
        console.log(`  ↦ dist/${artifact.filename} → ${target}`);
      }
    }
  }

  /** Remove a symlink (never its target). Windows removes a directory link through rmdir. */
  function removeLink(path) {
    try {
      unlinkSync(path);
    } catch (err) {
      if (!['EPERM', 'EACCES', 'EISDIR', 'ENOTDIR'].includes(err.code)) throw err;
      rmdirSync(path);
    }
  }

  // Strict, complete collection only: dist/latest names the release directory.
  // It moves to this version only when this version is numerically at least
  // the one it names today — a later older build never moves it back — and a
  // real file or directory at that path is never replaced.
  function pointLatest() {
    const latestPath = join(DIST, 'latest');
    const target = `v${VERSION}`;
    const existing = lstatOrNull(latestPath);
    if (!existing) {
      symlinkSync(target, latestPath, 'dir');
      console.log(`  ↦ dist/latest → ${target}`);
      return;
    }
    if (!existing.isSymbolicLink()) {
      throw new Error(`dist/latest is a real ${existing.isDirectory() ? 'directory' : 'file'}; it is never replaced`);
    }
    const current = readlinkSync(latestPath);
    const named = /^v(\d+\.\d+\.\d+)$/.exec(basename(current));
    if (!named) throw new Error(`dist/latest names ${current}, which is not a release version directory; it is never replaced`);
    if (compareVersions(VERSION, named[1]) < 0) {
      console.log(`  ↺ dist/latest stays on v${named[1]}; v${VERSION} is older and never moves it back`);
      return;
    }
    removeLink(latestPath);
    symlinkSync(target, latestPath, 'dir');
    console.log(`  ↦ dist/latest → ${target}`);
  }

  const manifest = {
    schema: 'mba.robin.release-manifest.v1',
    project: PRODUCT,
    slug: SLUG,
    version: VERSION,
    versionCode: versionJson.versionCode,
    built_at: versionJson.buildDate,
    release_status: PARTIAL ? 'partial' : 'release-candidate',
    profile,
    archive: { directory: ARCHIVE_REL, latest: 'dist/latest' },
    windows_signing: 'unsigned',
    deployment: profile === 'build-only'
      ? { status: 'out-of-scope', note: 'build-only release: nothing was deployed' }
      : { status: 'not-run-by-collector' },
    host: { platform: process.platform, complete: !PARTIAL && missing.length === 0 },
    missing,
    ...(excluded.length ? { excluded } : {}),
    working_status: process.env.RELEASE_WORKING_STATUS || 'unknown',
    source: { commit: sourceCommit, branch: sourceBranch },
    change_notes: changeNotes,
    artifacts: copied,
    windows_versions: WINDOWS_VERSIONS,
    verification: { sha256_command: 'sha256sum <filename>', android_signatures_verified: androidVerified,
      windows_package_signatures_verified: false,
      windows_store_runtime: 'unverified', windows_store_acceptance: 'unverified',
      android_play_delivery: 'unverified (BP.1)' },
  };

  const xmlEscape = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const xmlArtifacts = copied.map((a) =>
    `  <artifact id="${xmlEscape(a.id)}" platform="${xmlEscape(a.platform)}" kind="${xmlEscape(a.kind)}"><filename>${xmlEscape(a.filename)}</filename><link>${xmlEscape(a.link)}</link><size_bytes>${a.size_bytes}</size_bytes><sha256>${a.sha256}</sha256></artifact>`
  ).join('\n');
  const xmlExcluded = excluded.map((entry) => `    <artifact id="${xmlEscape(entry.id)}">${xmlEscape(entry.reason)}</artifact>`).join('\n');
  const xmlVerification = `  <windows_versions canonical="${xmlEscape(VERSION)}" msi="${xmlEscape(WINDOWS_VERSIONS.msi)}" msix="${xmlEscape(WINDOWS_VERSIONS.msix)}"/>\n` +
    `  <verification windows_store_runtime="unverified" windows_store_acceptance="unverified" android_play_delivery="unverified (BP.1)"/>`;
  const xmlHighlights = changeNotes.highlights
    .map((h) => `    <highlight>${xmlEscape(h)}</highlight>`)
    .join('\n');
  const xmlChangeNotes =
    `  <change_notes source="${xmlEscape(changeNotes.source)}" present="${changeNotes.present}">\n` +
    (xmlHighlights ? `${xmlHighlights}\n` : '') +
    `  </change_notes>`;
  const xmlMissing = missing.map((entry) =>
    `    <artifact id="${xmlEscape(entry.id)}" platform="${xmlEscape(entry.platform)}" kind="${xmlEscape(entry.kind)}">${xmlEscape(entry.reason)}</artifact>`
  ).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<release schema="mba.robin.release-manifest.v1" version="${xmlEscape(VERSION)}" versionCode="${VERSION_CODE}" status="${manifest.release_status}">\n${xmlChangeNotes}\n` +
    `  <archive directory="${xmlEscape(manifest.archive.directory)}" latest="${xmlEscape(manifest.archive.latest)}"/>\n` +
    `  <deployment status="${xmlEscape(manifest.deployment.status)}"/>\n` +
    `  <windows_signing>${xmlEscape(manifest.windows_signing)}</windows_signing>\n` +
    `${xmlVerification}\n${xmlArtifacts}\n` +
    (excluded.length ? `  <excluded>\n${xmlExcluded}\n  </excluded>\n` : '') +
    `  <missing>\n${xmlMissing}\n  </missing>\n</release>\n`;
  const notes = `# ${PRODUCT} v${VERSION}\n\n${changeNotes.markdown}\n\n---\n\n` +
    `Built from commit ${sourceCommit}. See the adjacent release manifest for exact ` +
    `artifact hashes and verification state.\n\nCollection status: ${manifest.release_status}.\n` +
    (missing.length ? `\nMissing or unverified required artifacts:\n\n${missing.map((entry) => `- ${entry.id}: ${entry.reason}`).join('\n')}\n` : '') +
    '\nWindows packages are unsigned; the Store signs on submission. Platform runtime, Store acceptance and Play delivery verification remain separate gates.\n';

  const complete = !PARTIAL && missing.length === 0;
  if (complete) linkRootArtifacts();

  const metadata = [[jsonName, JSON.stringify(manifest, null, 2) + '\n'], [xmlName, xml], [notesName, notes]];
  for (const [filename, content] of metadata) {
    const destination = join(ARCHIVE_DIR, filename);
    if (existsSync(destination)) {
      if (readFileSync(destination, 'utf8') === content) continue;
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const extension = filename.slice(filename.lastIndexOf('.'));
      const qualifier = filename.slice(PREFIX.length + 1, -extension.length);
      const archive = join(ARCHIVE_DIR, 'rubric-runs', `${PREFIX}-${qualifier}-before-${timestamp}-${sha256(destination).slice(0, 12)}${extension}`);
      mkdirSync(dirname(archive), { recursive: true });
      if (existsSync(archive) && sha256(archive) !== sha256(destination)) {
        throw new Error(`Conflicting predecessor metadata archive: ${archive}`);
      }
      if (!existsSync(archive)) copyFileSync(destination, archive, constants.COPYFILE_EXCL);
    }
    writeFileSync(destination, content);
  }
  writeOversizeIgnores(ARCHIVE_DIR, manifest.artifacts);
  if (complete) pointLatest();

  console.log(`\nCollected ${copied.length} coherent artifacts for v${VERSION} under ${ARCHIVE_REL}; ${PARTIAL ? `partial inventory, ${missing.length} required artifact(s) missing or unverified; strict collection remains pending` : excluded.length ? `strict artifact collection passed with ${excluded.length} artifact(s) excluded from this release; platform/Store acceptance remains subject to recorded gates` : 'strict artifact collection passed; platform/Store acceptance remains subject to recorded gates'}.`);
  return manifest;
}

// The module stamps nothing on import: the collection runs only when executed
// directly. `RELEASE_ROOT` selects the checkout; otherwise the repository root.
const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  collectArtifacts({
    root: process.env.RELEASE_ROOT || REPOSITORY_ROOT,
    partial: process.argv.includes('--partial') || process.env.RELEASE_PARTIAL === '1',
    exec: execFileSync,
  });
}


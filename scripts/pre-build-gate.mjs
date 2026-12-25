#!/usr/bin/env node
/**
 * Pre-build gate — the single positive prescription for building.
 *
 * Every `npm run build:*` script calls this FIRST. If it exits non-zero,
 * the build does not proceed. This makes the correct path the only path:
 *
 *   1. Must be inside a git repo (no loose copies)
 *   2. Git working tree must be clean (no uncommitted source changes)
 *   3. dist/v<version>/ must not already hold a build at this version that this
 *      release did not place itself (prevents duplicate builds at the same
 *      version.build). An entry there is accepted exactly when it is release
 *      metadata or its producing stage is recorded as completed in a matching
 *      sanctissimissa-release-state.json (current version, current HEAD as
 *      sourceHead, no stamp pending). Without a matching state, every stamped
 *      entry fails.
 *   4. version.txt and version.json must agree
 *
 * If the gate fails, it tells you exactly what to do next.
 * There is no --force flag. The fix is always: commit, or stamp.
 */
import { execSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
process.chdir(ROOT);

function fail(msg) {
  console.error(`\nGATE FAIL: ${msg}\n`);
  process.exit(1);
}

// 1. version.txt must exist
let version;
try {
  version = readFileSync(join(ROOT, 'version.txt'), 'utf8').trim();
} catch {
  fail('no version.txt found — not a project root. Run builds from the repo root.');
}
if (!version) fail('version.txt is empty.');

// 2. Must be a git repo
try {
  execSync('git rev-parse --git-dir', { stdio: 'pipe' });
} catch {
  fail(`${ROOT} is not a git repository.\n` +
       `Building from a non-git copy produces untraceable artifacts.\n` +
       `Clone the repo properly before building.`);
}

// 3. Working tree must be clean (modified tracked files = unrecorded source)
let dirty;
try {
  dirty = execSync('git diff --name-only && git diff --cached --name-only', { encoding: 'utf8' }).trim();
} catch {
  dirty = '';
}
if (dirty) {
  fail('git working tree has uncommitted changes to tracked files.\n' +
       'Modified:\n' + dirty.split('\n').map(l => '  ' + l).join('\n') + '\n\n' +
       'Commit or stash before building. The version string must describe\n' +
       'the recorded source, not a local modification.');
}

// 4. dist/v<version>/ must not already hold a duplicate build at this version (§L.20).
// Incremental placement (§L.18) legitimately leaves earlier stages' artifacts there;
// they are accepted exactly when a release state matching this version and HEAD
// records their producing stage as completed. Without a matching state every
// stamped entry fails.
const distDir = join(ROOT, 'dist');
const archiveDir = join(distDir, `v${version}`);
if (existsSync(archiveDir)) {
  const prefix = `sanctissimissa-v${version}-`;
  const existing = readdirSync(archiveDir).filter(f => f.startsWith(prefix));
  if (existing.length > 0) {
    // A matching state: sanctissimissa-release-state.json at the repository root
    // with this version and this commit as sourceHead, not pending a stamp. If
    // either input cannot be read, there is no matching state.
    let head = '';
    let state = null;
    try {
      head = execSync('git rev-parse HEAD', { encoding: 'utf8', stdio: 'pipe' }).trim();
    } catch {
      head = '';
    }
    try {
      const parsed = JSON.parse(readFileSync(join(ROOT, 'sanctissimissa-release-state.json'), 'utf8'));
      if (head && parsed && typeof parsed === 'object' &&
          parsed.version === version && parsed.sourceHead === head && parsed.stampPending !== true) {
        state = parsed;
      }
    } catch {
      state = null;
    }
    const completedStages = state && Array.isArray(state.completedStages) ? state.completedStages : [];

    // Release metadata an entry is always allowed to be (with a matching state).
    const isReleaseMetadata = name =>
      name.endsWith('-release-manifest.json') ||
      name.endsWith('-release-manifest.xml') ||
      name.endsWith('-release-notes.md');

    // The stage that produces a stamped entry (§L.20's table); null for an unknown name.
    const producingStage = name => {
      if (name.endsWith('web-pwa.zip')) return 'web';
      if (name.includes('-linux-')) return 'linux';
      if (name.endsWith('windows-x64-standalone.exe') || name.endsWith('windows-x64-setup.exe')) return 'windows';
      if (name.endsWith('windows-x64-native-standalone.exe') || name.endsWith('windows-x64.msi')) return 'windows-msi';
      if (name.endsWith('windows-x64.msix')) return 'windows-msix';
      if (name.endsWith('android-universal-release.apk') || name.endsWith('android-universal-release.aab')) return 'android-release';
      if (name.endsWith('android-native-debug-symbols.zip')) return 'symbols';
      return null;
    };

    const duplicates = existing.filter(name => {
      if (!state) return true;                               // no matching state: every stamped entry fails
      if (isReleaseMetadata(name)) return false;             // release metadata
      const stage = producingStage(name);
      return !(stage && completedStages.includes(stage));    // otherwise only its producing stage's completion allows it
    });
    if (duplicates.length > 0) {
      fail(`dist/v${version}/ already holds ${duplicates.length} artifact(s) at version ${version} ` +
           `${state ? 'that this release did not place' : 'with no release state matching this version and HEAD'}.\n` +
           duplicates.map(f => '  ' + f).join('\n') + '\n\n' +
           'Rebuilding at the same version produces different binaries with the\n' +
           'same version string — a duplicate build event. ' +
           'To build again, start a new release: bash build_all.sh');
    }
  }
}

// 5. version.txt and version.json must agree
let versionJson;
try {
  versionJson = JSON.parse(readFileSync(join(ROOT, 'version.json'), 'utf8')).version;
} catch {
  fail('version.json is missing or invalid. To build again, start a new release: bash build_all.sh.');
}
if (versionJson !== version) {
  fail(`version.txt (${version}) and version.json (${versionJson}) disagree.\n` +
       'To build again, start a new release: bash build_all.sh.');
}

console.log(`GATE PASS: version=${version}, git clean, no duplicate in dist/`);

#!/usr/bin/env node

/**
 * Release state management for autonomous stamped resume.
 *
 * The first invocation of `npm run build:release` stamps once, writes
 * `sanctissimissa-release-state.json`, and runs named stages. A later invocation with a matching
 * lock resumes automatically at the first incomplete stage without stamping.
 * Mismatched/corrupt locks fail closed with exact remediation.
 *
 * Release profiles (ARCHITECTURE.md §L.1, §L.17): `RELEASE_PROFILES` is the single source of
 * the stages a release needs. `--build-only` selects the build-only profile (neither
 * `web-deploy` nor `test`); `--without-native-windows` (only with `--build-only`) excludes
 * `windows-msi` and `windows-msix`. The profile and the exclusions are recorded in the state
 * and carried by every write; a resume under another profile or exclusion exits 1 before
 * anything is written.
 */

import fs from 'node:fs';

// rustc SIGSEGVs (stack overflow) compiling the app lib with llama-cpp-2 in
// release+LTO on linux and the android/windows cross targets — give rustc a
// deep stack for every stage's child cargo (upstream hint: 16777216; doubled
// twice for headroom).
process.env.RUST_MIN_STACK ||= '67108864';
// Cross-compile rustc SIGSEGVs under full 16-way parallelism (memory pressure
// during LTO codegen) — bound cargo jobs for stability over speed.
process.env.CARGO_BUILD_JOBS ||= '6';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync, execSync, spawnSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Get root directory from deps, env, or default
 */
function getRoot(deps) {
  if (deps?.fixtureDir) {
    return deps.fixtureDir;
  }
  const env = deps?.env || process.env;
  return env.RELEASE_STATE_FIXTURE || env.RELEASE_ROOT || path.resolve(__dirname, '..');
}

/**
 * Get lock path for current root
 */
function getLockPath(root) {
  return path.join(root, 'sanctissimissa-release-state.json');
}

/**
 * Get the rubric-runs archive directory of a stamped release:
 * `<root>/dist/v<version>/rubric-runs` (§L.1, §L.2, §L.13).
 */
function getDistRubricRuns(root, version) {
  return path.join(root, 'dist', `v${version}`, 'rubric-runs');
}

/**
 * Expand a tilde-prefixed path to the home directory.
 * @param {string} value - The path to expand (may start with ~ or ~/)
 * @param {string} [home=os.homedir()] - The home directory to use
 * @returns {string} The expanded absolute path
 * @throws {Error} If the path starts with ~user (user-specific expansion is not supported)
 */
export function expandHomePath(value, home = os.homedir()) {
  if (value === '~') {
    return home;
  }
  if (value.startsWith('~/')) {
    return path.join(home, value.slice(2));
  }
  if (value.startsWith('~')) {
    throw new Error('User-specific path expansion (~user) is not supported');
  }
  return value;
}

/**
 * Version source: version.txt (MAJOR.MINOR.BUILD)
 * @param {string} root - The root directory
 * @returns {string} The current version string
 */
function readVersion(root) {
  return fs.readFileSync(path.join(root, 'version.txt'), 'utf-8').trim();
}

/**
 * Get current git HEAD commit hash
 * @param {string} root - The root directory
 * @returns {string} The current git HEAD commit hash
 */
function getSourceHead(root, fixture = false) {
  try {
    const topLevel = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    if (fs.realpathSync(topLevel) !== fs.realpathSync(root)) throw new Error('Release root is not the Git checkout root');
    return execFileSync('git', ['rev-parse', '--verify', 'HEAD'], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (error) {
    if (!fixture) throw error;
  }
  // Small hermetic fixtures intentionally have no real object database.
  const gitDir = path.join(root, '.git');
  const headPath = path.join(gitDir, 'HEAD');
  let headRef = fs.readFileSync(headPath, 'utf-8').trim();

  if (headRef.startsWith('ref: ')) {
    const refPath = path.join(gitDir, headRef.slice(5));
    return fs.readFileSync(refPath, 'utf-8').trim();
  }
  return headRef;
}

/**
 * The diagnosis of a state that excludes a stage outside the closed set (§L.17). `main` prints
 * it verbatim after its `❌`.
 */
const ONLY_EXCLUDABLE_MESSAGE = 'Only windows-msi and windows-msix can be excluded';

/**
 * Release state lock file structure
 * @typedef {Object} ReleaseState
 * @property {string} version - The version string (MAJOR.MINOR.BUILD)
 * @property {string} sourceHead - The git HEAD commit hash
 * @property {string} startedAt - ISO 8601 timestamp when release started
 * @property {string[]} completedStages - Array of completed stage names
 * @property {Record<string, string>} [inputHashes] - Frozen corpus/env hashes
 * @property {boolean} [stampPending] - Stamp/commit has not completed
 * @property {'default'|'build-only'} [profile] - Release profile; absent means 'default'
 * @property {('windows-msi'|'windows-msix')[]} [excludedStages] - Stages excluded from this release; absent means none
 */

/**
 * Read and validate the release lock file, or return null only when absent.
 * @param {string} lockPath - The lock file path
 * @returns {ReleaseState|null} The parsed release state with `profile` always set, or null
 * @throws {Error} If the lock file contains corrupt JSON or invalid structure
 */
function readLock(lockPath) {
  if (!fs.existsSync(lockPath)) {
    return null;
  }

  try {
    const content = fs.readFileSync(lockPath, 'utf-8');
    const parsed = JSON.parse(content);

    // Validate structure
    if (
      parsed === null || typeof parsed !== 'object' || Array.isArray(parsed) ||
      typeof parsed.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(parsed.version) ||
      typeof parsed.sourceHead !== 'string' || !parsed.sourceHead ||
      typeof parsed.startedAt !== 'string' ||
      !Number.isFinite(Date.parse(parsed.startedAt)) ||
      !Array.isArray(parsed.completedStages) ||
      (parsed.stampPending !== undefined && typeof parsed.stampPending !== 'boolean') ||
      (parsed.stampPending === true && parsed.completedStages.length !== 0) ||
      (parsed.inputHashes !== undefined && (
        parsed.inputHashes === null || typeof parsed.inputHashes !== 'object' || Array.isArray(parsed.inputHashes) ||
        !Object.values(parsed.inputHashes).every(value => typeof value === 'string' && /^(?:[a-f0-9]{64}|absent)$/.test(value))
      ))
    ) {
      throw new Error('Lock file has invalid structure');
    }

    // The profile decides the required stages; an absent profile is 'default' (every legacy state).
    const profile = parsed.profile === undefined ? 'default' : parsed.profile;
    if (!Object.hasOwn(RELEASE_PROFILES, profile)) {
      throw new Error('Lock file has invalid structure');
    }

    // Exclusions (§L.17): only the closed set, no duplicates, never a completed stage.
    if (parsed.excludedStages !== undefined && !Array.isArray(parsed.excludedStages)) {
      throw new Error('Lock file has invalid structure');
    }
    const excludedStages = parsed.excludedStages ?? [];
    if (!excludedStages.every(stage => EXCLUDABLE_STAGES.includes(stage))) {
      throw new Error(ONLY_EXCLUDABLE_MESSAGE);
    }
    if (new Set(excludedStages).size !== excludedStages.length) {
      throw new Error('Lock file has invalid structure');
    }
    const completedExclusion = excludedStages.find(stage => parsed.completedStages.includes(stage));
    if (completedExclusion !== undefined) {
      throw new Error(`Excluded stage ${completedExclusion} is recorded as completed`);
    }

    // Completed stages: within the required list, no duplicates, and `collect` only once every
    // required stage is complete.
    const required = requiredStages({ profile, excludedStages });
    if (
      !parsed.completedStages.every(stage => required.includes(stage)) ||
      new Set(parsed.completedStages).size !== parsed.completedStages.length ||
      (parsed.completedStages.includes('collect') && !required.every(stage => parsed.completedStages.includes(stage)))
    ) {
      throw new Error('Lock file has invalid structure');
    }

    return { ...parsed, profile };
  } catch (error) {
    if (error instanceof SyntaxError) {
      // JSON parse error - corrupt lock
      throw new Error('Lock file contains invalid JSON');
    }
    throw error;
  }
}

/**
 * Atomically write the release lock file
 * @param {ReleaseState} state - The release state to write
 * @param {string} lockPath - The lock file path
 */
function preserveState(lockPath, version, reason, outboxDir) {
  fs.mkdirSync(outboxDir, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const archivedPath = path.join(outboxDir,
    `sanctissimissa-v${version}-${reason}-${timestamp}-${randomUUID()}.json`);
  fs.copyFileSync(lockPath, archivedPath, fs.constants.COPYFILE_EXCL);
  return archivedPath;
}

function writeLock(state, lockPath, outboxDir) {
  if (fs.existsSync(lockPath)) preserveState(lockPath, state.version, 'release-state-before-update', outboxDir);
  const tempPath = `${lockPath}.${randomUUID()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tempPath, lockPath);
}

/**
 * Atomically append a completed stage to the lock
 * @param {string} stage - The stage name to mark complete
 * @param {string} lockPath - The lock file path
 */
function markStageComplete(stage, lockPath, outboxDir) {
  const lock = readLock(lockPath);
  if (!lock) {
    throw new Error('Cannot mark stage complete: no valid lock file');
  }

  if (lock.completedStages.includes(stage)) {
    throw new Error(`Stage ${stage} already marked complete`);
  }

  const updated = {
    ...lock,
    completedStages: [...lock.completedStages, stage],
  };

  writeLock(updated, lockPath, outboxDir);
}

/**
 * Check if lock matches current state
 * @param {ReleaseState} lock - The lock to check
 * @param {string} root - The root directory
 * @returns {boolean} True if the lock matches current version and sourceHead
 */
function lockMatchesCurrent(lock, root, fixture) {
  const currentVersion = readVersion(root);
  const currentHead = getSourceHead(root, fixture);

  if (lock.version !== currentVersion || lock.sourceHead !== currentHead) return false;
  if (!fixture || lock.inputHashes) {
    const current = getInputHashes(root);
    return Object.entries(current).every(([name, hash]) => lock.inputHashes?.[name] === hash);
  }
  return true;
}

/**
 * Frozen environment inputs (§L.8): the corpus database and both env files. `.env` and
 * `.env.local` may be `absent`; `assets/missal.db` must exist.
 */
function getInputHashes(root) {
  return Object.fromEntries(['assets/missal.db', '.env', '.env.local'].map(name => {
    const filename = path.join(root, name);
    if (!fs.existsSync(filename)) {
      if (name === '.env' || name === '.env.local') return [name, 'absent'];
      throw new Error('Release input assets/missal.db is missing');
    }
    return [name, createHash('sha256').update(fs.readFileSync(filename)).digest('hex')];
  }));
}

function isFixture(deps) {
  return Boolean(deps?.runCommand || deps?.fixtureDir || (deps?.env || process.env).RELEASE_STATE_FIXTURE);
}

function getOutboxDir(deps) {
  const env = deps?.env || process.env;
  const home = deps?.env?.HOME || deps?.fixtureDir || env.RELEASE_STATE_FIXTURE || env.HOME || os.homedir();
  return expandHomePath('~/outbox/sanctissimissa', home);
}

/**
 * Canonical stage order.
 * android-debug is REMOVED (operator rule 2026-09-16: no android-debug stage
 * ever — debug APKs are never shipped; android-release is the only Android
 * build stage).
 */
export const STAGE_ORDER = [
  'test', 'web', 'web-deploy', 'linux',
  'windows', 'windows-msi', 'windows-msix',
  'android-release', 'symbols', 'collect',
];

/**
 * Release profiles (§L.1, §L.17): the single source of the stages a release needs. `default`
 * runs every stage; `build-only` (`--build-only`) runs neither `web-deploy` nor `test`.
 * `STAGE_ORDER` stays the canonical order.
 */
export const RELEASE_PROFILES = Object.freeze({
  default: STAGE_ORDER,
  'build-only': STAGE_ORDER.filter((stage) => stage !== 'web-deploy' && stage !== 'test'),
});

/**
 * The closed set of stages `--without-native-windows` may exclude (§L.17), in canonical order.
 */
const EXCLUDABLE_STAGES = Object.freeze(['windows-msi', 'windows-msix']);

/**
 * The stages this release still needs: the profile's list minus the excluded stages (§L.1, §L.17).
 * No other code decides which stages a release needs.
 * @param {ReleaseState|null|undefined} lock - The release state
 * @returns {readonly string[]} The required stage names in canonical order
 */
export function requiredStages(lock) {
  const excluded = lock?.excludedStages ?? [];
  return RELEASE_PROFILES[lock?.profile ?? 'default'].filter((stage) => !excluded.includes(stage));
}

/** An exclusion list for messages: the excluded stages in canonical order, or `nothing`. */
function describeExclusion(excluded) {
  return EXCLUDABLE_STAGES.filter((stage) => excluded.includes(stage)).join(', ') || 'nothing';
}

/** Whether two exclusion lists name the same stages (order-insensitive). */
function sameExclusion(left, right) {
  return left.length === right.length && left.every((stage) => right.includes(stage));
}

/**
 * The profile of the invocation in progress. Every real child the driver starts (stamp and
 * stages) receives it as `SANCTISSIMISSA_RELEASE_PROFILE` (§L.1).
 */
let activeProfile = 'default';

/** One-line descriptions of the canonical stages for `--help`. */
const STAGE_DESCRIPTIONS = Object.freeze({
  test: 'Run the test suite',
  web: 'Build web/PWA',
  'web-deploy': 'Publish the completed web output to lite.sanctissimissa.com',
  linux: 'Build Linux deb, AppImage and rpm',
  windows: 'Build Windows x64 standalone PE and NSIS installer',
  'windows-msi': 'Build the MSI installer (Windows host only)',
  'windows-msix': 'Build the MSIX package (Windows host only)',
  'android-release': 'Build Android release APK and AAB',
  symbols: 'Package Android native debug symbols',
  collect: 'Collect and validate all release artifacts',
});

export const PENDING_RELEASE_EXIT_CODE = 2;

export function stageRunsOnHost(stage, platform) {
  if (!STAGE_ORDER.includes(stage)) return false;
  if (stage === 'collect') return platform === 'linux';
  if (['test', 'web', 'web-deploy'].includes(stage)) return ['linux', 'win32'].includes(platform);
  if (['windows-msi', 'windows-msix'].includes(stage)) return platform === 'win32';
  return platform === 'linux';
}

/**
 * Interrupt receipt filename
 */
export const INTERRUPT_RECEIPT_FILENAME = 'sanctissimissa-release-interrupt-receipt.json';

/**
 * Exit code when controlled interrupt occurs
 */
export const INTERRUPT_EXIT_CODE = 70;

/**
 * Exit code when receipt validation fails
 */
export const RECEIPT_MISMATCH_EXIT_CODE = 71;

/**
 * Interrupt receipt structure
 * @typedef {Object} InterruptReceipt
 * @property {string} target - The stage name where interrupt occurred
 * @property {true} consumed - Receipt consumption flag (always true)
 * @property {string} writtenAt - ISO 8601 timestamp when receipt was written
 */

/**
 * Get interrupt receipt path for fixture directory
 * @param {string} fixtureDir - The fixture directory path
 * @returns {string} The interrupt receipt file path
 */
export function getReceiptPath(fixtureDir) {
  return path.join(fixtureDir, INTERRUPT_RECEIPT_FILENAME);
}

/**
 * Read and validate interrupt receipt from fixture directory
 * @param {string} fixtureDir - The fixture directory path
 * @returns {InterruptReceipt|null} The parsed receipt, or null if file doesn't exist
 * @throws {Error} If the file exists but is invalid JSON or structurally malformed
 */
export function readInterruptReceipt(fixtureDir) {
  const receiptPath = getReceiptPath(fixtureDir);

  if (!fs.existsSync(receiptPath)) {
    return null;
  }

  try {
    const content = fs.readFileSync(receiptPath, 'utf-8');
    const parsed = JSON.parse(content);

    // Validate structure: { target: string, consumed: true, writtenAt: string }
    if (
      typeof parsed.target !== 'string' ||
      parsed.consumed !== true ||
      typeof parsed.writtenAt !== 'string'
    ) {
      throw new Error('Invalid interrupt receipt structure');
    }

    return parsed;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('Interrupt receipt contains invalid JSON');
    }
    throw error;
  }
}

/**
 * Atomically write interrupt receipt for a target stage
 * @param {string} target - The stage name being interrupted
 * @param {string} fixtureDir - The fixture directory path
 */
export function writeInterruptReceipt(target, fixtureDir) {
  const receiptPath = getReceiptPath(fixtureDir);
  const tempPath = `${receiptPath}.tmp`;

  const receipt = {
    target,
    consumed: true,
    writtenAt: new Date().toISOString(),
  };

  fs.writeFileSync(tempPath, JSON.stringify(receipt, null, 2), 'utf-8');
  fs.renameSync(tempPath, receiptPath);
}

/**
 * Unified command runner for stamp and stages.
 * Resolves from injected deps, environment, or runs real commands.
 * @param {string} name - Command name ('stamp' or stage name)
 * @param {Object} deps - Dependency injection object
 * @param {string} root - Root directory
 * @returns {Promise<number>} Exit code (0 for success)
 */
async function runCommand(name, deps, root) {
  // Injected stub runner
  if (deps?.runCommand) {
    const result = await deps.runCommand(name);
    return result ?? 0;
  }

  // Environment-selected hermetic stub mode
  const env = deps?.env || process.env;
  const isStub = env.RELEASE_STATE_RUNNER === 'stub';
  const fixtureDir = deps?.fixtureDir || env.RELEASE_STATE_FIXTURE;

  if (isStub && fixtureDir) {
    // Controlled interrupt protocol (stub mode only)
    const interruptTarget = env.RELEASE_STATE_INTERRUPT_AT;
    if (interruptTarget !== undefined) {
      // Validate interrupt target is a known stage
      if (!STAGE_ORDER.includes(interruptTarget)) {
        console.error(`❌ RELEASE_STATE_INTERRUPT_AT must be a canonical stage: ${STAGE_ORDER.join(', ')}`);
        return RECEIPT_MISMATCH_EXIT_CODE;
      }

      // Handle interrupt at target stage
      if (name === interruptTarget) {
        try {
          const receipt = readInterruptReceipt(fixtureDir);

          // First reach: write receipt and interrupt
          if (receipt === null) {
            const logPath = path.join(fixtureDir, 'sanctissimissa-release-stage-events.log');
            fs.appendFileSync(logPath, name + '\n', 'utf-8');
            writeInterruptReceipt(name, fixtureDir);
            console.log(`⏸️  Controlled interrupt at ${name} (receipt written)`);
            return INTERRUPT_EXIT_CODE;
          }

          // Receipt mismatch: fail closed
          if (receipt.target !== interruptTarget) {
            console.error(`❌ Interrupt receipt mismatch: receipt.target=${receipt.target}, RELEASE_STATE_INTERRUPT_AT=${interruptTarget}`);
            return RECEIPT_MISMATCH_EXIT_CODE;
          }

          // Resume: receipt matches, continue without re-stamping
          console.log(`▶️  Resuming from ${name} (receipt matched)`);
          return 0;
        } catch (err) {
          console.error(`❌ Interrupt receipt error: ${err.message}`);
          return RECEIPT_MISMATCH_EXIT_CODE;
        }
      }

      // Non-target stages: log normally
      const logPath = path.join(fixtureDir, 'sanctissimissa-release-stage-events.log');
      const logLine = `${name}\n`;
      fs.appendFileSync(logPath, logLine, 'utf-8');
      console.log(`🔧 [STUB] ${name}`);
      return 0;
    }

    // Normal stub logging (no interrupt requested)
    const logPath = path.join(fixtureDir, 'sanctissimissa-release-stage-events.log');
    const logLine = `${name}\n`;
    fs.appendFileSync(logPath, logLine, 'utf-8');
    console.log(`🔧 [STUB] ${name}`);
    return 0;
  }

  // Real command execution. Child stdout/stderr stay attached to the invoking
  // terminal: never background a build and never redirect its only evidence
  // to a disposable log file.
  if (isFixture(deps)) throw new Error('Fixture execution requires an injected runner or RELEASE_STATE_RUNNER=stub');
  const childEnv = { ...process.env, ...env, FORCE_COLOR: env.FORCE_COLOR || '1' };
  childEnv.SANCTISSIMISSA_RELEASE_PROFILE = activeProfile;
  childEnv.ANDROID_HOME ||= path.join(os.homedir(), 'Android', 'Sdk');
  childEnv.ANDROID_SDK_ROOT = childEnv.ANDROID_HOME;
  childEnv.NDK_HOME ||= path.join(childEnv.ANDROID_HOME, 'ndk', '27.0.12077973');
  if (!childEnv.JAVA_HOME && process.platform === 'linux') {
    const javaPath = execSync('command -v java', { encoding: 'utf8', env: childEnv }).trim();
    childEnv.JAVA_HOME = path.dirname(path.dirname(fs.realpathSync(javaPath)));
  }
  // Commerce channel per stage (ARCHITECTURE.md §L.19): the web and desktop stages sell through Web Billing and
  // the Android release through Google Play; the stamp and every other stage are left untouched.
  const STAGE_CHANNELS = { web: 'web', linux: 'web', windows: 'web', 'windows-msi': 'web', 'windows-msix': 'web', 'android-release': 'play' };
  if (STAGE_CHANNELS[name]) childEnv.VITE_COMMERCE_CHANNEL = STAGE_CHANNELS[name];
  const inherited = {
    cwd: root,
    stdio: 'inherit',
    env: childEnv,
  };

  // npm's Windows shim is absent in node_modules copied from Linux. Each host
  // must install its own CLI before running a production stage or the stamp.
  const tauriShim = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tauri.cmd' : 'tauri');
  if (!fs.existsSync(tauriShim)) {
    execSync('npm ci', inherited);
    if (!fs.existsSync(tauriShim)) throw new Error('npm ci did not install the host-local Tauri CLI shim');
  }

  if (name === 'stamp') {
    execFileSync(process.execPath, ['scripts/provision-secrets.mjs'], inherited);
    console.log('🔧 Stamp: npm run stamp');
    execSync('npm run stamp', inherited);
    execFileSync('cargo', ['update', '--workspace', '--offline'], { ...inherited, cwd: path.join(root, 'src-tauri') });
    const versionFiles = [
      'Package.appxmanifest', 'version.txt', 'version.json', 'package.json', 'package-lock.json',
      'src-tauri/Cargo.toml', 'src-tauri/Cargo.lock', 'src-tauri/tauri.conf.json',
    ];
    execFileSync('git', ['add', '--', ...versionFiles], inherited);
    execFileSync('git', ['commit', '--only', '-m',
      `v${readVersion(root)}: stamp complete release [skip ci]`, '--', ...versionFiles], inherited);
    return 0;
  }

  // Stage commands
  const stageCommands = {
    test: () => {
      console.log('🔧 Stage: test');
      // npm test runs at --test-concurrency=4 (195MB corpus DB children).
      // A corpus-loading child still dies file-level without diagnostics in
      // ~1 run in 10 under load (observed 2026-09-17, no kernel OOM/segv —
      // environmental). One deterministic retry with both outputs kept in
      // the train log; two consecutive failures fail the stage for real.
      const attempt = (args) => spawnSync('npm', args, { stdio: 'inherit', shell: false });
      const first = attempt(['test']);
      if (first.status === 0) return;
      console.warn('⚠ test stage failed once (corpus-load flake class) — deterministic retry with TAP evidence:');
      const second = attempt(['test', '--', '--test-reporter=tap']);
      if (second.status !== 0) {
        throw new Error(`test stage failed twice (first exit ${first.status}, retry exit ${second.status}) — see TAP output above`);
      }
      console.warn('⚠ test stage passed on retry; first-failure evidence retained above');
    },
    web: () => {
      console.log('🔧 Stage: web');
      execSync('npm run build:vite', inherited);
    },
    // Publishes the completed web output (REL.1 / operator 2026-09-18). Runs
    // before native packaging so a pending Windows installer never blocks web
    // publication; deploy-web.mjs never rebuilds or stamps, and its failure
    // leaves this stage incomplete and retryable under the same version.
    'web-deploy': () => {
      console.log('🔧 Stage: web-deploy');
      execFileSync(process.execPath, ['scripts/deploy-web.mjs'], inherited);
    },
    linux: () => {
      console.log('🔧 Stage: linux');
      execSync('npm exec -- tauri build --bundles deb,appimage,rpm --ci', inherited);
    },
    windows: () => {
      console.log('🔧 Stage: windows');
      execSync('npm run build:windows:unstamped', inherited);
    },
    'windows-msi': () => {
      console.log('🔧 Stage: windows-msi');
      execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-File',
        'scripts/sanctissimissa-v1.40.21223-windows-native-20260913.ps1', '-Kind', 'MSI'], inherited);
    },
    'windows-msix': () => {
      console.log('🔧 Stage: windows-msix');
      execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-File',
        'scripts/sanctissimissa-v1.40.21223-windows-native-20260913.ps1', '-Kind', 'MSIX'], inherited);
    },
    'android-debug': () => {
      console.log('🔧 Stage: android-debug');
      execFileSync(process.execPath, ['scripts/provision-secrets.mjs'], inherited);
      execSync('npm exec -- tauri android build --debug --apk --ci', inherited);
    },
    'android-release': () => {
      console.log('🔧 Stage: android-release');
      execFileSync(process.execPath, ['scripts/provision-secrets.mjs'], inherited);
      execSync('npm exec -- tauri android build --apk --aab --ci', {
        ...inherited,
        env: { ...inherited.env, CARGO_PROFILE_RELEASE_DEBUG: '2', CARGO_PROFILE_RELEASE_STRIP: 'false' },
      });
    },
    symbols: () => {
      console.log('🔧 Stage: symbols');
      execSync('npm run package:android-symbols', inherited);
    },
    collect: () => {
      console.log('🔧 Stage: collect');
      execSync('npm run collect-artifacts', inherited);
    },
  };

  const command = stageCommands[name];
  if (!command) {
    throw new Error(`Unknown command: ${name}`);
  }

  await command();
  return 0;
}

/**
 * Run a single stage and mark it complete
 * @param {string} stage - The stage name to run
 * @param {Object} [deps] - Optional dependency overrides
 * @param {string} [root] - Root directory
 * @param {string} [lockPath] - Lock file path
 * @returns {Promise<number>} Exit code
 */
export async function runReleaseStage(stage, deps, root, lockPath) {
  if (!STAGE_ORDER.includes(stage)) {
    throw new Error(`Unknown stage: ${stage}`);
  }

  root ||= getRoot(deps);
  lockPath ||= getLockPath(root);
  const platform = deps?.platform ?? (isFixture(deps) ? undefined : process.platform);
  if (platform && !stageRunsOnHost(stage, platform)) return PENDING_RELEASE_EXIT_CODE;
  const lock = readLock(lockPath);
  if (lock?.stampPending) throw new Error('Cannot run a release stage while stamp/commit is pending');
  // Only the state's own required list (profile minus exclusions) may run: `web-deploy` and
  // `test` therefore never run, are never marked complete and never simulated under build-only.
  const required = requiredStages(lock);
  if (!required.includes(stage)) {
    throw new Error(`Stage ${stage} is not part of the ${lock?.profile ?? 'default'} profile`);
  }
  if (stage === 'collect' && required.some(s => s !== 'collect' && !lock?.completedStages.includes(s))) {
    return PENDING_RELEASE_EXIT_CODE;
  }
  const exitCode = await runCommand(stage, deps, root);
  if (exitCode !== 0) {
    throw new Error(`Stage ${stage} failed with exit code ${exitCode}`);
  }

  markStageComplete(stage, lockPath, getOutboxDir(deps));
  return 0;
}

/**
 * Print usage information
 */
export function printUsage() {
  // Both lists are printed from RELEASE_PROFILES itself, so the help can never name a stage
  // the driver would not run (and never names android-debug).
  const stageLines = (profile) => RELEASE_PROFILES[profile]
    .map((stage) => `  ${stage.padEnd(19)}${STAGE_DESCRIPTIONS[stage]}`)
    .join('\n');
  console.log(`Usage: node release-state.mjs [options]

Options:
  --help, -h         Show this help message and exit
  --restart          Copy existing state to outbox and start a fresh stamped release
  --resume-only      Continue matching existing state; never stamp
  --clean-only       Copy matching state to outbox; retain the active state
  --build-only        Build and collect only: never publish the web app (excludes web-deploy and test)
  --without-native-windows  Exclude the windows-msi and windows-msix stages (requires --build-only)

Release stages, default profile:
${stageLines('default')}

Release stages, build-only profile:
${stageLines('build-only')}

The state file (sanctissimissa-release-state.json) enables resume after interruption:
- First run: stamps version and writes lock with empty completedStages
- Subsequent runs: resume at first incomplete stage (no stamp)
- Mismatched/corrupt locks: fail closed with remediation instructions`);
}

/**
 * Run a repository script from the release root with its output inherited (§L.4, §L.8):
 * `scripts/provision-secrets.mjs` and `scripts/verify-build-metadata.mjs`. Like every child
 * of the driver, the script receives the active profile. A non-zero exit fails the release.
 * @param {string} root - The release root
 * @param {Object} deps - Dependency injection object
 * @param {string} script - The script path relative to the release root
 * @param {string} label - What the step is called in the failure message
 */
function runDriverScript(root, deps, script, label) {
  const env = {
    ...process.env,
    ...(deps?.env || process.env),
    SANCTISSIMISSA_RELEASE_PROFILE: activeProfile,
  };
  try {
    execFileSync(process.execPath, [script], { cwd: root, stdio: 'inherit', env });
  } catch (error) {
    const outcome = error?.status === null || error?.status === undefined ? `signal ${error?.signal}` : `exit code ${error.status}`;
    throw new Error(`${label} failed: node ${script} did not exit 0 (${outcome})`);
  }
}

/**
 * The invocation's own flags for the resume hint (§L.1), read from the state that must be
 * resumed: `--build-only` under the build-only profile, `--without-native-windows` when the
 * state excludes stages, then `--resume-only`.
 * @param {ReleaseState} lock - The release state
 * @returns {string} The flags after `npm run build:release --`
 */
function resumeHintFlags(lock) {
  const flags = [];
  if ((lock.profile ?? 'default') === 'build-only') flags.push('--build-only');
  if ((lock.excludedStages ?? []).length) flags.push('--without-native-windows');
  flags.push('--resume-only');
  return flags.join(' ');
}

/**
 * Main release orchestration
 * @param {string[]} argv - Command line arguments
 * @param {Object} [deps] - Optional dependency overrides for testing
 * @returns {Promise<number>} Exit code (0 for success, non-zero for failure)
 */
export async function main(argv, deps = {}) {
  const env = deps.env || process.env;
  const args = argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    printUsage();
    return 0;
  }
  const MODES = ['--restart', '--clean-only', '--resume-only'];
  const restartFlag = args.includes('--restart');
  const cleanOnlyFlag = args.includes('--clean-only');
  const resumeOnlyFlag = args.includes('--resume-only');
  const buildOnly = args.includes('--build-only');
  const withoutNativeWindows = args.includes('--without-native-windows');
  const unknown = args.filter((arg) => !MODES.includes(arg) && arg !== '--build-only' && arg !== '--without-native-windows');
  if (unknown.length) {
    console.error(`❌ Unknown option: ${unknown[0]}`);
    return 1;
  }
  if ([restartFlag, cleanOnlyFlag, resumeOnlyFlag].filter(Boolean).length > 1) {
    console.error('❌ Choose at most one of --restart, --clean-only, --resume-only');
    return 1;
  }
  if (withoutNativeWindows && !buildOnly) {
    console.error('❌ --without-native-windows requires --build-only');
    return 1;
  }
  const requestedProfile = buildOnly ? 'build-only' : 'default';
  const requestedExclusion = withoutNativeWindows ? [...EXCLUDABLE_STAGES] : [];
  activeProfile = requestedProfile;

  const root = getRoot(deps);
  const lockPath = getLockPath(root);
  const outboxDir = getOutboxDir(deps);
  const fixture = isFixture(deps);
  if (env.WSL_INTEROP || env.WSL_DISTRO_NAME || (!fixture && /microsoft/i.test(os.release()))) {
    console.error('❌ Release builds are forbidden on WSL; use native Linux or Windows.');
    return 1;
  }
  if (!fixture && !['linux', 'win32'].includes(deps.platform ?? process.platform)) {
    console.error('❌ This release driver requires native Linux or Windows; no stamp was run.');
    return 1;
  }

  let lock;
  try {
    lock = readLock(lockPath);
  } catch (error) {
    if (!restartFlag) {
      // §L.17 names the out-of-set exclusion diagnosis verbatim; every other lock error is
      // reported as a mismatch or corruption.
      const diagnosis = error.message === ONLY_EXCLUDABLE_MESSAGE
        ? error.message
        : `Lock mismatch or corruption detected: ${error.message}`;
      console.error(`❌ ${diagnosis}`);
      console.error('Remediation: npm run build:release -- --restart preserves this state and starts fresh.');
      return 1;
    }
  }

  if (resumeOnlyFlag && !lock) {
    console.error('❌ --resume-only requires an existing matching release state; no stamp was run.');
    return 1;
  }
  if (lock?.stampPending && !restartFlag) {
    console.error('❌ Previous stamp/commit was interrupted. No second stamp was run; resolve tracked changes, then use --restart to preserve it and start a new invocation.');
    return 1;
  }

  // A resume (state present, no --restart) must name the same profile and the same exclusion
  // as the state; either difference exits 1 before anything is written.
  if (lock && !restartFlag && (lock.profile ?? 'default') !== requestedProfile) {
    console.error(`❌ Release state belongs to the ${lock.profile ?? 'default'} profile and this invocation requests ${requestedProfile}. Resume with the same --build-only flag, or use --restart.`);
    return 1;
  }
  if (lock && !restartFlag && !sameExclusion(lock.excludedStages ?? [], requestedExclusion)) {
    console.error(`❌ Release state excludes ${describeExclusion(lock.excludedStages ?? [])} and this invocation requests ${describeExclusion(requestedExclusion)}.`);
    return 1;
  }

  if (!fixture) {
    getSourceHead(root);
    const dirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    if (dirty) {
      console.error('❌ Commit tracked changes before building a recorded release source snapshot.');
      return 1;
    }
  }

  if (restartFlag && fs.existsSync(lockPath)) {
    const archivedPath = preserveState(lockPath, lock?.version || readVersion(root), 'release-state-restarted', outboxDir);
    console.log(`🔄 Copied old lock to ${archivedPath}`);
    lock = null;
  }

  if (cleanOnlyFlag && !lock) {
    console.log('ℹ️  No lock file found');
    return 0;
  }

  if (lock) {
    if (!fixture) {
      // §L.8: each host proves it resolved the same effective Vite environment before `.env.local`
      // is hashed and compared; §L.4/§L.17: the stamped metadata is verified before any stage runs.
      runDriverScript(root, deps, 'scripts/provision-secrets.mjs', 'Secret provisioning');
      runDriverScript(root, deps, 'scripts/verify-build-metadata.mjs', 'Build metadata verification');
    }
    try {
      if (!lockMatchesCurrent(lock, root, fixture)) throw new Error('Version, source HEAD, or input hashes differ');
    } catch (error) {
      console.error('❌ Lock mismatch or corruption detected:', error.message);
      console.error('Remediation: npm run build:release -- --restart preserves this state and starts fresh.');
      return 1;
    }
    if (cleanOnlyFlag) {
      const archivedPath = preserveState(lockPath, lock.version, 'release-state-cleaned', outboxDir);
      console.log(`📦 Copied lock to ${archivedPath}; active state retained. Use --restart for a fresh release.`);
      return 0;
    }
    console.log(`🔄 Resuming release v${lock.version}`);
    console.log(`Completed stages: ${lock.completedStages.join(', ') || 'none'}`);
  } else {
    // Validate non-Git inputs before burning a version or altering old state.
    if (!fixture) {
      if (fs.existsSync(path.join(root, 'release.lock'))) {
        console.error('❌ Legacy release.lock freezes the version. Preserve and resolve it before starting a new stamped release.');
        return 1;
      }
      getInputHashes(root);
    }
    console.log(`🚀 Starting fresh release (${requestedProfile} profile${requestedExclusion.length ? `, without ${requestedExclusion.join(', ')}` : ''})`);
    // The requested profile and exclusion are recorded on the predecessor and the final state;
    // every later write carries them unchanged.
    const invocation = {
      profile: requestedProfile,
      ...(requestedExclusion.length ? { excludedStages: requestedExclusion } : {}),
    };
    const predecessor = {
      version: readVersion(root),
      sourceHead: getSourceHead(root, fixture),
      startedAt: new Date().toISOString(),
      completedStages: [],
      ...invocation,
      stampPending: true,
      ...(!fixture ? { inputHashes: getInputHashes(root) } : {}),
    };
    writeLock(predecessor, lockPath, outboxDir);
    const exitCode = await runCommand('stamp', deps, root);
    if (exitCode !== 0) throw new Error(`Stamp failed with exit code ${exitCode}`);
    if (!fixture) runDriverScript(root, deps, 'scripts/verify-build-metadata.mjs', 'Build metadata verification after the stamp');
    lock = {
      version: readVersion(root),
      sourceHead: getSourceHead(root, fixture),
      startedAt: predecessor.startedAt,
      completedStages: [],
      ...invocation,
      ...(!fixture ? { inputHashes: getInputHashes(root) } : {}),
    };
    writeLock(lock, lockPath, outboxDir);
    console.log(`🔒 Wrote sanctissimissa-release-state.json v${lock.version}`);
  }

  // Only the state's required list (profile minus exclusions) is run.
  for (const stage of requiredStages(lock)) {
    if (lock.completedStages.includes(stage)) continue;
    const result = await runReleaseStage(stage, deps, root, lockPath);
    if (result === PENDING_RELEASE_EXIT_CODE) {
      console.log(`⏳ Pending ${stage}: requires another host or earlier required stages.`);
    }
    lock = readLock(lockPath);
    // §L.18 incremental placement: in a real run, place every finished artifact under
    // dist/v<version>/ as soon as its stage completes. `collect` is the strict final
    // collection and needs no placement. A failed placement is reported and never fails
    // the release; fixture runs skip it entirely.
    if (result === 0 && stage !== 'collect' && !fixture) {
      try {
        execFileSync(process.execPath, ['scripts/collect-artifacts.mjs', '--partial'], {
          cwd: root,
          stdio: 'inherit',
          env: { ...process.env, ...(deps?.env || process.env), SANCTISSIMISSA_RELEASE_PROFILE: activeProfile },
        });
        console.log(`📦 Placed finished artifacts after ${stage}`);
      } catch (error) {
        console.error(`⚠ incremental placement after ${stage} failed: ${error.message}`);
      }
    }
  }

  const pendingStages = requiredStages(lock).filter(stage => !lock.completedStages.includes(stage));
  if (pendingStages.length) {
    console.log(`⏳ Release v${lock.version} incomplete: ${pendingStages.join(', ')}`);
    console.log(`Continue the same source, version, inputs and state on the required host: npm run build:release -- ${resumeHintFlags(lock)}`);
    return PENDING_RELEASE_EXIT_CODE;
  }

  // Keep the terminal state so another invocation cannot accidentally stamp again.
  const distRubricRuns = getDistRubricRuns(root, lock.version);
  fs.mkdirSync(distRubricRuns, { recursive: true });
  const archivePath = path.join(distRubricRuns, `sanctissimissa-v${lock.version}-release-state.json`);
  const lockBytes = fs.readFileSync(lockPath);
  if (!fs.existsSync(archivePath) || !fs.readFileSync(archivePath).equals(lockBytes)) {
    if (fs.existsSync(archivePath)) preserveState(archivePath, lock.version, 'release-state-before-archive', outboxDir);
    fs.copyFileSync(lockPath, archivePath);
  }
  console.log(`📦 Archived release state to ${archivePath}; terminal state retained.`);
  console.log('✅ All artifact build stages complete; release acceptance remains subject to the recorded platform/Store verification gates.');
  console.log('Use --restart to start a new stamped release.');
  return 0;
}

// Only run main when executed directly (isMain guard)
const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main(process.argv)
    .then(exitCode => {
      process.exit(exitCode);
    })
    .catch(error => {
      console.error('❌ Release failed:', error);
      process.exit(1);
    });
}

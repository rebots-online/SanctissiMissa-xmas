#!/usr/bin/env node
// Build metadata verifier — CHECKLIST L.02, ARCHITECTURE.md §L.4.
//
// version.txt is the source of truth. Every stamped file must carry that same version and the
// fixed package identity, and the Play versionCode must follow the formula
//   versionCode = MAJOR*1000000 + MINOR (BUILD excluded — Play needs monotonic)
// and be a safe integer above 0 and at most 2100000000.
//
// Exports:
//   collectMetadata(root)  reads and parses every file under `root` without throwing. A missing,
//                          unreadable or malformed file is recorded on its entry as `problem`.
//   verifyMetadata(root)   returns { ok, problems, version, versionCode }. `version` is the
//                          version.txt value ('' when the file is missing or unreadable) and
//                          `versionCode` the code the formula derives from it (0 when it cannot).
//
// Problems read  <relative file>: <field> is <value>, expected <expected>.  Checks that need the
// version are skipped while version.txt is missing or malformed: its own problem is the root cause.
// Nothing throws for a missing or malformed file.
//
// Executed directly: prints `BUILD METADATA OK v<version> (versionCode <code>)` and exits 0, or
// prints each problem and exits 1. Root: process.env.RELEASE_ROOT when set, else the repository root.
// Dependencies: node:fs, node:path, node:url only.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PACKAGE_NAME = 'mba.robin.helloword';
const PACKAGE_JSON_NAME = 'sanctissimissa';
const VERSION_CODE_MULTIPLIER = 1000000;
const PLAY_MAX_VERSION_CODE = 2100000000;
const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;

/** Relative paths exactly as they appear in problem lines (forward slashes on every platform). */
const FILES = Object.freeze({
  versionTxt: 'version.txt',
  versionJson: 'version.json',
  packageJson: 'package.json',
  packageLock: 'package-lock.json',
  tauriConf: 'src-tauri/tauri.conf.json',
  cargoToml: 'src-tauri/Cargo.toml',
  gradle: 'src-tauri/gen/android/app/build.gradle.kts',
  appxManifest: 'Package.appxmanifest',
});

const CARGO_VERSION_PATTERN = /\bversion\s*=\s*"([^"]*)"/; // first `version = "…"` in Cargo.toml
const GRADLE_APPLICATION_ID_PATTERN = /\bapplicationId\s*=\s*(["'])([^"']*)\1/;
const GRADLE_NAMESPACE_PATTERN = /\bnamespace\s*=\s*(["'])([^"']*)\1/;
const APPX_IDENTITY_VERSION_PATTERN = /<Identity\b[^>]*\bVersion\s*=\s*(["'])([^"']*)\1/;

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** `process.env.RELEASE_ROOT` when set, otherwise the repository root. */
function resolveRoot() {
  return process.env.RELEASE_ROOT || REPOSITORY_ROOT;
}

/** Renders a value for a problem line: strings quoted, numbers and booleans bare, absent fields as <missing>. */
function show(value) {
  if (value === undefined) return '<missing>';
  if (typeof value === 'string') return JSON.stringify(value);
  if (value === null || typeof value === 'number' || typeof value === 'bigint' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function oneLine(text) {
  return String(text).replace(/\s+/g, ' ').trim();
}

/** An fs error code (EISDIR, EACCES, …) or, failing that, the message. */
function describeError(error) {
  return oneLine(error?.code ?? error?.message ?? String(error));
}

/** Reads one text file under `root`; never throws. */
function readText(root, rel) {
  const file = join(root, rel);
  if (!existsSync(file)) {
    return { path: rel, exists: false, text: null, data: null, problem: { field: 'file', value: 'missing', expected: 'present' } };
  }
  let text;
  try {
    text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  } catch (error) {
    return { path: rel, exists: true, text: null, data: null, problem: { field: 'file', value: `unreadable (${describeError(error)})`, expected: 'readable' } };
  }
  return { path: rel, exists: true, text, data: null, problem: null };
}

/** Reads one JSON file under `root` whose root value must be an object; never throws. */
function readJson(root, rel) {
  const entry = readText(root, rel);
  if (entry.problem) return entry;
  let data;
  try {
    data = JSON.parse(entry.text);
  } catch (error) {
    return { ...entry, problem: { field: 'JSON', value: `malformed (${describeError(error)})`, expected: 'parseable JSON' } };
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    const found = data === null ? 'null at the root' : Array.isArray(data) ? 'an array at the root' : `${typeof data} at the root`;
    return { ...entry, problem: { field: 'JSON', value: found, expected: 'an object at the root' } };
  }
  return { ...entry, data };
}

/**
 * Reads every build-metadata file under `root` without throwing.
 * `version` is { string, major, minor, buildField } once version.txt matches VERSION_PATTERN, else null;
 * each entry under `files` carries the relative `path`, the raw `text`, the parsed `data` for JSON
 * files, and a `problem` triple { field, value, expected } when it is missing, unreadable or malformed.
 */
export function collectMetadata(root = resolveRoot()) {
  const base = resolve(root);
  const versionTxt = readText(base, FILES.versionTxt);
  const versionText = versionTxt.problem ? null : versionTxt.text.trim();
  const match = versionText === null ? null : VERSION_PATTERN.exec(versionText);
  return {
    root: base,
    versionText,
    version: match && { string: versionText, major: Number(match[1]), minor: Number(match[2]), buildField: match[3] },
    files: {
      versionTxt,
      versionJson: readJson(base, FILES.versionJson),
      packageJson: readJson(base, FILES.packageJson),
      packageLock: readJson(base, FILES.packageLock),
      tauriConf: readJson(base, FILES.tauriConf),
      cargoToml: readText(base, FILES.cargoToml),
      gradle: readText(base, FILES.gradle),
      appxManifest: readText(base, FILES.appxManifest),
    },
  };
}

/**
 * Verifies the build metadata under `root` against version.txt; never throws.
 * Returns { ok, problems, version, versionCode }.
 */
export function verifyMetadata(root = resolveRoot()) {
  const { version, versionText, files } = collectMetadata(root);
  const problems = [];

  const fail = (file, field, value, expected) => {
    problems.push(`${file}: ${field} is ${show(value)}, expected ${expected}`);
  };
  const equal = (file, field, value, expected) => {
    if (value !== expected) fail(file, field, value, show(expected));
  };
  // Load problems already carry a prose value ("missing", "malformed (…)") that must not be quoted.
  const failLoad = (entry) => problems.push(`${entry.path}: ${entry.problem.field} is ${entry.problem.value}, expected ${entry.problem.expected}`);

  const expectedBase = version ? `${version.major}.${version.minor}` : null;
  const expectedCode = version ? version.major * VERSION_CODE_MULTIPLIER + version.minor : null;

  // version.txt — the source of truth.
  if (files.versionTxt.problem) failLoad(files.versionTxt);
  else if (!version) fail(FILES.versionTxt, 'version', versionText, `a value matching ${VERSION_PATTERN}`);

  // version.json
  let versionCode; // version.json's code, once it is a safe integer above 0 and at most PLAY_MAX_VERSION_CODE
  const versionJson = files.versionJson;
  if (versionJson.problem) failLoad(versionJson);
  else {
    const data = versionJson.data;
    if (version) {
      equal(FILES.versionJson, 'version', data.version, version.string);
      equal(FILES.versionJson, 'versionBase', data.versionBase, expectedBase);
      equal(FILES.versionJson, 'buildNumber', data.buildNumber, version.buildField);
    }
    if (Number.isSafeInteger(data.versionCode) && data.versionCode > 0 && data.versionCode <= PLAY_MAX_VERSION_CODE) {
      versionCode = data.versionCode;
      if (version) equal(FILES.versionJson, 'versionCode', data.versionCode, expectedCode);
    } else {
      fail(FILES.versionJson, 'versionCode', data.versionCode, `a safe integer above 0 and at most ${PLAY_MAX_VERSION_CODE}`);
    }
    equal(FILES.versionJson, 'packageName', data.packageName, PACKAGE_NAME);
  }

  // package.json
  const packageJson = files.packageJson;
  if (packageJson.problem) failLoad(packageJson);
  else {
    if (version) equal(FILES.packageJson, 'version', packageJson.data.version, version.string);
    equal(FILES.packageJson, 'name', packageJson.data.name, PACKAGE_JSON_NAME);
  }

  // package-lock.json — both root versions
  const packageLock = files.packageLock;
  if (packageLock.problem) failLoad(packageLock);
  else if (version) {
    equal(FILES.packageLock, 'version', packageLock.data.version, version.string);
    equal(FILES.packageLock, 'packages[""].version', packageLock.data.packages?.['']?.version, version.string);
  }

  // src-tauri/tauri.conf.json
  const tauriConf = files.tauriConf;
  if (tauriConf.problem) failLoad(tauriConf);
  else {
    const android = tauriConf.data.bundle?.android;
    if (version) equal(FILES.tauriConf, 'version', tauriConf.data.version, version.string);
    equal(FILES.tauriConf, 'identifier', tauriConf.data.identifier, PACKAGE_NAME);
    if (versionCode !== undefined) equal(FILES.tauriConf, 'bundle.android.versionCode', android?.versionCode, versionCode);
    equal(FILES.tauriConf, 'bundle.android.autoIncrementVersionCode', android?.autoIncrementVersionCode, false);
  }

  // src-tauri/Cargo.toml — first `version = "…"`
  const cargoToml = files.cargoToml;
  if (cargoToml.problem) failLoad(cargoToml);
  else if (version) equal(FILES.cargoToml, 'version', CARGO_VERSION_PATTERN.exec(cargoToml.text)?.[1], version.string);

  // src-tauri/gen/android/app/build.gradle.kts
  const gradle = files.gradle;
  if (gradle.problem) failLoad(gradle);
  else {
    equal(FILES.gradle, 'applicationId', GRADLE_APPLICATION_ID_PATTERN.exec(gradle.text)?.[2], PACKAGE_NAME);
    equal(FILES.gradle, 'namespace', GRADLE_NAMESPACE_PATTERN.exec(gradle.text)?.[2], PACKAGE_NAME);
  }

  // Package.appxmanifest — optional: absent is fine
  const appxManifest = files.appxManifest;
  if (appxManifest.exists) {
    if (appxManifest.problem) failLoad(appxManifest);
    else if (version) equal(FILES.appxManifest, 'Identity/@Version', APPX_IDENTITY_VERSION_PATTERN.exec(appxManifest.text)?.[2], `${expectedBase}.0.0`);
  }

  return {
    ok: problems.length === 0,
    problems,
    version: version ? version.string : versionText ?? '',
    versionCode: expectedCode ?? 0,
  };
}

// Only run main when executed directly (isMain guard)
const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const result = verifyMetadata();
  if (result.ok) {
    console.log(`BUILD METADATA OK v${result.version} (versionCode ${result.versionCode})`);
  } else {
    for (const problem of result.problems) console.log(problem);
    process.exitCode = 1;
  }
}

/** LR.3: immutable artifact routing; no LFS and no Actions artifact storage. */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstatSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const GIT_BLOB_LIMIT = 100_000_000;
export function routeArtifact(size) {
  if (!Number.isSafeInteger(size) || size < 0) throw new Error('Invalid artifact size');
  return size < GIT_BLOB_LIMIT ? 'git' : 'release';
}
function assertFilename(name) {
  if (typeof name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || basename(name) !== name) throw new Error('Unsafe artifact filename');
}

export function writeOversizeIgnores(archiveDir, artifacts) {
  const names = artifacts.filter(a => routeArtifact(a.size_bytes) === 'release').map(a => {
    assertFilename(a.filename);
    return a.filename;
  });
  const path = join(archiveDir, '.gitignore');
  const begin = '# BEGIN LR oversized artifacts';
  const end = '# END LR oversized artifacts';
  const previous = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const retained = previous.replace(/# BEGIN LR oversized artifacts\n[\s\S]*?# END LR oversized artifacts\n?/g, '').trimEnd();
  const next = (retained ? retained + '\n' : '') + begin + '\n' + [...new Set(names)].sort().map(n => '/' + n + '\n').join('') + end + '\n';
  if (previous !== next && (names.length || previous)) writeFileSync(path, next);
}

async function hashFile(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

export async function verifyManifest(manifest, directory) {
  if (manifest.schema !== 'mba.robin.release-manifest.v1' ||
      manifest.release_status !== 'release-candidate' || manifest.missing?.length !== 0 ||
      !/^\d+\.\d+\.\d+$/.test(manifest.version) ||
      !/^[a-f0-9]{40}$/.test(manifest.source?.commit ?? '') ||
      !Array.isArray(manifest.artifacts) || !manifest.artifacts.length) throw new Error('Complete, source-identified release manifest required');
  const files = [];
  const seen = new Set();
  for (const artifact of manifest.artifacts) {
    assertFilename(artifact.filename);
    if (seen.has(artifact.filename)) throw new Error('Duplicate artifact');
    seen.add(artifact.filename);
    const file = join(directory, artifact.filename);
    const st = lstatSync(file);
    if (!st.isFile() || st.size !== artifact.size_bytes || await hashFile(file) !== artifact.sha256) throw new Error('Artifact integrity mismatch: ' + artifact.filename);
    files.push({ file, filename: artifact.filename, route: routeArtifact(st.size) });
  }
  return files;
}

// Explicit publication only; GitHub token/gh login provided by operator host.
// No --clobber: an existing asset is never overwritten.
export async function publishOversize(manifestPath, repo, execute = execFileSync) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('Explicit owner/repo required');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const files = (await verifyManifest(manifest, dirname(manifestPath))).filter(f => f.route === 'release');
  if (!files.length) return;
  const tag = 'v' + manifest.version;
  const gh = (args, opts = {}) => execute('gh', args, { encoding: 'utf8', ...opts });
  let release;
  try {
    release = JSON.parse(gh(['release', 'view', tag, '--repo', repo, '--json', 'tagName,assets']));
  } catch {
    gh(['release', 'create', tag, '--repo', repo, '--target', manifest.source.commit, '--title', 'SanctissiMissa ' + tag, '--notes', 'Build artifacts; platform/store acceptance is recorded separately.', '--draft'], { stdio: 'inherit' });
    release = { assets: [] };
  }
  for (const artifact of files) {
    if ((release.assets ?? []).some(a => a.name === artifact.filename)) {
      throw new Error('Release asset already exists; verify its digest before retrying: ' + artifact.filename);
    }
    gh(['release', 'upload', tag, artifact.file, '--repo', repo], { stdio: 'inherit' });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const manifest = args[0];
  if (!manifest || args[1] !== '--publish' || args[2] !== '--repo' || !args[3]) throw new Error('Usage: node scripts/release-artifact-routing.mjs <manifest.json> --publish --repo <owner/name>');
  await publishOversize(resolve(manifest), args[3]);
}

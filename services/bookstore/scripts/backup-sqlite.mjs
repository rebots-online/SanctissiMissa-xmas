#!/usr/bin/env node
/**
 * Safe online SQLite WAL hot-backup for SanctissiMissa Bookstore.
 * Uses SQLite's native `VACUUM INTO` via parameterized query (no shell calls)
 * and enforces bounded local retention.
 *
 * Usage:
 *   node services/bookstore/scripts/backup-sqlite.mjs \
 *     --db /var/lib/sanctissimissa-bookstore/bookstore.db \
 *     --out-dir /var/backups/sanctissimissa-bookstore \
 *     --keep 14
 */
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function arg(name, fallback) {
  const idx = process.argv.indexOf(name);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

const dbPath = resolve(arg('--db', process.env.SQLITE_PATH || './data/bookstore.db'));
const outDir = resolve(arg('--out-dir', './data/backups'));
const keep = Math.max(1, Number(arg('--keep', '14')));

mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const targetPath = resolve(outDir, `bookstore-${stamp}.db`);
if (!targetPath.startsWith(`${outDir}/`) && !targetPath.startsWith(`${outDir}\\`)) {
  throw new Error('Resolved backup path escaped output directory');
}

const db = new DatabaseSync(dbPath, { open: true, readOnly: true });
try {
  const stmt = db.prepare('VACUUM INTO ?');
  stmt.run(targetPath);
} finally {
  db.close();
}

const backups = readdirSync(outDir)
  .filter((f) => f.startsWith('bookstore-') && f.endsWith('.db'))
  .map((name) => {
    const full = join(outDir, name);
    return { name, full, mtimeMs: statSync(full).mtimeMs };
  })
  .sort((a, b) => b.mtimeMs - a.mtimeMs);

for (const old of backups.slice(keep)) {
  rmSync(old.full, { force: true });
}

console.log(`SQLite WAL backup written -> ${targetPath} (retained ${Math.min(backups.length, keep)} snapshot(s))`);

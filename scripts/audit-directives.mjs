/**
 * audit-directives — corpus audit and resolver provenance (ARCHITECTURE.md §L.9).
 *
 *   node scripts/audit-directives.mjs [db] [--compare <old db>]
 *
 * Reads a built missal database (default assets/missal.db) and never writes
 * to it: the database is opened read-only and, under --compare, the old
 * database is attached read-only through a `mode=ro` URI. Printed, in order:
 *   1. PRAGMA integrity_check
 *   2. every corpus_meta key and value (corpus_version, vendored_commit,
 *      ingest_script_sha, resolver_sha …)
 *   3. counts of file and section nodes
 *   4. an inventory of every directive-like line in kind='section' text,
 *      classified by grammar, counted by language and by whether the Office
 *      engine can display the section
 *   5. the violations
 *   6. with --compare, every text_blocks row whose latin or english differs
 *      from the old database
 *   7. AUDIT OK, or AUDIT FAIL (<n> violations)
 *
 * A violation is one line:
 *   - a standalone-macro, function-macro or backslash-escape line in a section
 *     the Office engine can display (reason "directive");
 *   - any line holding a backslash in a row other than the three
 *     Commune/C12, C12A, C12N "#Special Completorium" rows (reason
 *     "backslash") — this is the "backslash row outside those three" rule and
 *     also covers every backslash-escape line the engine could display;
 *   - a failed integrity check (reason "integrity").
 * Exit 1 when there is a violation, otherwise 0; 2 for a usage or I/O error.
 *
 * Grammar, first match wins, on the trimmed line: skip-hook `^!\*&`,
 * unknown-marker `^!\[.*\]$`, bang-control `^!`, standalone-macro
 * `^[&$][\p{L}\p{N}_]+$`, function-macro `^[&$][\p{L}\p{N}_]+\(`,
 * backslash-escape (a line holding a backslash), inline (a `&` or `$`
 * elsewhere). A backslash is read before an inline ampersand: `\$Deo gratias`
 * is a stored Perl replacement escape, not prose.
 */

import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const USAGE = 'node scripts/audit-directives.mjs [db] [--compare <old db>]';
const DEFAULT_DB = 'assets/missal.db';
const LANGS = ['latin', 'english'];
const PREVIEW = 120;

const SKIP_HOOK_RE = /^!\*&/u;
const UNKNOWN_MARKER_RE = /^!\[.*\]$/u;
const BANG_RE = /^!/u;
const STANDALONE_MACRO_RE = /^[&$][\p{L}\p{N}_]+$/u;
const FUNCTION_MACRO_RE = /^[&$][\p{L}\p{N}_]+\(/u;
const BACKSLASH_RE = /\\/u;
const INLINE_RE = /[&$]/u;

/** Inventory rows, in print order. */
const GRAMMARS = ['skip-hook', 'bang-control', 'unknown-marker', 'standalone-macro', 'function-macro', 'inline', 'backslash-escape'];
/** Grammars that are a violation in a section the Office engine can display. */
const VIOLATING_GRAMMARS = new Set(['standalone-macro', 'function-macro', 'backslash-escape']);

/** Section names the Office engine can display, exactly. */
const ENGINE_EXACT = new Set([
  'Ant Matutinum', 'Ant Laudes', 'Ant Vespera', 'Ant Prima', 'Ant Tertia', 'Ant Sexta', 'Ant Nona',
  'Ant Completorium', 'Ant 2', 'Ant 3', 'Invit', 'Oratio', 'Lectio Prima',
]);
/** … or by prefix. */
const ENGINE_PREFIX = ['Capitulum', 'Hymnus', 'Versum', 'Responsory Breve', 'Lectio brevis'];
/** … or `Lectio` / `Responsory` followed by a digit (`Lectio1`, `Responsory 8`). */
const ENGINE_NUMBERED_RE = /^(?:Lectio|Responsory)\s*\d/u;

/** The only rows that may still hold a backslash (the Office-of-the-Dead Alleluia escape). */
const ALLOWED_BACKSLASH_ROWS = new Set([
  'section:Commune/C12#Special Completorium',
  'section:Commune/C12A#Special Completorium',
  'section:Commune/C12N#Special Completorium',
]);

class UsageError extends Error {}

/**
 * Classify one trimmed line of section text by grammar, or null for prose.
 * @param {string} line
 * @returns {string|null}
 */
export function classifyLine(line) {
  if (SKIP_HOOK_RE.test(line)) return 'skip-hook';
  if (UNKNOWN_MARKER_RE.test(line)) return 'unknown-marker';
  if (BANG_RE.test(line)) return 'bang-control';
  if (STANDALONE_MACRO_RE.test(line)) return 'standalone-macro';
  if (FUNCTION_MACRO_RE.test(line)) return 'function-macro';
  if (BACKSLASH_RE.test(line)) return 'backslash-escape';
  if (INLINE_RE.test(line)) return 'inline';
  return null;
}

/**
 * Can the Office engine display a section with this name?
 * @param {string} title
 * @returns {boolean}
 */
export function engineDisplays(title) {
  const name = String(title ?? '').trim();
  return ENGINE_EXACT.has(name)
    || ENGINE_PREFIX.some((p) => name.startsWith(p))
    || ENGINE_NUMBERED_RE.test(name);
}

/** Inventory and violations over every kind='section' text. */
function auditSections(db) {
  const inventory = Object.fromEntries(GRAMMARS.map((g) => [g, { latin: 0, english: 0, displayed: 0 }]));
  const violations = [];
  const rows = db.prepare(
    `SELECT n.key, n.title, tb.latin, tb.english
     FROM nodes n JOIN text_blocks tb ON tb.node_id = n.id
     WHERE n.kind = 'section'
     ORDER BY n.key`,
  ).all();
  for (const row of rows) {
    const displayed = engineDisplays(row.title);
    const allowBackslash = ALLOWED_BACKSLASH_ROWS.has(row.key);
    for (const lang of LANGS) {
      const text = row[lang];
      if (text == null) continue;
      const lines = text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        const grammar = classifyLine(line);
        if (!grammar) continue;
        const slot = inventory[grammar];
        slot[lang] += 1;
        if (displayed) slot.displayed += 1;
        if (displayed && VIOLATING_GRAMMARS.has(grammar)) {
          violations.push({ reason: 'directive', grammar, key: row.key, lang, line: i + 1, text: line });
        } else if (!allowBackslash && line.includes('\\')) {
          violations.push({ reason: 'backslash', grammar, key: row.key, lang, line: i + 1, text: line });
        }
      }
    }
  }
  return { inventory, violations };
}

/** Attach the old database read-only and list the text_blocks rows that differ. */
function compareDatabases(db, oldPath) {
  db.prepare('ATTACH DATABASE ? AS old').run(`${pathToFileURL(resolve(oldPath)).href}?mode=ro`);
  try {
    let oldVersion = null;
    try {
      const m = db.prepare("SELECT value FROM old.corpus_meta WHERE key = 'corpus_version'").get();
      oldVersion = m?.value ?? null;
    } catch { /* an old database may predate corpus_meta */ }
    const changed = db.prepare(
      `SELECT n.key, n.kind, t.latin, t.english, o.latin AS prev_latin, o.english AS prev_english,
              o.node_id AS prev_node_id
       FROM text_blocks t
       JOIN nodes n ON n.id = t.node_id
       LEFT JOIN old.nodes on_ ON on_.key = n.key
       LEFT JOIN old.text_blocks o ON o.node_id = on_.id
       WHERE t.latin IS NOT o.latin OR t.english IS NOT o.english OR o.node_id IS NULL
       ORDER BY n.key`,
    ).all();
    const removed = db.prepare(
      `SELECT on_.key, on_.kind, o.latin, o.english
       FROM old.nodes on_
       JOIN old.text_blocks o ON o.node_id = on_.id
       WHERE NOT EXISTS (SELECT 1 FROM text_blocks t JOIN nodes n ON n.id = t.node_id WHERE n.key = on_.key)
       ORDER BY on_.key`,
    ).all();
    const languages = (latin, english) => [latin !== null && 'latin', english !== null && 'english'].filter(Boolean);
    const rows = [
      ...changed.map((r) => ({
        key: r.key, kind: r.kind,
        status: r.prev_node_id == null ? 'added' : 'changed',
        languages: [r.latin !== r.prev_latin && 'latin', r.english !== r.prev_english && 'english'].filter(Boolean),
      })),
      ...removed.map((r) => ({ key: r.key, kind: r.kind, status: 'removed', languages: languages(r.latin, r.english) })),
    ];
    return { path: resolve(oldPath), version: oldVersion, rows };
  } finally {
    db.exec('DETACH DATABASE old');
  }
}

/**
 * Audit an open (read-only) missal database.
 * @param {DatabaseSync} db
 * @param {{ oldPath?: string|null }} [options]
 * @returns {{ integrity: string[], meta: Record<string,string>, counts: Record<string,number>,
 *   inventory: Record<string,{latin:number,english:number,displayed:number}>,
 *   violations: object[], differing: {path:string,version:string|null,rows:object[]}|null }}
 */
export function audit(db, { oldPath = null } = {}) {
  const integrity = db.prepare('PRAGMA integrity_check').all().map((r) => r.integrity_check);
  const meta = Object.fromEntries(
    db.prepare('SELECT key, value FROM corpus_meta ORDER BY key').all().map((r) => [r.key, r.value]),
  );
  const counts = Object.fromEntries(
    db.prepare("SELECT kind, COUNT(*) AS n FROM nodes WHERE kind IN ('file','section') GROUP BY kind ORDER BY kind")
      .all().map((r) => [r.kind, Number(r.n)]),
  );
  const { inventory, violations } = auditSections(db);
  const differing = oldPath ? compareDatabases(db, oldPath) : null;
  if (integrity.length !== 1 || integrity[0] !== 'ok') {
    for (const message of integrity) violations.push({ reason: 'integrity', message });
  }
  return { integrity, meta, counts, inventory, violations, differing };
}

/** A line preview that keeps the first backslash in view. */
function preview(text) {
  if (text.length <= PREVIEW) return text;
  const cut = Math.max(0, Math.min(text.indexOf('\\'), PREVIEW - 1) - 40);
  return `${cut > 0 ? '…' : ''}${text.slice(cut, cut + PREVIEW)}…`;
}

/** Print the report to stdout; returns the exit code. */
function printReport(result) {
  const out = console.log;
  out(`integrity_check: ${result.integrity.join(' | ')}`);
  out('corpus_meta:');
  for (const [k, v] of Object.entries(result.meta)) out(`  ${k}: ${v}`);
  out(`file nodes: ${result.counts.file ?? 0}`);
  out(`section nodes: ${result.counts.section ?? 0}`);
  out('directive-like lines in section text:');
  out('| Grammar | Latin | English | Total | Engine-displayed |');
  out('| --- | --- | --- | --- | --- |');
  for (const g of GRAMMARS) {
    const s = result.inventory[g];
    out(`| ${g} | ${s.latin} | ${s.english} | ${s.latin + s.english} | ${s.displayed} |`);
  }
  const pad = (s, n) => String(s).padEnd(n);
  if (result.violations.length === 0) {
    out('violations: none');
  } else {
    out(`violations (${result.violations.length}):`);
    for (const v of result.violations) {
      if (v.reason === 'integrity') out(`  integrity  ${v.message}`);
      else out(`  ${pad(v.reason, 9)}  ${pad(v.grammar, 16)}  ${pad(v.lang, 7)}  ${v.key}  line ${v.line}: ${preview(v.text)}`);
    }
  }
  if (result.differing) {
    const { path, version, rows } = result.differing;
    out(`text_blocks rows differing from ${path}${version ? ` (${version})` : ''}: ${rows.length}`);
    for (const r of rows) out(`  ${pad(r.status, 8)}  ${pad(r.kind, 9)}  ${r.key}  ${r.languages.join(', ') || '(no text)'}`);
  }
  if (result.violations.length) {
    out(`AUDIT FAIL (${result.violations.length} violations)`);
    return 1;
  }
  out('AUDIT OK');
  return 0;
}

function parseArgs(argv) {
  let dbPath = null;
  let oldPath = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--compare') {
      if (oldPath !== null) throw new UsageError('--compare may be given once');
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) throw new UsageError('--compare needs the old database path');
      oldPath = next;
      i += 1;
    } else if (arg.startsWith('--')) {
      throw new UsageError(`unknown option: ${arg}`);
    } else if (dbPath === null) {
      dbPath = arg;
    } else {
      throw new UsageError(`unexpected argument: ${arg}`);
    }
  }
  return { dbPath: dbPath ?? DEFAULT_DB, oldPath };
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    console.error(`usage: ${USAGE}`);
    console.error(err.message);
    process.exitCode = 2;
    return;
  }
  let db = null;
  try {
    db = new DatabaseSync(opts.dbPath, { readOnly: true });
    process.exitCode = printReport(audit(db, { oldPath: opts.oldPath }));
  } catch (err) {
    console.error(`audit failed: ${err.message}`);
    process.exitCode = 2;
  } finally {
    db?.close();
  }
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) main();

/**
 * rebuild-bible-plane — rebuild ONLY the Scripture part of the approved corpus
 * and prove nothing else was touched (ARCHITECTURE §L.51.8).
 *
 *   node --experimental-strip-types scripts/rebuild-bible-plane.mjs   (npm run bible:rebuild)
 *
 * Divinum Officium is not vendored in this repository, so the corpus cannot be
 * made again from nothing here. This script takes the approved assets/missal.db,
 * replaces its book/chapter/verse/commentary rows by running the same functions
 * a full ingest runs, and fails unless (a) every Mass, Office and concept row is
 * byte-identical before and after (fingerprint F) and (b) scripts/verify-bible.mjs
 * passes on the result.
 */

import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { constants, zstdCompressSync } from 'node:zlib';
import { ingestBiblePlane, tagVerseImagery } from './ingest-bible.mjs';
import { ingestCommentary } from './ingest-commentary.mjs';
import { BIBLE_SOURCES, EXPECTED } from './bible-sources.mjs';
import { verifyBible } from './verify-bible.mjs';

/** The corpus this rebuild starts from: corpus-2026.12.17-0845. */
const PREDECESSOR_SHA256 = '9c35b030e7c228660d77acc1e82d7dbac2e4ba0e03e54ac9b0265d11ee05f57b';
const SRC = 'assets/missal.db';
const PART_BYTES = 4194288;
const KEPT_KINDS = "('file','section','concept')";
const BIBLE_KINDS = "('book','chapter','verse','commentary')";

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/**
 * Fingerprint F (§L.51.8 step 2): every row that is not part of the Scripture
 * or commentary planes, in id order.
 */
function fingerprint(db) {
  const h = createHash('sha256');
  const feed = (label, sql) => {
    h.update(`\n#${label}\n`);
    for (const row of db.prepare(sql).iterate()) {
      for (const value of Object.values(row)) {
        if (value === null) h.update('\u0000N');
        else if (value instanceof Uint8Array) h.update('\u0000B').update(value);
        else h.update(`\u0000${typeof value}:${String(value)}`);
      }
      h.update('\u0001');
    }
  };
  feed('nodes', `SELECT * FROM nodes WHERE kind IN ${KEPT_KINDS} ORDER BY id`);
  feed(
    'text_blocks',
    `SELECT tb.* FROM text_blocks tb JOIN nodes n ON n.id = tb.node_id WHERE n.kind IN ${KEPT_KINDS} ORDER BY tb.node_id`,
  );
  feed(
    'embeddings',
    `SELECT e.* FROM embeddings e JOIN nodes n ON n.id = e.node_id WHERE n.kind IN ${KEPT_KINDS} ORDER BY e.node_id`,
  );
  feed(
    'edges',
    `SELECT e.* FROM edges e JOIN nodes a ON a.id = e.src JOIN nodes b ON b.id = e.dst
     WHERE e.rel NOT IN ('HAS_CHAPTER','HAS_VERSE','CITES','COMMENTS_ON')
       AND a.kind IN ${KEPT_KINDS} AND b.kind IN ${KEPT_KINDS} ORDER BY e.id`,
  );
  feed('search', "SELECT key, section, content FROM search WHERE key LIKE 'section:%' ORDER BY rowid");
  for (const table of ['office_psalm_schema', 'office_nocturn_versicle', 'office_skeleton', 'kalendar', 'kalendar_transfer']) {
    feed(table, `SELECT * FROM ${table} ORDER BY rowid`);
  }
  return h.digest('hex');
}

// 1. start only from the approved corpus
const original = readFileSync(resolve(SRC));
const originalSha = sha256(original);
if (originalSha !== PREDECESSOR_SHA256) {
  console.error(`${SRC} is ${originalSha}, not the approved corpus ${PREDECESSOR_SHA256}. Nothing was changed.`);
  process.exit(1);
}
const workDir = mkdtempSync(join(tmpdir(), 'bible-plane-'));
const work = join(workDir, 'missal.db');
writeFileSync(work, original);

let ok = false;
try {
  const db = new DatabaseSync(work);

  // 2. fingerprint before
  const before = fingerprint(db);

  // 3. remove the Scripture and commentary planes
  db.exec('BEGIN');
  db.exec(`CREATE TEMP TABLE gone AS SELECT id, key FROM nodes WHERE kind IN ${BIBLE_KINDS}`);
  db.exec('CREATE INDEX temp.gone_id ON gone(id)');
  const removed = Number(db.prepare('SELECT COUNT(*) c FROM gone').get().c);
  db.exec('DELETE FROM edges WHERE src IN (SELECT id FROM gone) OR dst IN (SELECT id FROM gone)');
  db.exec('DELETE FROM text_blocks WHERE node_id IN (SELECT id FROM gone)');
  db.exec('DELETE FROM embeddings WHERE node_id IN (SELECT id FROM gone)');
  db.exec("DELETE FROM search WHERE key LIKE 'book:%' OR key LIKE 'chapter:%' OR key LIKE 'verse:%' OR key LIKE 'commentary:%'");
  db.exec('DELETE FROM nodes WHERE id IN (SELECT id FROM gone)');
  db.exec('DROP TABLE temp.gone');
  db.exec('COMMIT');

  // 4. the same functions a full ingest runs, in the same order
  const bible = ingestBiblePlane(db);
  const verseInstanceEdges = tagVerseImagery(db);
  const commentary = ingestCommentary(db, console);

  // 5. identity
  const now = new Date();
  const stamp = `${now.toISOString().slice(0, 10).replace(/-/g, '.')}-${String(now.getUTCHours()).padStart(2, '0')}${String(now.getUTCMinutes()).padStart(2, '0')}`;
  const corpusVersion = `corpus-${stamp}`;
  const insMeta = db.prepare('INSERT OR REPLACE INTO corpus_meta (key, value) VALUES (?,?)');
  insMeta.run('corpus_version', corpusVersion);
  insMeta.run('built_at', now.toISOString());
  insMeta.run('bible_numbering', 'clementine-1');
  insMeta.run('bible_sources', BIBLE_SOURCES.map((s) => s.sha256).join(','));
  insMeta.run(
    'description',
    'Whole Bible: 35,812 rows from the Clementine Vulgate and the Challoner Douay-Rheims (Gutenberg 1581), paired by the L.51 table',
  );
  db.exec('VACUUM');

  // 6. fingerprint after
  const after = fingerprint(db);
  if (after !== before) throw new Error(`fingerprint F changed (${before} → ${after}): a Mass, Office or concept row was touched`);

  // 7. the check
  const verdict = verifyBible(db);
  if (!verdict.ok) throw new Error(`Bible check ${verdict.check} failed: ${verdict.message}`);
  if (bible.bibleVerses !== EXPECTED.rows) throw new Error(`${bible.bibleVerses} verse rows written, expected ${EXPECTED.rows}`);
  db.close();

  // 8. deliver: assets/, public/ and the compressed parts
  const bytes = readFileSync(work);
  const newSha = sha256(bytes);
  const compressed = zstdCompressSync(bytes, { params: { [constants.ZSTD_c_compressionLevel]: 19 } });
  const parts = Math.ceil(compressed.length / PART_BYTES);
  for (const name of readdirSync('build-input')) {
    if (/^missal\.db\.zst\.\d\d$/.test(name)) rmSync(join('build-input', name));
  }
  for (let i = 0; i < parts; i++) {
    writeFileSync(
      join('build-input', `missal.db.zst.${String(i).padStart(2, '0')}`),
      compressed.subarray(i * PART_BYTES, (i + 1) * PART_BYTES),
    );
  }
  writeFileSync(resolve(SRC), bytes);
  copyFileSync(resolve(SRC), resolve('public/missal.db'));
  ok = true;

  console.log(JSON.stringify({
    corpus_version: corpusVersion,
    removedNodes: removed,
    ...bible,
    verseInstanceEdges,
    ...commentary,
    fingerprintF: before,
    fingerprintUnchanged: true,
    bytes: bytes.length,
    compressedBytes: compressed.length,
    parts,
    predecessorSha256: PREDECESSOR_SHA256,
    sha256: newSha,
  }, null, 2));
  console.log('Bible verified: 73 books, 1,334 chapters, 35,812 rows');
  console.log('New corpus SHA-256:', newSha);
} catch (err) {
  console.error(`Rebuild failed, nothing was delivered: ${err.message}`);
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
if (!ok) process.exit(1);

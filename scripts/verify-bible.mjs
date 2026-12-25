/**
 * verify-bible — the check that fails if any verse is missing or misfiled
 * (ARCHITECTURE §L.51.9). Seven checks, in order; the first fault is named by
 * book, chapter and verse.
 *
 *   node --experimental-strip-types scripts/verify-bible.mjs [path]   (npm run bible:verify)
 *
 * Runs at the end of the Bible-plane rebuild and of the full ingest, in
 * scripts/sync-db.mjs before every dev run, stamp and build, and as
 * tests/bibleWhole.test.ts. Plain JavaScript: sync-db.mjs runs under bare node.
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  BIBLE_SOURCES, BOOK_MAP, EXPECTED, PAIRING,
  assertSourceBytes, loadLatin, loadEnglish, pairedBible,
} from './bible-sources.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * §L.51.9 check 7 — the last verse of each damaged book, as the corpus must
 * hold it. A fixed list, independent of the loader.
 */
export const LAST_VERSE_ANCHORS = [
  ['Gen/50/25', 'mortuus est, expletis centum', 'And he died, being'],
  ['Num/36/13', 'Haec sunt mandata atque', 'These are the commandments'],
  ['Deut/34/12', 'et cunctam manum robustam,', 'And all the mighty'],
  ['Jos/24/33', 'Eleazar quoque filius Aaron', 'Eleazar also the son'],
  ['Judic/21/24', 'Filii quoque Israël reversi', 'The children of Israel'],
  ['Ruth/4/22', 'Obed genuit Isai, Isai', 'Obed begot Isai, Isai'],
  ['1Par/29/30', 'universique regni ejus, et', 'And of all his'],
  ['2Esdr/13/31', 'et in oblatione lignorum', 'And for the offering'],
  ['Judith/16/31', 'Dies autem victoriæ hujus', 'But the day of'],
  ['Esth/16/24', 'Omnis autem provincia et', 'And let every province'],
  ['Ps/150/6', 'Omnis spiritus laudet Dominum', 'let every spirit praise'],
  ['Prov/31/31', 'Date ei de fructu', 'Give her of the'],
  ['Eccli/51/38', 'Operamini opus vestrum ante', 'Work your work before'],
  ['Is/66/24', 'Et egredientur, et videbunt', 'And they shall go'],
  ['Jer/52/34', 'Et cibaria ejus, cibaria', 'And for his diet'],
  ['Ezech/48/35', 'Per circuitum, decem et', 'Its circumference was eighteen'],
  ['Os/14/10', 'Quis sapiens, et intelliget', 'Who is wise, and'],
  ['Amos/9/15', 'Et plantabo eos super', 'And I will plant'],
  ['Mich/7/20', 'Dabis veritatem Jacob, misericordiam', 'Thou wilt perform the'],
  ['Zach/14/21', 'Et erit omnis lebes', 'And every caldron in'],
  ['1Mach/16/24', 'ecce haec scripta sunt', 'Behold, these are written'],
  ['2Mach/15/40', 'Sicut enim vinum semper', 'For as it is'],
  ['1Cor/16/24', 'Caritas mea cum omnibus', 'My charity be with'],
  ['Jac/5/20', 'scire debet quoniam qui', 'He must know that'],
];

/** Psalms whose Douay verse numbers do not start at 1 (§L.51.3). */
const ENGLISH_FIRST_VERSE = { 'Ps/115': 10, 'Ps/147': 12 };

const fail = (check, message) => ({ ok: false, check, message });

/** Latin verses minus English verse lines that the pairing table implies for a chapter. */
function impliedDifference(rule) {
  const latin = Object.keys(rule.verses).length;
  const english = new Set(Object.values(rule.verses).flat().map((p) => p.v)).size;
  return latin - english;
}

/** Checks 1–5: the sources and their pairing. Returns a failure or null. */
function verifySources() {
  // 1. pinned files
  for (const source of BIBLE_SOURCES) {
    try {
      assertSourceBytes(source, readFileSync(resolve(ROOT, source.path)));
    } catch (err) {
      return fail(1, err.message);
    }
  }
  let la;
  let en;
  try {
    la = loadLatin();
    en = loadEnglish();
  } catch (err) {
    return fail(1, err.message);
  }

  // 2. Latin: books, chapters, verses, numbering 1, 2, 3 …
  if (BOOK_MAP.length !== EXPECTED.books) return fail(2, `${BOOK_MAP.length} books, expected ${EXPECTED.books}`);
  let chapters = 0;
  let latinVerses = 0;
  for (const b of EXPECTED.perBook) {
    const book = la.books.get(b.key);
    if (book.size !== b.chapters) return fail(2, `Latin ${b.key} has ${book.size} chapters, expected ${b.chapters}`);
    let verses = 0;
    for (let c = 1; c <= b.chapters; c++) {
      const ch = book.get(c);
      if (!ch) return fail(2, `Latin ${b.key} chapter ${c} is missing`);
      for (let v = 1; v <= ch.size; v++) {
        if (!ch.has(v)) return fail(2, `Latin ${b.key} ${c}:${v} is missing`);
      }
      verses += ch.size;
    }
    if (verses !== b.latin) return fail(2, `Latin ${b.key} has ${verses} verses, expected ${b.latin}`);
    chapters += book.size;
    latinVerses += verses;
  }
  if (chapters !== EXPECTED.chapters) return fail(2, `${chapters} Latin chapters, expected ${EXPECTED.chapters}`);
  if (latinVerses !== EXPECTED.latinVerses) return fail(2, `${latinVerses} Latin verses, expected ${EXPECTED.latinVerses}`);

  // 3. English: verse lines per book, numbering without a gap
  let englishLines = 0;
  for (const b of EXPECTED.perBook) {
    const book = en.books.get(b.key);
    let lines = 0;
    for (const [c, ch] of book) {
      const whole = [...ch.keys()].filter(Number.isInteger).sort((x, y) => x - y);
      const first = ENGLISH_FIRST_VERSE[`${b.key}/${c}`] ?? 1;
      for (let i = 0; i < whole.length; i++) {
        if (whole[i] !== first + i) return fail(3, `English ${b.key} ${c}:${first + i} is missing`);
      }
      lines += ch.size;
    }
    if (lines !== b.english) return fail(3, `English ${b.key} has ${lines} verse lines, expected ${b.english}`);
    englishLines += lines;
  }
  if (englishLines !== EXPECTED.englishLines || en.lines !== EXPECTED.englishLines) {
    return fail(3, `${englishLines} English verse lines, expected ${EXPECTED.englishLines}`);
  }

  // 4. the same number of verses in every chapter, except exactly the 18 of the table
  for (const b of BOOK_MAP) {
    const laBook = la.books.get(b.key);
    const enBook = en.books.get(b.key);
    for (const c of enBook.keys()) {
      if (!laBook.has(c)) return fail(4, `English ${b.key} has a chapter ${c} that the Latin lacks`);
    }
    for (const [c, laCh] of laBook) {
      const enCh = enBook.get(c);
      if (!enCh) return fail(4, `English ${b.key} chapter ${c} is missing`);
      const rule = PAIRING[`${b.key}/${c}`];
      const expected = rule ? impliedDifference(rule) : 0;
      if (laCh.size - enCh.size !== expected) {
        return fail(4, `${b.key} ${c}: Latin has ${laCh.size} verses and English ${enCh.size}; a chapter is shifted or a verse lost`);
      }
    }
  }

  // 5. pairing integrity
  let rows;
  try {
    rows = pairedBible();
  } catch (err) {
    return fail(5, err.message);
  }
  if (rows.length !== EXPECTED.rows) return fail(5, `${rows.length} paired rows, expected ${EXPECTED.rows}`);
  return null;
}

/**
 * Run the checks. `db` is an open node:sqlite DatabaseSync, or null to check
 * the sources and their pairing only (checks 1–5).
 * @returns {{ ok: true } | { ok: false, check: number, message: string }}
 */
export function verifyBible(db) {
  const sourceFault = verifySources();
  if (sourceFault) return sourceFault;
  if (!db) return { ok: true };

  // 6. the database holds exactly the paired rows
  const rows = pairedBible();
  const count = (sql) => Number(db.prepare(sql).get().c);
  const stored = db
    .prepare(
      `SELECT n.id, n.key, tb.latin, tb.english FROM nodes n
       LEFT JOIN text_blocks tb ON tb.node_id = n.id WHERE n.kind = 'verse' ORDER BY n.id`,
    )
    .all();
  const expectedKeys = new Set();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const key = `verse:${r.book}/${r.chapter}/${r.verse}`;
    expectedKeys.add(key);
    const s = stored[i];
    const name = `${r.book} ${r.chapter}:${r.verse}`;
    if (!s || s.key !== key) {
      const have = new Set(stored.map((x) => x.key));
      if (!have.has(key)) return fail(6, `${name} is missing from the corpus`);
      return fail(6, `${name} is out of order in the corpus (found ${s?.key ?? 'nothing'} in its place)`);
    }
    if (!s.latin || !s.english) return fail(6, `${name} has no ${s.latin ? 'English' : 'Latin'} in the corpus`);
    if (s.latin !== r.latin) return fail(6, `${name}: the Latin in the corpus is not the Latin of this verse`);
    if (s.english !== r.english) return fail(6, `${name}: the English in the corpus is not the English of this verse`);
  }
  if (stored.length !== rows.length) {
    const extra = stored.find((s) => !expectedKeys.has(s.key));
    return fail(6, `the corpus holds ${stored.length} verse rows, expected ${rows.length}${extra ? ` (for example ${extra.key})` : ''}`);
  }
  const chapterCount = count("SELECT COUNT(*) c FROM nodes WHERE kind = 'chapter'");
  if (chapterCount !== EXPECTED.chapters) return fail(6, `the corpus holds ${chapterCount} chapters, expected ${EXPECTED.chapters}`);
  const bookCount = count("SELECT COUNT(*) c FROM nodes WHERE kind = 'book'");
  if (bookCount !== EXPECTED.books) return fail(6, `the corpus holds ${bookCount} books, expected ${EXPECTED.books}`);
  const bookMeta = db.prepare("SELECT key, meta FROM nodes WHERE kind = 'book'").all();
  for (const b of EXPECTED.perBook) {
    const row = bookMeta.find((x) => x.key === `book:${b.key}`);
    if (!row) return fail(6, `book ${b.key} is missing from the corpus`);
    if (Number(JSON.parse(String(row.meta ?? '{}')).chapters) !== b.chapters) {
      return fail(6, `book ${b.key} announces ${JSON.parse(String(row.meta ?? '{}')).chapters} chapters, expected ${b.chapters}`);
    }
  }
  const orphan = (sql) => db.prepare(sql).get();
  let bad = orphan(
    `SELECT n.key FROM nodes n WHERE n.kind = 'chapter'
     AND (SELECT COUNT(*) FROM edges e WHERE e.dst = n.id AND e.rel = 'HAS_CHAPTER') <> 1 LIMIT 1`,
  );
  if (bad) return fail(6, `${bad.key} is not attached to exactly one book`);
  bad = orphan(
    `SELECT n.key FROM nodes n WHERE n.kind = 'verse'
     AND (SELECT COUNT(*) FROM edges e WHERE e.dst = n.id AND e.rel = 'HAS_VERSE') <> 1 LIMIT 1`,
  );
  if (bad) return fail(6, `${bad.key} is not attached to exactly one chapter`);
  bad = orphan(
    `SELECT n.key FROM nodes n WHERE n.kind = 'verse'
     AND NOT EXISTS (SELECT 1 FROM embeddings e WHERE e.node_id = n.id) LIMIT 1`,
  );
  if (bad) return fail(6, `${bad.key} has no embedding`);
  const searchRows = count("SELECT COUNT(*) c FROM search WHERE key LIKE 'verse:%'");
  if (searchRows !== EXPECTED.rows) return fail(6, `the corpus holds ${searchRows} verse search rows, expected ${EXPECTED.rows}`);
  let numbering = null;
  try {
    numbering = db.prepare("SELECT value FROM corpus_meta WHERE key = 'bible_numbering'").get()?.value ?? null;
  } catch {
    numbering = null;
  }
  if (numbering !== 'clementine-1') return fail(6, `corpus_meta.bible_numbering is ${numbering ?? 'absent'}, expected clementine-1`);

  // 7. the last verse of each damaged book
  const text = db.prepare(
    'SELECT tb.latin, tb.english FROM nodes n JOIN text_blocks tb ON tb.node_id = n.id WHERE n.key = ?',
  );
  for (const [key, latin, english] of LAST_VERSE_ANCHORS) {
    const row = text.get(`verse:${key}`);
    const name = key.replace(/^([^/]+)\/(\d+)\/(\d+)$/, '$1 $2:$3');
    if (!row) return fail(7, `${name}, the last verse of its book, is missing`);
    if (!String(row.latin ?? '').startsWith(latin)) return fail(7, `${name}: the Latin does not begin "${latin}"`);
    if (!String(row.english ?? '').startsWith(english)) return fail(7, `${name}: the English does not begin "${english}"`);
  }
  return { ok: true };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { DatabaseSync } = await import('node:sqlite');
  const path = resolve(process.argv[2] ?? 'assets/missal.db');
  const db = new DatabaseSync(path, { readOnly: true });
  const verdict = verifyBible(db);
  db.close();
  if (verdict.ok) {
    console.log('Bible verified: 73 books, 1,334 chapters, 35,812 rows');
  } else {
    console.error(`Bible check ${verdict.check} failed: ${verdict.message}`);
    process.exit(1);
  }
}

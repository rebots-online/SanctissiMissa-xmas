/**
 * ingest-bible — Pass 4: the vendored Bibles become first-class graph citizens.
 *
 * Clementine Vulgate (Latin) and Douay-Rheims, Challoner (English), read ONLY
 * through scripts/bible-sources.mjs (ARCHITECTURE §L.51: one row per Latin
 * verse, English attached by the pairing table), land in
 * the SAME nodes/edges/text_blocks/embeddings/search tables as the liturgical
 * corpus: nodes `book:Gen` / `chapter:Gen/1` / `verse:Gen/1/1`, edges
 * HAS_CHAPTER / HAS_VERSE, verse-level FTS + embeddings — so every existing
 * query surface (concordance, vector similarity, concepts, MeaningPanel)
 * spans scripture with zero UI change. ARCHITECTURE §7.6, CHECKLIST BA.1–BA.2.
 *
 * CITES edges: liturgical sections whose text opens with a `!` citation line
 * gain section→verse edges with meta { citation, quality: exact|adapted }.
 * The DISPLAYED liturgical text is never replaced by verse references —
 * liturgical quotations are adapted (spliced verses, alleluias, Old-Latin
 * psalter readings) and the prayed text is normative (§7.6 normalization
 * boundary).
 *
 * Canon note (§L.51): all 73 books, 1,334 chapters, in both languages; the
 * chapter list of every book comes from the Latin. Psalm numbering is
 * Vulgate/LXX in BOTH sources (Ps 22 = "Dominus regit me" / "The Lord ruleth
 * me"). Three unnumbered passages are rows numbered 0 (§L.51.5).
 */

import { embedText, EMBED_DIM, normalizeText } from '../src/core/vector/embed.ts';
import { IMAGERY_CONCEPTS } from '../src/core/ontology/concepts.ts';
import { parseCitation } from './scripture.mjs';
import { BOOK_MAP, pairedBible } from './bible-sources.mjs';

export { BOOK_MAP };

const byDrName = new Map(BOOK_MAP.map((b) => [b.dr, b]));

/**
 * Ingest the Bible plane into an open missal.db handle.
 * @param {import('node:sqlite').DatabaseSync} db
 * @returns counts for the ingest summary
 */
export function ingestBiblePlane(db) {
  const insNode = db.prepare(
    'INSERT INTO nodes (kind, key, title, category, rank_class, rank_num, color, meta) VALUES (?,?,?,?,?,?,?,?)',
  );
  const insEdge = db.prepare('INSERT INTO edges (src, dst, rel, weight, meta) VALUES (?,?,?,?,?)');
  const insText = db.prepare('INSERT INTO text_blocks (node_id, section, latin, english) VALUES (?,?,?,?)');
  const insEmb = db.prepare('INSERT INTO embeddings (node_id, dim, vec) VALUES (?,?,?)');
  const insFts = db.prepare('INSERT INTO search (key, section, content) VALUES (?,?,?)');

  db.exec('BEGIN');
  let books = 0;
  let chapters = 0;
  let verses = 0;
  const verseNodeId = new Map(); // 'Gen/1/1' → node id

  // Group the paired rows: book → chapter → rows (already in canonical order).
  const byBook = new Map(BOOK_MAP.map((b) => [b.key, new Map()]));
  for (const row of pairedBible()) {
    const chaptersOfBook = byBook.get(row.book);
    if (!chaptersOfBook.has(row.chapter)) chaptersOfBook.set(row.chapter, []);
    chaptersOfBook.get(row.chapter).push(row);
  }

  for (let ord = 0; ord < BOOK_MAP.length; ord++) {
    const b = BOOK_MAP[ord];
    const chaptersOfBook = byBook.get(b.key);
    const bookRow = insNode.run(
      'book', `book:${b.key}`, b.dr, 'Biblia', null, null, null,
      JSON.stringify({ ord: ord + 1, testament: b.nt ? 'NT' : 'OT', chapters: chaptersOfBook.size, vulSource: true }),
    );
    const bookId = Number(bookRow.lastInsertRowid);
    books++;

    for (const [ch, rows] of chaptersOfBook) {
      const chRow = insNode.run('chapter', `chapter:${b.key}/${ch}`, `${b.dr} ${ch}`, 'Biblia', null, null, null, null);
      const chId = Number(chRow.lastInsertRowid);
      insEdge.run(bookId, chId, 'HAS_CHAPTER', 1.0, null);
      chapters++;

      for (const { verse: v, latin, english, title } of rows) {
        const key = `verse:${b.key}/${ch}/${v}`;
        const r = insNode.run('verse', key, title ?? `${b.dr} ${ch}:${v}`, 'Biblia', null, null, null, null);
        const nid = Number(r.lastInsertRowid);
        insEdge.run(chId, nid, 'HAS_VERSE', 1.0, null);
        insText.run(nid, `${b.key} ${ch}:${v}`, latin, english);
        verseNodeId.set(`${b.key}/${ch}/${v}`, nid);
        const vec = embedText(latin);
        insEmb.run(nid, EMBED_DIM, Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength));
        insFts.run(key, `${b.key} ${ch}:${v}`, normalizeText(`${latin}\n${english}`));
        verses++;
      }
    }
  }

  // ── CITES: liturgical section → verse range ────────────────────────
  // A section whose Latin/English text opens with a `!` citation line
  // (e.g. "!Ps 44:3") cites those verses. quality: 'exact' when the verse
  // text (normalized) appears inside the section text, else 'adapted'.
  const sections = db
    .prepare(
      `SELECT n.id, n.key, tb.latin, tb.english FROM nodes n
       JOIN text_blocks tb ON tb.node_id = n.id
       WHERE n.kind = 'section'`,
    )
    .all();
  const verseText = db.prepare('SELECT latin, english FROM text_blocks WHERE node_id = ?');
  let citesEdges = 0;
  let citedSections = 0;
  for (const s of sections) {
    const src = String(s.latin ?? s.english ?? '');
    const m = src.match(/^!\s*(.+)$/m);
    if (!m) continue;
    const c = parseCitation(m[1]);
    if (!c) continue;
    const book = byDrName.get(c.drBook);
    if (!book) continue;
    const normSection = normalizeText(src);
    let linked = false;
    for (let v = c.from; v <= c.to; v++) {
      const nid = verseNodeId.get(`${book.key}/${c.chapter}/${v}`);
      if (!nid) continue;
      const vt = verseText.get(nid);
      const normVerse = normalizeText(String(vt?.latin ?? vt?.english ?? ''));
      const quality = normVerse && normSection.includes(normVerse) ? 'exact' : 'adapted';
      insEdge.run(Number(s.id), nid, 'CITES', 1.0, JSON.stringify({ citation: m[1].trim(), quality }));
      citesEdges++;
      linked = true;
    }
    if (linked) citedSections++;
  }

  db.exec('COMMIT');
  return { bibleBooks: books, bibleChapters: chapters, bibleVerses: verses, citesEdges, citedSections };
}

/**
 * Pass 4b: imagery concepts × Bible verses (§7.7; moved here unchanged by
 * §L.51.8 so the full ingest and the Bible-plane rebuild run the same code).
 * Pass 3a matched concepts before verse nodes existed; the imagery layer
 * additionally tags verses so meaning-first Scripture navigation
 * (CorpusDb.conceptVerseCounts / the Imagery Atlas) spans OT/Psalms/NT.
 * Keywords match at WORD boundaries here — verses are short, and substring
 * hits on terse Latin keywords ("via" in "deviant") would pollute counts.
 * @param {import('node:sqlite').DatabaseSync} db
 * @returns {number} INSTANCE_OF edges written
 */
export function tagVerseImagery(db) {
  const insEdge = db.prepare('INSERT INTO edges (src, dst, rel, weight, meta) VALUES (?,?,?,?,?)');
  const conceptId = db.prepare("SELECT id FROM nodes WHERE kind = 'concept' AND key = ?");
  const allVerses = db.prepare(
    `SELECT n.id, tb.latin, tb.english
     FROM nodes n JOIN text_blocks tb ON tb.node_id = n.id
     WHERE n.kind = 'verse'`,
  ).all();
  const verseNorm = allVerses.map((v) => ({
    id: Number(v.id),
    padded: ` ${normalizeText(String(v.latin ?? ''))} ${normalizeText(String(v.english ?? ''))} `,
  }));
  let verseInstanceEdges = 0;
  db.exec('BEGIN');
  for (const concept of IMAGERY_CONCEPTS) {
    const row = conceptId.get(`concept:${concept.id}`);
    if (!row) continue;
    const cid = Number(row.id);
    const kws = concept.keywords
      .map((k) => normalizeText(k))
      .filter(Boolean)
      .map((k) => (k.includes(' ') ? k : ` ${k} `));
    for (const v of verseNorm) {
      let matched = false;
      for (const pat of concept.patterns) {
        if (pat.test(v.padded)) { matched = true; break; }
      }
      if (!matched) {
        for (const kw of kws) {
          if (v.padded.includes(kw)) { matched = true; break; }
        }
      }
      if (matched) {
        insEdge.run(v.id, cid, 'INSTANCE_OF', 1.0, null);
        verseInstanceEdges++;
      }
    }
  }
  db.exec('COMMIT');
  return verseInstanceEdges;
}

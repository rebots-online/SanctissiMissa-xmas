/**
 * bible-sources — the ONE reader of the vendored Bible sources (ARCHITECTURE §L.51).
 *
 * Latin:   Clementine Vulgate, VENDORED/vulgate-clementina/vul.tsv + vul-deutero.tsv
 * English: Douay-Rheims (Challoner), Project Gutenberg eBook 1581,
 *          VENDORED/douay-rheims-challoner/pg1581.txt
 *
 * The corpus has exactly one row per Latin verse, keyed by the Latin chapter
 * and verse number (the numbers the liturgy cites). English is attached by the
 * same number except in the 18 chapters of PAIRING, where the two editions
 * divide or number the text differently. Three unnumbered passages become rows
 * numbered 0. No other script, test or app code may open these files.
 *
 * Plain JavaScript on purpose: scripts/sync-db.mjs runs under bare `node`.
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** §L.51.1 — the closed set of sources, pinned. */
export const BIBLE_SOURCES = [
  {
    id: 'latin',
    path: 'VENDORED/vulgate-clementina/vul.tsv',
    sha256: '3de7eb155de67fd6ca7d31618ac22ab7ca6b82390300d9171e28c346d5312022',
  },
  {
    id: 'latin-deutero',
    path: 'VENDORED/vulgate-clementina/vul-deutero.tsv',
    sha256: '3ba9803d55238ee5b17a575345ee628058efe32dfe60eb164360c72b680d2aca',
  },
  {
    id: 'english',
    path: 'VENDORED/douay-rheims-challoner/pg1581.txt',
    sha256: '7d10da78d8ec97db53b4e2bd8719cc01e16106b44937a673ba34aa534a04c007',
  },
];

/** SHA-256 check used by every read; throws naming the file. */
export function assertSourceBytes(source, bytes) {
  const got = createHash('sha256').update(bytes).digest('hex');
  if (got !== source.sha256) {
    throw new Error(`Bible source ${source.path} is not the pinned file (SHA-256 ${got}, expected ${source.sha256})`);
  }
}

function readSource(id) {
  const source = BIBLE_SOURCES.find((s) => s.id === id);
  const bytes = readFileSync(resolve(ROOT, source.path));
  assertSourceBytes(source, bytes);
  return bytes.toString('utf8');
}

/**
 * The 73-book canon in Douay-Rheims order. Canonical keys follow the Divinum
 * Officium citation abbreviations (BOOKS in scripture.mjs). `dr` = Douay name,
 * `gut` = the name in Gutenberg's "<name> Chapter <n>" headings, `vul` = the
 * abbreviation column of the Latin files. `chapters`, `latin`, `english` are
 * the expected counts of §L.51.7 (Latin verses; English verse lines).
 */
export const BOOK_MAP = [
  { key: 'Gen', dr: 'Genesis', gut: 'Genesis', vul: 'Gen', nt: false, chapters: 50, latin: 1530, english: 1530 },
  { key: 'Ex', dr: 'Exodus', gut: 'Exodus', vul: 'Exo', nt: false, chapters: 40, latin: 1211, english: 1211 },
  { key: 'Lev', dr: 'Leviticus', gut: 'Leviticus', vul: 'Lev', nt: false, chapters: 27, latin: 858, english: 858 },
  { key: 'Num', dr: 'Numbers', gut: 'Numbers', vul: 'Num', nt: false, chapters: 36, latin: 1288, english: 1288 },
  { key: 'Deut', dr: 'Deuteronomy', gut: 'Deuteronomy', vul: 'Deu', nt: false, chapters: 34, latin: 959, english: 959 },
  { key: 'Jos', dr: 'Josue', gut: 'Josue', vul: 'Josh', nt: false, chapters: 24, latin: 658, english: 658 },
  { key: 'Judic', dr: 'Judges', gut: 'Judges', vul: 'Jdgs', nt: false, chapters: 21, latin: 618, english: 618 },
  { key: 'Ruth', dr: 'Ruth', gut: 'Ruth', vul: 'Ruth', nt: false, chapters: 4, latin: 85, english: 85 },
  { key: '1Reg', dr: '1 Kings', gut: '1 Kings', vul: '1Sm', nt: false, chapters: 31, latin: 811, english: 811 },
  { key: '2Reg', dr: '2 Kings', gut: '2 Kings', vul: '2Sm', nt: false, chapters: 24, latin: 695, english: 694 },
  { key: '3Reg', dr: '3 Kings', gut: '3 Kings', vul: '1Ki', nt: false, chapters: 22, latin: 817, english: 817 },
  { key: '4Reg', dr: '4 Kings', gut: '4 Kings', vul: '2Ki', nt: false, chapters: 25, latin: 719, english: 719 },
  { key: '1Par', dr: '1 Paralipomenon', gut: '1 Paralipomenon', vul: '1Chr', nt: false, chapters: 29, latin: 940, english: 940 },
  { key: '2Par', dr: '2 Paralipomenon', gut: '2 Paralipomenon', vul: '2Chr', nt: false, chapters: 36, latin: 822, english: 822 },
  { key: '1Esdr', dr: '1 Esdras', gut: '1 Esdras', vul: 'Ezra', nt: false, chapters: 10, latin: 280, english: 280 },
  { key: '2Esdr', dr: '2 Esdras', gut: '2 Esdras', vul: 'Neh', nt: false, chapters: 13, latin: 404, english: 404 },
  { key: 'Tob', dr: 'Tobias', gut: 'Tobias', vul: 'Tob', nt: false, chapters: 14, latin: 298, english: 298 },
  { key: 'Judith', dr: 'Judith', gut: 'Judith', vul: 'Jdt', nt: false, chapters: 16, latin: 346, english: 345 },
  { key: 'Esth', dr: 'Esther', gut: 'Esther', vul: 'Est', nt: false, chapters: 16, latin: 275, english: 275 },
  { key: 'Job', dr: 'Job', gut: 'Job', vul: 'Job', nt: false, chapters: 42, latin: 1070, english: 1070 },
  { key: 'Ps', dr: 'Psalms', gut: 'Psalms', vul: 'Psa', nt: false, chapters: 150, latin: 2527, english: 2528 },
  { key: 'Prov', dr: 'Proverbs', gut: 'Proverbs', vul: 'Prv', nt: false, chapters: 31, latin: 915, english: 916 },
  { key: 'Eccle', dr: 'Ecclesiastes', gut: 'Ecclesiastes', vul: 'Eccl', nt: false, chapters: 12, latin: 222, english: 222 },
  { key: 'Cant', dr: 'Canticles', gut: 'Canticle of Canticles', vul: 'SSol', nt: false, chapters: 8, latin: 116, english: 116 },
  { key: 'Sap', dr: 'Wisdom', gut: 'Wisdom', vul: 'Sap', nt: false, chapters: 19, latin: 439, english: 439 },
  { key: 'Eccli', dr: 'Ecclesiasticus', gut: 'Ecclesiasticus', vul: 'Sir', nt: false, chapters: 51, latin: 1592, english: 1591 },
  { key: 'Is', dr: 'Isaias', gut: 'Isaias', vul: 'Isa', nt: false, chapters: 66, latin: 1292, english: 1292 },
  { key: 'Jer', dr: 'Jeremias', gut: 'Jeremias', vul: 'Jer', nt: false, chapters: 52, latin: 1363, english: 1363 },
  { key: 'Thren', dr: 'Lamentations', gut: 'Lamentations', vul: 'Lam', nt: false, chapters: 5, latin: 154, english: 154 },
  { key: 'Bar', dr: 'Baruch', gut: 'Baruch', vul: 'Bar', nt: false, chapters: 6, latin: 213, english: 213 },
  { key: 'Ezech', dr: 'Ezechiel', gut: 'Ezechiel', vul: 'Eze', nt: false, chapters: 48, latin: 1272, english: 1272 },
  { key: 'Dan', dr: 'Daniel', gut: 'Daniel', vul: 'Dan', nt: false, chapters: 14, latin: 531, english: 531 },
  { key: 'Os', dr: 'Osee', gut: 'Osee', vul: 'Hos', nt: false, chapters: 14, latin: 198, english: 198 },
  { key: 'Joel', dr: 'Joel', gut: 'Joel', vul: 'Joel', nt: false, chapters: 3, latin: 73, english: 73 },
  { key: 'Amos', dr: 'Amos', gut: 'Amos', vul: 'Amos', nt: false, chapters: 9, latin: 147, english: 146 },
  { key: 'Abd', dr: 'Abdias', gut: 'Abdias', vul: 'Obad', nt: false, chapters: 1, latin: 21, english: 21 },
  { key: 'Jon', dr: 'Jonas', gut: 'Jonas', vul: 'Jonah', nt: false, chapters: 4, latin: 48, english: 48 },
  { key: 'Mich', dr: 'Micheas', gut: 'Micheas', vul: 'Mic', nt: false, chapters: 7, latin: 104, english: 104 },
  { key: 'Nah', dr: 'Nahum', gut: 'Nahum', vul: 'Nahum', nt: false, chapters: 3, latin: 47, english: 47 },
  { key: 'Hab', dr: 'Habacuc', gut: 'Habacuc', vul: 'Hab', nt: false, chapters: 3, latin: 56, english: 56 },
  { key: 'Soph', dr: 'Sophonias', gut: 'Sophonias', vul: 'Zep', nt: false, chapters: 3, latin: 53, english: 53 },
  { key: 'Agg', dr: 'Aggeus', gut: 'Aggeus', vul: 'Hag', nt: false, chapters: 2, latin: 38, english: 38 },
  { key: 'Zach', dr: 'Zacharias', gut: 'Zacharias', vul: 'Zec', nt: false, chapters: 14, latin: 211, english: 211 },
  { key: 'Mal', dr: 'Malachias', gut: 'Malachias', vul: 'Mal', nt: false, chapters: 4, latin: 55, english: 55 },
  { key: '1Mach', dr: '1 Machabees', gut: '1 Machabees', vul: '1Mac', nt: false, chapters: 16, latin: 929, english: 929 },
  { key: '2Mach', dr: '2 Machabees', gut: '2 Machabees', vul: '2Mac', nt: false, chapters: 15, latin: 558, english: 558 },
  { key: 'Matt', dr: 'Matthew', gut: 'Matthew', vul: 'Mat', nt: true, chapters: 28, latin: 1070, english: 1070 },
  { key: 'Marc', dr: 'Mark', gut: 'Mark', vul: 'Mark', nt: true, chapters: 16, latin: 677, english: 677 },
  { key: 'Luc', dr: 'Luke', gut: 'Luke', vul: 'Luke', nt: true, chapters: 24, latin: 1151, english: 1151 },
  { key: 'Joann', dr: 'John', gut: 'John', vul: 'John', nt: true, chapters: 21, latin: 879, english: 879 },
  { key: 'Act', dr: 'Acts', gut: 'Acts', vul: 'Acts', nt: true, chapters: 28, latin: 1004, english: 1004 },
  { key: 'Rom', dr: 'Romans', gut: 'Romans', vul: 'Rom', nt: true, chapters: 16, latin: 433, english: 433 },
  { key: '1Cor', dr: '1 Corinthians', gut: '1 Corinthians', vul: '1Cor', nt: true, chapters: 16, latin: 437, english: 437 },
  { key: '2Cor', dr: '2 Corinthians', gut: '2 Corinthians', vul: '2Cor', nt: true, chapters: 13, latin: 255, english: 255 },
  { key: 'Gal', dr: 'Galatians', gut: 'Galatians', vul: 'Gal', nt: true, chapters: 6, latin: 149, english: 149 },
  { key: 'Eph', dr: 'Ephesians', gut: 'Ephesians', vul: 'Eph', nt: true, chapters: 6, latin: 155, english: 155 },
  { key: 'Phil', dr: 'Philippians', gut: 'Philippians', vul: 'Phi', nt: true, chapters: 4, latin: 104, english: 104 },
  { key: 'Col', dr: 'Colossians', gut: 'Colossians', vul: 'Col', nt: true, chapters: 4, latin: 95, english: 95 },
  { key: '1Thess', dr: '1 Thessalonians', gut: '1 Thessalonians', vul: '1Th', nt: true, chapters: 5, latin: 89, english: 88 },
  { key: '2Thess', dr: '2 Thessalonians', gut: '2 Thessalonians', vul: '2Th', nt: true, chapters: 3, latin: 47, english: 46 },
  { key: '1Tim', dr: '1 Timothy', gut: '1 Timothy', vul: '1Tim', nt: true, chapters: 6, latin: 113, english: 113 },
  { key: '2Tim', dr: '2 Timothy', gut: '2 Timothy', vul: '2Tim', nt: true, chapters: 4, latin: 83, english: 83 },
  { key: 'Tit', dr: 'Titus', gut: 'Titus', vul: 'Titus', nt: true, chapters: 3, latin: 46, english: 46 },
  { key: 'Philem', dr: 'Philemon', gut: 'Philemon', vul: 'Phmn', nt: true, chapters: 1, latin: 25, english: 25 },
  { key: 'Hebr', dr: 'Hebrews', gut: 'Hebrews', vul: 'Heb', nt: true, chapters: 13, latin: 303, english: 303 },
  { key: 'Jac', dr: 'James', gut: 'James', vul: 'Jas', nt: true, chapters: 5, latin: 108, english: 108 },
  { key: '1Petr', dr: '1 Peter', gut: '1 Peter', vul: '1Pet', nt: true, chapters: 5, latin: 105, english: 105 },
  { key: '2Petr', dr: '2 Peter', gut: '2 Peter', vul: '2Pet', nt: true, chapters: 3, latin: 61, english: 61 },
  { key: '1Joann', dr: '1 John', gut: '1 John', vul: '1Jn', nt: true, chapters: 5, latin: 105, english: 105 },
  { key: '2Joann', dr: '2 John', gut: '2 John', vul: '2Jn', nt: true, chapters: 1, latin: 13, english: 13 },
  { key: '3Joann', dr: '3 John', gut: '3 John', vul: '3Jn', nt: true, chapters: 1, latin: 14, english: 14 },
  { key: 'Jud', dr: 'Jude', gut: 'Jude', vul: 'Jude', nt: true, chapters: 1, latin: 25, english: 25 },
  { key: 'Apoc', dr: 'Apocalypse', gut: 'Apocalypse', vul: 'Rev', nt: true, chapters: 22, latin: 405, english: 405 },
];

/** §L.51.7 — expected counts (the check uses these). */
export const EXPECTED = {
  books: 73,
  chapters: 1334,
  latinVerses: 35809,
  englishLines: 35805,
  rows: 35812,
  perBook: BOOK_MAP.map((b) => ({ key: b.key, chapters: b.chapters, latin: b.latin, english: b.english })),
};

const W = (v) => ({ v });
const UP = (v, phrase) => ({ v, upto: phrase });
const AF = (v, phrase) => ({ v, after: phrase });
/** The second of the two lines Gutenberg numbers 12:12 in Proverbs 12 (§L.51.3 rule 4). */
const PROV_12_SECOND_12 = 12.5;

/**
 * §L.51.4 — the pairing table: per chapter, which English pieces a Latin verse
 * gets. `verses[n]` lists the pieces of Latin verse n ("upto" = the English
 * verse from its start through the phrase, "after" = the rest); `shift` gives
 * a run of Latin verses whose English is the verse `delta` away.
 */
export const PAIRING = {
  '2Reg/13': { verses: { 38: [UP(38, 'three years.')], 39: [AF(38, 'three years.')] } },
  'Judith/4': {
    verses: { 5: [UP(5, 'passage of way,')], 6: [AF(5, 'passage of way,')] },
    shift: { from: 7, to: 17, delta: -1 },
  },
  'Ps/15': { verses: { 10: [W(10), W(11)] } },
  'Ps/19': { verses: { 9: [UP(9, 'set upright.')], 10: [AF(9, 'set upright.')] } },
  'Ps/28': { verses: { 10: [UP(10, 'king for ever.')], 11: [AF(10, 'king for ever.')] } },
  'Ps/42': { verses: { 4: [W(4), UP(5, 'upon the harp:')], 5: [AF(5, 'upon the harp:'), W(6)] } },
  'Ps/115': { verses: {}, shift: { from: 1, to: 10, delta: 9 } },
  'Ps/125': { verses: { 6: [W(6), W(7)] } },
  'Ps/135': { verses: { 26: [W(26), W(27)] } },
  'Ps/147': { verses: {}, shift: { from: 1, to: 9, delta: 11 } },
  'Ps/150': { verses: { 5: [UP(5, 'cymbals of joy:')], 6: [AF(5, 'cymbals of joy:')] } },
  'Prov/12': { verses: { 11: [W(11), W(12)], 12: [W(PROV_12_SECOND_12)] } },
  'Eccli/29': {
    verses: { 16: [UP(16, 'shield of the mighty,')], 17: [AF(16, 'shield of the mighty,')], 18: [W(17)] },
    shift: { from: 19, to: 35, delta: -1 },
  },
  'Is/45': { verses: { 23: [W(23), W(24)], 24: [W(25)], 25: [W(26)] } },
  'Is/46': { verses: { 11: [UP(11, 'I will do it.')], 12: [AF(11, 'I will do it.')], 13: [W(12)] } },
  'Amos/9': { verses: { 14: [UP(14, 'fruits of them.')], 15: [AF(14, 'fruits of them.')] } },
  '1Thess/4': {
    verses: { 11: [UP(11, 'as we commanded you:')], 12: [AF(11, 'as we commanded you:')] },
    shift: { from: 13, to: 18, delta: -1 },
  },
  '2Thess/2': {
    verses: { 10: [UP(10, 'might be saved.')], 11: [AF(10, 'might be saved.')] },
    shift: { from: 12, to: 17, delta: -1 },
  },
};

/** §L.51.5 — the three unnumbered passages, rows numbered 0. */
export const UNNUMBERED = [
  { book: 'Eccli', chapter: 1, title: 'Ecclesiasticus, Prologue' },
  { book: 'Thren', chapter: 1, title: 'Lamentations, Preface' },
  { book: 'Bar', chapter: 6, title: 'Baruch 6, Heading' },
];

const collapse = (t) => t.replace(/ +/g, ' ').trim();

let latinCache = null;
/**
 * §L.51.2 — the Latin. Returns { books: Map<key, Map<chapter, Map<verse, text>>>,
 * unnumbered: Map<'Book/chapter', text> }.
 */
export function loadLatin() {
  if (latinCache) return latinCache;
  const byVul = new Map(BOOK_MAP.map((b) => [b.vul, b.key]));
  const books = new Map(BOOK_MAP.map((b) => [b.key, new Map()]));
  const unnumbered = new Map();
  const lines = `${readSource('latin')}\n${readSource('latin-deutero')}`.split('\n');
  for (const line of lines) {
    if (!line.trim()) continue;
    const f = line.replace(/\r$/, '').split('\t');
    if (f.length !== 6) throw new Error(`Latin source line has ${f.length} fields: ${line.slice(0, 60)}`);
    const key = byVul.get(f[1]);
    if (!key) throw new Error(`Latin source names an unknown book: ${f[1]}`);
    const chapter = Number(f[3]);
    const verse = Number(f[4]);
    let text = f[5];
    // (1) the unnumbered part is cut out first
    if ((key === 'Eccli' || key === 'Thren') && chapter === 1 && verse === 1) {
      const tag = '<Prologus>';
      const a = text.indexOf(tag);
      const b = text.indexOf('[');
      if (a !== 0 || b < 0) throw new Error(`${key} 1:1 does not carry the expected prologue`);
      unnumbered.set(`${key}/1`, collapse(text.slice(tag.length, b)));
      text = text.slice(b);
    } else if (key === 'Bar' && chapter === 6 && verse === 1) {
      const m = text.match(/^<(Exemplar epistolæ[^>]*)>/);
      if (!m) throw new Error('Bar 6:1 does not carry the expected heading');
      unnumbered.set('Bar/6', `${collapse(m[1])}.`);
      text = text.slice(m[0].length);
    }
    // (2) labels, (3) brackets, (4) spaces
    text = collapse(text.replace(/<([^>]*)>/g, '$1. ').replace(/[[\]]/g, ''));
    const book = books.get(key);
    if (!book.has(chapter)) book.set(chapter, new Map());
    if (book.get(chapter).has(verse)) throw new Error(`Latin source repeats ${key} ${chapter}:${verse}`);
    book.get(chapter).set(verse, text);
  }
  latinCache = { books, unnumbered };
  return latinCache;
}

let englishCache = null;
/**
 * §L.51.3 — the English. Returns { books: Map<key, Map<chapter, Map<verse, text>>>,
 * unnumbered: Map<'Book/chapter', text>, lines: number of verse lines read }.
 * Verse numbers are those printed, after the three irregular places of rule 4.
 */
export function loadEnglish() {
  if (englishCache) return englishCache;
  const raw = readSource('english').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const all = raw.split('\n');
  const starts = all.flatMap((l, i) => (l.startsWith('*** START OF') ? [i] : []));
  const ends = all.flatMap((l, i) => (l.startsWith('*** END OF') ? [i] : []));
  if (starts.length !== 1 || ends.length !== 1 || ends[0] < starts[0]) {
    throw new Error('English source: START/END markers are not exactly one each');
  }
  const body = all.slice(starts[0] + 1, ends[0]);
  const byGut = new Map(BOOK_MAP.map((b) => [b.gut, b.key]));
  const books = new Map(BOOK_MAP.map((b) => [b.key, new Map()]));
  let key = null;
  let current = null; // { map, verse }
  let lineCount = 0;
  for (const ln of body) {
    const heading = ln.match(/^(.+?) Chapter (\d+)\s*$/);
    if (heading && byGut.has(heading[1].trim())) {
      key = byGut.get(heading[1].trim());
      const chapter = Number(heading[2]);
      if (!books.get(key).has(chapter)) books.get(key).set(chapter, new Map());
      current = null;
      continue;
    }
    const m = key ? ln.match(/^(\d+)(a?):(\d+)\.\s*(.*)$/) : null;
    if (m) {
      const chapter = Number(m[1]);
      let verse = Number(m[3]);
      const book = books.get(key);
      if (!book.has(chapter)) throw new Error(`English source: ${key} ${chapter}:${verse} precedes its chapter heading`);
      const map = book.get(chapter);
      if (m[2] === 'a') {
        if (key !== 'Ps' || chapter !== 9) throw new Error(`English source: unexpected "${m[1]}a:" line in ${key}`);
        verse += 21; // 9a:1-18 are Psalm 9:22-39
      } else if (map.has(verse)) {
        if (key === 'Ps' && chapter === 113) verse += 8; // second run 113:1-18 = 113:9-26
        else if (key === 'Prov' && chapter === 12 && verse === 12) verse = PROV_12_SECOND_12;
        else throw new Error(`English source repeats ${key} ${chapter}:${verse}`);
      }
      if (map.has(verse)) throw new Error(`English source repeats ${key} ${chapter}:${verse}`);
      map.set(verse, m[4].trim());
      current = { map, verse };
      lineCount++;
      continue;
    }
    if (!ln.trim()) {
      current = null;
      continue;
    }
    if (current) current.map.set(current.verse, `${current.map.get(current.verse)} ${ln.trim()}`.trim());
  }

  // §L.51.5 — the three English passages without a verse number.
  const text = body.join('\n');
  const once = (needle) => {
    const i = text.indexOf(needle);
    if (i < 0 || text.indexOf(needle, i + 1) >= 0) throw new Error(`English source: "${needle.trim()}" does not occur exactly once`);
    return i;
  };
  const paragraphAt = (from) => {
    const rest = text.slice(from).replace(/^\n+/, '');
    const end = rest.indexOf('\n\n');
    return collapse((end < 0 ? rest : rest.slice(0, end)).replace(/\n/g, ' '));
  };
  const unnumbered = new Map();
  const prologue = once('\nTHE PROLOGUE.\n');
  const eccli1 = text.indexOf('\nEcclesiasticus Chapter 1\n', prologue);
  if (eccli1 < 0) throw new Error('English source: Ecclesiasticus Chapter 1 does not follow THE PROLOGUE.');
  unnumbered.set('Eccli/1', collapse(text.slice(prologue + '\nTHE PROLOGUE.\n'.length, eccli1).replace(/\n/g, ' ')));
  unnumbered.set('Thren/1', paragraphAt(once('\nPREFACE\n') + '\nPREFACE\n'.length));
  unnumbered.set('Bar/6', paragraphAt(once('\nA copy of the epistle that Jeremias sent') + 1));

  englishCache = { books, unnumbered, lines: lineCount };
  return englishCache;
}

function englishPiece(map, part, where) {
  const whole = map.get(part.v);
  if (whole === undefined) throw new Error(`Pairing: English verse ${where}:${part.v} does not exist`);
  const phrase = part.upto ?? part.after;
  if (phrase === undefined) return whole;
  const i = whole.indexOf(phrase);
  if (i < 0 || whole.indexOf(phrase, i + 1) >= 0) {
    throw new Error(`Pairing: the phrase «${phrase}» does not occur exactly once in English ${where}:${part.v}`);
  }
  return part.upto !== undefined ? whole.slice(0, i + phrase.length).trim() : whole.slice(i + phrase.length).trim();
}

/** The English pieces of one Latin verse (§L.51.4). */
function partsFor(rule, verse) {
  if (rule?.verses[verse]) return rule.verses[verse];
  if (rule?.shift && verse >= rule.shift.from && verse <= rule.shift.to) return [W(verse + rule.shift.delta)];
  return [W(verse)];
}

let pairedCache = null;
let drIndex = null; // 'Book/chapter' → Map<englishVerse, latinVerse> for the PAIRING chapters
/**
 * §L.51.4–§L.51.6 — the 35,812 rows in canonical order:
 * { book, chapter, verse, latin, english, title? } (title only on rows numbered 0).
 * Throws, naming book, chapter and verse, if the pairing is not exact.
 */
export function pairedBible() {
  if (pairedCache) return pairedCache;
  const la = loadLatin();
  const en = loadEnglish();
  const rows = [];
  drIndex = new Map();
  for (const b of BOOK_MAP) {
    const laBook = la.books.get(b.key);
    const enBook = en.books.get(b.key);
    for (const chapter of [...laBook.keys()].sort((x, y) => x - y)) {
      const where = `${b.key} ${chapter}`;
      const laCh = laBook.get(chapter);
      const enCh = enBook.get(chapter);
      if (!enCh) throw new Error(`Pairing: the English has no chapter ${where}`);
      const zero = UNNUMBERED.find((u) => u.book === b.key && u.chapter === chapter);
      if (zero) {
        const latin = la.unnumbered.get(`${b.key}/${chapter}`);
        const english = en.unnumbered.get(`${b.key}/${chapter}`);
        if (!latin || !english) throw new Error(`Pairing: the unnumbered passage of ${where} is missing`);
        rows.push({ book: b.key, chapter, verse: 0, latin, english, title: zero.title });
      }
      const rule = PAIRING[`${b.key}/${chapter}`];
      const used = new Map(); // englishVerse → Set of piece kinds
      const index = new Map();
      for (const verse of [...laCh.keys()].sort((x, y) => x - y)) {
        const parts = partsFor(rule, verse);
        const english = parts.map((p) => englishPiece(enCh, p, where)).join(' ').trim();
        const latin = laCh.get(verse);
        if (!latin) throw new Error(`Pairing: Latin ${where}:${verse} is empty`);
        if (!english) throw new Error(`Pairing: Latin ${where}:${verse} receives no English`);
        for (const p of parts) {
          const kind = p.upto !== undefined ? 'upto' : p.after !== undefined ? 'after' : 'whole';
          if (!used.has(p.v)) used.set(p.v, new Set());
          if (used.get(p.v).has(kind)) throw new Error(`Pairing: English ${where}:${p.v} is used twice`);
          used.get(p.v).add(kind);
          if (kind !== 'after' && Number.isInteger(p.v) && !index.has(p.v)) index.set(p.v, verse);
        }
        rows.push({ book: b.key, chapter, verse, latin, english });
      }
      for (const v of enCh.keys()) {
        const kinds = [...(used.get(v) ?? [])].sort().join('+');
        if (kinds !== 'whole' && kinds !== 'after+upto') {
          throw new Error(`Pairing: English ${where}:${v} is ${kinds ? 'only partly used' : 'not used'}`);
        }
      }
      if (rule) drIndex.set(`${b.key}/${chapter}`, index);
    }
    for (const chapter of enBook.keys()) {
      if (!laBook.has(chapter)) throw new Error(`Pairing: the Latin has no chapter ${b.key} ${chapter}`);
    }
  }
  pairedCache = rows;
  return rows;
}

/**
 * §L.51.4 — the key of the row that receives the BEGINNING of a verse cited by
 * its Douay number (Haydock's notes, highlights saved on English text).
 * Outside the 18 chapters of PAIRING the numbers are the same.
 */
export function drToKey(book, chapter, verse) {
  if (!drIndex) pairedBible();
  const latinVerse = drIndex.get(`${book}/${chapter}`)?.get(verse);
  return `verse:${book}/${chapter}/${latinVerse ?? verse}`;
}

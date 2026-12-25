/**
 * The one Bible loader (ARCHITECTURE §L.51, CHECKLIST BW2): complete sources,
 * exact pairing, cleaned Latin, the three unnumbered rows, Douay-number lookup.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error plain .mjs module
import * as sources from '../scripts/bible-sources.mjs';

type Row = { book: string; chapter: number; verse: number; latin: string; english: string; title?: string };
type BookCounts = { key: string; chapters: number; latin: number; english: number };
const { BOOK_MAP, EXPECTED, PAIRING, BIBLE_SOURCES, loadLatin, loadEnglish, pairedBible, drToKey, assertSourceBytes } = sources;

const rows = pairedBible() as Row[];
const byKey = new Map(rows.map((r) => [`${r.book}/${r.chapter}/${r.verse}`, r]));
const row = (key: string): Row => {
  const r = byKey.get(key);
  assert.ok(r, `row ${key} exists`);
  return r;
};

test('counts of L.51.7: 73 books, 1,334 chapters, 35,809 Latin verses, 35,805 English lines', () => {
  assert.equal(BOOK_MAP.length, EXPECTED.books);
  assert.equal(rows.length, EXPECTED.rows);
  assert.equal(rows.filter((r) => r.verse > 0).length, EXPECTED.latinVerses);
  const la = loadLatin();
  const en = loadEnglish();
  assert.equal(en.lines, EXPECTED.englishLines);
  let chapters = 0;
  for (const b of EXPECTED.perBook as BookCounts[]) {
    const laBook = la.books.get(b.key) as Map<number, Map<number, string>>;
    const enBook = en.books.get(b.key) as Map<number, Map<number, string>>;
    assert.equal(laBook.size, b.chapters, `${b.key} chapters`);
    assert.equal([...laBook.values()].reduce((n, c) => n + c.size, 0), b.latin, `${b.key} Latin verses`);
    assert.equal([...enBook.values()].reduce((n, c) => n + c.size, 0), b.english, `${b.key} English lines`);
    chapters += laBook.size;
  }
  assert.equal(chapters, EXPECTED.chapters);
});

test('every row has Latin and English, in canonical order without gaps', () => {
  let prev: Row | null = null;
  for (const r of rows) {
    assert.ok(r.latin.trim() && r.english.trim(), `${r.book} ${r.chapter}:${r.verse} bilingual`);
    if (prev && prev.book === r.book && prev.chapter === r.chapter) {
      assert.equal(r.verse, prev.verse + 1, `${r.book} ${r.chapter}:${r.verse} follows ${prev.verse}`);
    } else {
      assert.ok(r.verse === 1 || r.verse === 0, `${r.book} ${r.chapter} starts at 1 (or the unnumbered row)`);
    }
    prev = r;
  }
});

test('the 18 chapters of L.51.4 pair as the table says', () => {
  assert.equal(Object.keys(PAIRING).length, 18);
  const pairs: [string, string, string][] = [
    ['Ps/115/1', 'Alleluja. Credidi, propter quod locutus sum', 'I have believed, therefore have I spoken'],
    ['Ps/147/1', 'Alleluja. Lauda, Jerusalem, Dominum', 'Alleluia. Praise the Lord, O Jerusalem'],
    ['Ps/9/22', 'Ut quid, Domine, recessisti longe', 'Why, O Lord, hast thou retired afar off?'],
    ['1Thess/4/18', 'Itaque consolamini invicem in verbis istis.', 'Wherefore, comfort ye one another with these words.'],
    ['2Reg/13/39', 'Cessavitque rex David', 'And king David ceased'],
    ['Judith/4/17', 'ex toto corde', 'with all their heart'],
    ['Ps/113/9', 'Non nobis, Domine, non nobis', 'Not to us, O Lord, not to us'],
    ['Ps/150/6', 'Omnis spiritus laudet Dominum', 'let every spirit praise the Lord'],
    ['Prov/12/12', 'Desiderium impii', 'The desire of the wicked'],
    ['Is/45/25', 'In Domino justificabitur', 'In the Lord shall all the seed of Israel be justified'],
    ['Amos/9/15', 'Et plantabo eos super humum suam', 'And I will plant them upon their own land'],
    ['2Thess/2/17', 'in omni opere et sermone bono', 'in every good work and word'],
  ];
  for (const [key, latin, english] of pairs) {
    const r = row(key);
    assert.ok(r.latin.includes(latin), `${key} Latin "${r.latin}"`);
    assert.ok(r.english.includes(english), `${key} English "${r.english}"`);
  }
  // a split verse: both halves present, nothing lost
  assert.match(row('Ps/150/5').english, /cymbals of joy:$/);
  assert.match(row('Prov/12/11').english, /leaveth a reproach in his strong holds\.$/);
});

test('the chapters that were missing or misfiled exist in both languages', () => {
  assert.ok(row('Ruth/3/1').english.startsWith('After she was returned to her mother in law'));
  assert.ok(row('Ruth/4/1').latin.startsWith('Ascendit ergo Booz'));
  assert.ok(row('Ruth/4/1').english.startsWith('Then Booz went up to the gate'));
  assert.ok(row('Judic/21/24').latin.startsWith('Filii quoque Israël reversi'));
  assert.ok(row('Prov/31/31').english.startsWith('Give her of the fruit of her hands'));
  assert.equal(rows.filter((r) => r.book === 'Ruth' && r.chapter === 3).length, 18);
});

test('no Latin text carries the source editing marks', () => {
  for (const r of rows) assert.ok(!/[[\]<>]/.test(r.latin), `${r.book} ${r.chapter}:${r.verse}: ${r.latin.slice(0, 40)}`);
  assert.ok(row('Ps/118/1').latin.startsWith('Alleluja. Aleph. Beati immaculati in via'));
  assert.ok(row('Cant/1/1').latin.startsWith('Sponsa. Osculetur me osculo oris sui'));
  assert.ok(row('Thren/1/1').latin.startsWith('Aleph. Quomodo sedet sola civitas'));
});

test('the three unnumbered passages are rows numbered 0 and leave verse 1 clean', () => {
  assert.equal(rows.filter((r) => r.verse === 0).length, 3);
  assert.equal(row('Eccli/1/0').title, 'Ecclesiasticus, Prologue');
  assert.ok(row('Eccli/1/0').latin.startsWith('Multorum nobis et magnorum per legem'));
  assert.ok(row('Eccli/1/0').english.startsWith('The knowledge of many and great things'));
  assert.equal(row('Eccli/1/1').latin, 'Omnis sapientia a Domino Deo est : et cum illo fuit semper, et est ante ævum.');
  assert.equal(row('Eccli/1/1').english, 'All wisdom is from the Lord God, and hath been always with him, and is before all time.');
  assert.equal(row('Thren/1/0').title, 'Lamentations, Preface');
  assert.match(row('Thren/1/0').english, /^And it came to pass, .* he said:$/);
  assert.equal(row('Bar/6/0').title, 'Baruch 6, Heading');
  assert.match(row('Bar/6/0').latin, /^Exemplar epistolæ .* a Deo\.$/);
  assert.match(row('Bar/6/0').english, /^A copy of the epistle .* commanded him by God\.$/);
  assert.ok(row('Bar/6/1').latin.startsWith('Propter peccata quæ peccastis'));
});

test('drToKey maps Douay numbers to the row that begins that verse', () => {
  assert.equal(drToKey('Ps', 115, 10), 'verse:Ps/115/1');
  assert.equal(drToKey('Gen', 1, 1), 'verse:Gen/1/1');
  assert.equal(drToKey('Ps', 147, 12), 'verse:Ps/147/1');
  assert.equal(drToKey('Judith', 4, 6), 'verse:Judith/4/7');
  assert.equal(drToKey('Is', 45, 24), 'verse:Is/45/23');
  assert.equal(drToKey('1Thess', 4, 17), 'verse:1Thess/4/18');
});

test('a source file altered by one character is refused', () => {
  const source = BIBLE_SOURCES[0];
  assert.throws(() => assertSourceBytes(source, Buffer.from('altered')), /not the pinned file/);
});

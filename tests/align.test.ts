/** §L.50.4 — whole matching words, or none. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { alignPhrase, lineWords, linkLine, parseWordPairs, type PhraseSelectionInput } from '../src/core/text/align.ts';

const small = parseWordPairs({
  source: 'test',
  la: {
    quaesumus: 'beseech:90 we:40', domine: 'lord:80', digne: 'worthily:90', mereamur: 'merit:60 may:30',
    dominus: 'lord:90', domini: 'lord:90', et: 'and:90', cum: 'with:80', spiritu: 'spirit:90', tuo: 'your:60',
    deus: 'god:95', terra: 'earth:90', sanctus: 'holy:95',
  },
});
const prayer = {
  latin: 'quæsumus, Dómine, ut digné mereámur.',
  english: 'we beseech You, O Lord, that we may worthily merit.',
};
type Block = { latin: string | null; english: string | null };
const lit = (block: Block, selection: PhraseSelectionInput) => {
  const r = alignPhrase(small, block, selection);
  return r && r.runs.map((x) => r.dstLine.slice(x.start, x.end));
};
const on = (block: Block, srcLang: 'latin' | 'english', words: string, idx = 0): PhraseSelectionInput => {
  const start = block[srcLang]!.split('\n')[idx].indexOf(words);
  assert.ok(start >= 0, words);
  return { srcLang, idx, start, end: start + words.length };
};

test('Latin to English, and English to Latin', () => {
  assert.deepEqual(lit(prayer, on(prayer, 'latin', 'quæsumus, Dómine')), ['beseech You, O Lord']);
  assert.deepEqual(lit(prayer, on(prayer, 'english', 'we beseech')), ['quæsumus']);
});

test('reversed endpoints are the same selection', () => {
  const s = on(prayer, 'latin', 'digné');
  assert.deepEqual(lit(prayer, { ...s, start: s.end, end: s.start }), ['worthily']);
});

test('nothing for a collapsed, outside or untranslated selection', () => {
  const s = on(prayer, 'latin', 'digné');
  assert.equal(lit(prayer, { ...s, end: s.start }), null);
  assert.equal(lit(prayer, { ...s, idx: 9 }), null);
  assert.equal(lit(prayer, { ...s, end: 999 }), null);
  assert.equal(lit(prayer, { ...s, start: -1 }), null);
  assert.equal(lit({ ...prayer, english: null }, s), null);
  assert.equal(lit({ ...prayer, latin: null }, s), null);
});

test('one character or part of a word matches the whole word (§L.50.4)', () => {
  const s = on(prayer, 'latin', 'quæsumus');
  assert.deepEqual(lit(prayer, { ...s, end: 1 }), ['beseech']);
  assert.deepEqual(lit(prayer, { ...s, end: 4 }), ['beseech']);
  assert.deepEqual(lit(prayer, s), ['beseech']);
});

test('the whole line matches the whole line; a part does not', () => {
  assert.deepEqual(lit(prayer, { srcLang: 'latin', idx: 0, start: 0, end: prayer.latin.length }), [prayer.english.slice(0, -1)]);
  assert.notDeepEqual(lit(prayer, on(prayer, 'latin', 'quæsumus')), [prayer.english.slice(0, -1)]);
});

test('a line of a longer text is matched with its own counterpart', () => {
  const block = { latin: 'quæsumus, Dómine.\nDeus, qui nobis.', english: 'we beseech You, O Lord.\nGod, who to us.' };
  assert.deepEqual(lit(block, on(block, 'latin', 'Deus', 1)), ['God']);
});

test('a word without a link matches nothing', () => {
  assert.equal(lit(prayer, on(prayer, 'latin', 'ut')), null);
});

test('equal numbers of a repeated word link in order', () => {
  const block = { latin: 'Sanctus, Sanctus, Sanctus Dóminus Deus', english: 'Holy, Holy, Holy, Lord God' };
  assert.deepEqual(linkLine(small, block.latin, block.english).toEnglish, [0, 1, 2, 3, 4]);
});

test('unequal numbers at nearly equal distance link nothing', () => {
  assert.deepEqual(linkLine(small, 'terra sanctus terra', 'x earth y').toEnglish, [-1, -1, -1]);
});

test('a possessive is its word', () => {
  const block = { latin: 'Dómini est terra', english: 'The Lord’s is the earth' };
  assert.deepEqual(lit(block, on(block, 'latin', 'Dómini')), ['Lord’s']);
});

test('double spaces and a leading mark do not shift the result', () => {
  const block = { latin: 'v. Dóminus  Deus et terra', english: '1:2 V.  The Lord  God and earth' };
  assert.deepEqual(lit(block, on(block, 'latin', 'Deus')), ['God']);
  assert.deepEqual(lit(block, on(block, 'english', 'Lord')), ['Dóminus']);
});

test('over 2,000 corpus lines every match is made of whole words, each linked once', () => {
  const pairs = parseWordPairs(JSON.parse(readFileSync('src/core/text/wordPairs.json', 'utf8')));
  const db = new DatabaseSync('assets/missal.db', { readOnly: true });
  const rows = db.prepare('select t.latin, t.english from text_blocks t where t.latin is not null and t.english is not null and t.rowid % 23 = 0').all() as { latin: string; english: string }[];
  db.close();
  let lines = 0;
  for (const { latin, english } of rows) {
    const la = latin.split('\n');
    const en = english.split('\n');
    for (let i = 0; i < Math.min(la.length, en.length) && lines < 2000; i++) {
      if (!lineWords(la[i]).length || !lineWords(en[i]).length || la[i].length > 600) continue;
      lines++;
      const block = { latin: la[i], english: en[i] };
      const links = linkLine(pairs, la[i], en[i]);
      const used = links.toEnglish.filter((j) => j >= 0);
      assert.equal(new Set(used).size, used.length);
      links.toEnglish.forEach((j, k) => { if (j >= 0) assert.equal(links.toLatin[j], k); });
      for (const srcLang of ['latin', 'english'] as const) {
        const src = lineWords(block[srcLang]);
        const dst = lineWords(block[srcLang === 'latin' ? 'english' : 'latin']);
        const starts = new Set(dst.map((w) => w.start));
        const ends = new Set(dst.map((w) => w.end));
        for (const length of [1, 3]) {
          for (let w = 0; w + length <= src.length; w++) {
            const r = alignPhrase(pairs, block, { srcLang, idx: 0, start: src[w].start, end: src[w + length - 1].end });
            for (const run of r?.runs ?? []) assert.ok(starts.has(run.start) && ends.has(run.end), la[i]);
          }
        }
      }
    }
  }
  assert.equal(lines, 2000);
});

/** §L.54.4 — the 300 words read by Claude, with the application's own table and corpus. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { parseWordPairs } from '../src/core/text/align.ts';
import { phraseHit, splitPhrases, type ReaderLang } from '../src/core/text/phrases.ts';

type Run = [number, number];
interface Item {
  id: string; node: string; line: number; source: ReaderLang;
  word: Run; phrase: Run; phraseOther: Run; strong: Run | null;
  wordText: string; phraseText: string; phraseOtherText: string; strongText: string | null;
  phraseVerdict: 'right' | 'wrong';
}
const sample = JSON.parse(readFileSync('tests/fixtures/phrase-matching-sample-v2.json', 'utf8')) as { items: Item[] };
const pairs = parseWordPairs(JSON.parse(readFileSync('src/core/text/wordPairs.json', 'utf8')));
const db = new DatabaseSync('assets/missal.db', { readOnly: true });
const textOf = db.prepare('select t.latin, t.english from text_blocks t join nodes n on n.id = t.node_id where n.key = ?');

test('the 300 words light exactly the phrases and counterparts that were read', () => {
  assert.equal(sample.items.length, 300);
  const run = (r: { start: number; end: number } | null) => (r ? [r.start, r.end] : null);
  for (const item of sample.items) {
    const block = textOf.get(item.node) as { latin: string; english: string };
    const latin = block.latin.split('\n')[item.line];
    const english = block.english.split('\n')[item.line];
    const hit = phraseHit(pairs, splitPhrases(pairs, latin, english), latin, english, item.source, item.line, item.word[0])!;
    assert.deepEqual(
      { word: run(hit.word), phrase: run(hit.phrase), other: run(hit.otherPhrase), strong: run(hit.otherWord) },
      { word: item.word, phrase: item.phrase, other: item.phraseOther, strong: item.strong ?? null }, item.id,
    );
    const own = item.source === 'latin' ? latin : english;
    const other = item.source === 'latin' ? english : latin;
    assert.equal(own.slice(...item.phrase), item.phraseText, item.id);
    assert.equal(other.slice(...item.phraseOther), item.phraseOtherText, item.id);
  }
});

test('no more than 9 of the 300 phrases were read as wrong', () => {
  assert.equal(sample.items.filter((i) => i.phraseVerdict === 'wrong').length, 4);
});

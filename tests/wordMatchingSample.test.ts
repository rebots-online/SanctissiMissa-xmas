/**
 * §L.50.4 — 420 fixed selections, each judged by reading both lines. A change of
 * the rule or the table changes a result here, and that result must be read and
 * judged again before the sample is updated.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { alignPhrase, parseWordPairs } from '../src/core/text/align.ts';

interface Item { id: string; node: string; line: number; source: 'latin' | 'english'; start: number; end: number; selected: string; lit: [number, number][]; litText: string[]; verdict: 'right' | 'wrong' | 'blank' }
const sample = JSON.parse(readFileSync('tests/fixtures/word-matching-sample.json', 'utf8')) as { database: string; items: Item[] };
const pairs = parseWordPairs(JSON.parse(readFileSync('src/core/text/wordPairs.json', 'utf8')));
const db = new DatabaseSync('assets/missal.db', { readOnly: true });
const textOf = db.prepare('select t.latin, t.english from text_blocks t join nodes n on n.id = t.node_id where n.key = ?');
const block = (key: string) => textOf.get(key) as { latin: string; english: string };

test('all 420 judged selections give the recorded words', () => {
  assert.equal(sample.items.length, 420);
  assert.equal(sample.database, pairs.source);
  for (const it of sample.items) {
    const b = block(it.node);
    assert.equal(b[it.source].split('\n')[it.line].slice(it.start, it.end), it.selected, it.id);
    const r = alignPhrase(pairs, b, { srcLang: it.source, idx: it.line, start: it.start, end: it.end });
    assert.deepEqual((r?.runs ?? []).map((x) => [x.start, x.end]), it.lit, `${it.id} ${it.selected}`);
    assert.deepEqual(r?.runs.map((x) => r.dstLine.slice(x.start, x.end)) ?? [], it.litText, it.id);
    assert.equal(it.verdict === 'blank', it.lit.length === 0, it.id);
  }
});

test('the judged totals are those recorded in CHECKLIST.md', () => {
  const totals: Record<string, Record<string, number>> = {};
  for (const { id, verdict } of sample.items) {
    const group = (totals[id.split('.')[0]] ??= { right: 0, wrong: 0, blank: 0 });
    group[verdict]++;
  }
  assert.deepEqual(totals, {
    L1: { right: 102, wrong: 2, blank: 46 }, L3: { right: 49, wrong: 4, blank: 7 },
    E1: { right: 61, wrong: 1, blank: 88 }, E3: { right: 44, wrong: 1, blank: 15 },
  });
});

test('the Introit of 24 December', () => {
  const b = block('section:Horas/Sancti/12-24#Introitus') ?? block('section:Sancti/12-24#Introitus');
  const lit = (line: number, word: string) => {
    const start = b.latin.split('\n')[line].indexOf(word);
    assert.ok(start >= 0, word);
    const r = alignPhrase(pairs, b, { srcLang: 'latin', idx: line, start, end: start + word.length });
    return r?.runs.map((x) => r.dstLine.slice(x.start, x.end)) ?? null;
  };
  assert.deepEqual(lit(1, 'ejus'), ['His']);
  assert.deepEqual(lit(1, 'véniet'), ['come']);
  assert.equal(lit(3, 'terrárum'), null);
  assert.equal(lit(3, 'univérsi'), null);
});

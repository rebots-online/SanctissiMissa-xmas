/** §L.50.4 — the generated word table belongs to the approved corpus. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWordPairs } from '../src/core/text/align.ts';

const raw = JSON.parse(readFileSync('src/core/text/wordPairs.json', 'utf8'));

test('the table was made from the corpus the build uses', () => {
  const approved = /[0-9a-f]{64}/.exec(readFileSync('scripts/sync-db.mjs', 'utf8'))?.[0];
  assert.equal(raw.source, approved);
});

test('its counts are the recorded ones, and no article is in it', () => {
  const { latin, english } = parseWordPairs(raw);
  let entries = 0;
  for (const scores of latin.values()) {
    entries += scores.size;
    for (const s of scores.values()) assert.ok(Number.isInteger(s) && s >= 20 && s <= 100);
  }
  assert.deepEqual([latin.size, english.size, entries], [19721, 7009, 27365]);
  for (const article of ['the', 'a', 'an']) assert.ok(!english.has(article));
});

test('the reader loads the table in a way browsers accept', () => {
  const src = readFileSync('src/core/text/align.ts', 'utf8');
  assert.match(src, /import\('\.\/wordPairs\.json'\)/, 'with a "type: json" attribute the bundler\'s script is refused and nothing lights up');
});

/** The release script accepts exactly the corpus that scripts/sync-db.mjs approves (§L.51.9). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('release.py names no corpus hash of its own', () => {
  const script = readFileSync('scripts/release.py', 'utf8');
  assert.equal(script.match(/'missal\.db'\) == approved_corpus\(\)/g)?.length, 2);
  assert.doesNotMatch(script, /'missal\.db'\) == '/);
});

test('sync-db.mjs names one approved corpus, in the form release.py reads', () => {
  const script = readFileSync('scripts/sync-db.mjs', 'utf8');
  assert.equal(script.match(/^const expected = '[0-9a-f]{64}';$/gm)?.length, 1);
});

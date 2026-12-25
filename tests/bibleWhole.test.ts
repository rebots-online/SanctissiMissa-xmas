/**
 * §L.51.9 — the check itself: it passes on the approved corpus and fails,
 * naming the place, when a verse is missing, swapped or a chapter is gone.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
// @ts-expect-error — plain JavaScript module without type declarations
import { verifyBible } from '../scripts/verify-bible.mjs';
// @ts-expect-error — plain JavaScript module without type declarations
import { BIBLE_SOURCES, assertSourceBytes } from '../scripts/bible-sources.mjs';

const DB = 'assets/missal.db';
const present = existsSync(DB);

test('the approved corpus passes', { skip: !present }, () => {
  const db = new DatabaseSync(DB, { readOnly: true });
  assert.deepEqual(verifyBible(db), { ok: true });
  db.close();
});

test('it fails on a deleted verse, swapped English and a deleted chapter', { skip: !present }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'bible-whole-'));
  const path = join(dir, 'missal.db');
  copyFileSync(DB, path);
  // the trials delete rows outright, as a faulty build would leave them
  const db = new DatabaseSync(path, { enableForeignKeyConstraints: false });
  const trial = (mutate: () => void, names: RegExp) => {
    db.exec('BEGIN');
    mutate();
    const verdict = verifyBible(db);
    db.exec('ROLLBACK');
    assert.equal(verdict.ok, false);
    assert.match(verdict.message, names);
  };
  const id = (key: string) => Number(db.prepare('SELECT id FROM nodes WHERE key = ?').get(key)!.id);
  try {
    trial(() => db.prepare('DELETE FROM nodes WHERE id = ?').run(id('verse:Ruth/3/1')), /Ruth 3:1\b/);
    trial(() => {
      const read = db.prepare('SELECT english FROM text_blocks WHERE node_id = ?');
      const write = db.prepare('UPDATE text_blocks SET english = ? WHERE node_id = ?');
      const [a, b] = [id('verse:Judic/21/23'), id('verse:Judic/21/24')];
      const [ea, eb] = [read.get(a)!.english, read.get(b)!.english];
      write.run(eb, a);
      write.run(ea, b);
    }, /Judic 21:23\b/);
    trial(() => db.exec("DELETE FROM nodes WHERE key LIKE 'verse:Prov/31/%'"), /Prov 31:1\b/);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('it fails on a source file altered by one character', () => {
  const source = BIBLE_SOURCES[0];
  const bytes = Buffer.from(readFileSync(source.path));
  assertSourceBytes(source, bytes);
  bytes[0] ^= 1;
  assert.throws(() => assertSourceBytes(source, bytes), new RegExp(source.path.split('/').pop()!.replace('.', '\\.')));
});

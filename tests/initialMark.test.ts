/** §L.50.2 — the source's "v." and "r." initial-letter marks are hidden; speaker marks are not. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { hasInitialMarks, stripInitialMarks } from '../src/core/text/initialMark.ts';

test('the lower-case mark goes, with or without a space after it', () => {
  assert.equal(stripInitialMarks('v. Exsultáte Deo'), 'Exsultáte Deo');
  assert.equal(stripInitialMarks('r. Per Dóminum'), 'Per Dóminum');
  assert.equal(stripInitialMarks('v.Per Ipsum'), 'Per Ipsum');
});

test('speaker marks, words and references stay', () => {
  for (const line of ['V. Glória Patri', 'R. Amen.', '℣. Dóminus vobíscum', 'Verbum caro', '(Matth. v. 8.)']) {
    assert.equal(stripInitialMarks(line), line);
  }
});

test('only Mass and Office texts carry the mark', () => {
  assert.ok(hasInitialMarks('section:Sancti/12-24#Introitus'));
  assert.ok(!hasInitialMarks('commentary:1'));
  assert.ok(!hasInitialMarks('bible:Matt/5'));
});

test('over the whole corpus only the marks change', () => {
  const db = new DatabaseSync('assets/missal.db', { readOnly: true });
  const count = { v: 0, r: 0 };
  let commentary = 0;
  for (const row of db.prepare('select n.key, t.latin, t.english from text_blocks t join nodes n on n.id = t.node_id').iterate() as Iterable<{ key: string; latin: string | null; english: string | null }>) {
    for (const text of [row.latin, row.english]) {
      if (!text) continue;
      const before = text.split('\n');
      if (!hasInitialMarks(row.key)) {
        commentary += before.filter((l) => /^\s*[vr]\./.test(l)).length;
        continue;
      }
      const after = stripInitialMarks(text).split('\n');
      assert.equal(after.length, before.length, row.key);
      before.forEach((line, i) => {
        if (line === after[i]) return;
        const mark = /^\s*([vr])\.\s*/.exec(line);
        assert.ok(mark, `${row.key} line ${i}: ${line}`);
        count[mark[1] as 'v' | 'r']++;
        assert.equal(after[i], line.slice(mark[0].length).trim() === '~' ? '' : line.slice(mark[0].length));
      });
    }
  }
  db.close();
  assert.deepEqual(count, { v: 8402, r: 7863 });
  assert.equal(commentary, 2, 'the two commentary lines are left alone');
});

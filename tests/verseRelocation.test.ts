/** §L.51.10 — saved verse references after the Bible repair. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relocateVerseAnchor, resolveVerseRef, type VerseRow } from '../src/core/data/verseRelocation.ts';
import { relocateAnnotations, type Annotation } from '../src/core/annotations/store.ts';
import { relocateAccompanimentAnchors } from '../src/core/accompaniment/store.ts';
import type { Accompaniment } from '../src/core/accompaniment/types.ts';

const ROWS: Record<string, VerseRow[]> = {
  Ruth: [
    { key: 'verse:Ruth/2/1', latin: 'Erat autem viro Elimelech consanguineus', english: 'Now her husband Elimelech had a kinsman' },
    { key: 'verse:Ruth/2/5', latin: 'Dixitque Booz juveni', english: 'And Booz said to the young man' },
    { key: 'verse:Ruth/4/1', latin: 'Ascendit ergo Booz ad portam', english: 'Then Booz went up to the gate, and sat there.' },
  ],
  Ps: [{ key: 'verse:Ps/147/1', latin: 'Alleluja. Lauda, Jerusalem, Dominum', english: 'Alleluia. Praise the Lord, O Jerusalem: praise thy God, O Sion.' }],
};
const db = { getBookVerses: (book: string) => ROWS[book] ?? [] };

test('moved, kept, unplaced and unverified', () => {
  assert.deepEqual(
    relocateVerseAnchor(db, { nodeKey: 'verse:Ruth/2/44', quote: 'Then Booz went up to the gate', lang: 'english' }),
    { nodeKey: 'verse:Ruth/4/1', status: 'moved' },
  );
  assert.equal(relocateVerseAnchor(db, { nodeKey: 'verse:Ruth/2/5', quote: 'Dixitque Booz', lang: 'latin' }).status, 'kept');
  assert.equal(relocateVerseAnchor(db, { nodeKey: 'verse:Ps/147/1', quote: 'Praise the Lord, O Jerusalem' }).status, 'kept');
  assert.deepEqual(relocateVerseAnchor(db, { nodeKey: 'verse:Ruth/2/50', quote: '' }), { nodeKey: 'verse:Ruth/2/1', status: 'unplaced' });
  assert.deepEqual(relocateVerseAnchor(db, { nodeKey: 'verse:Ruth/2/5', quote: 'words found nowhere' }), {
    nodeKey: 'verse:Ruth/2/5',
    status: 'unverified',
  });
  assert.equal(relocateVerseAnchor(db, { nodeKey: 'section:Ordo#x', quote: 'x' }).status, 'kept');
});

test('links to a verse or chapter that does not exist still open', () => {
  assert.equal(resolveVerseRef(db, 'Ruth/2/5'), 'Ruth/2/5');
  assert.equal(resolveVerseRef(db, 'Ruth/2/99'), 'Ruth/2');
  assert.equal(resolveVerseRef(db, 'Ruth/9/1'), 'Ruth/1');
  assert.equal(resolveVerseRef(db, 'Ruth'), 'Ruth');
});

const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  },
});

test('highlights: backup, fields per status, second run changes nothing', () => {
  const base = { note: '', color: 'gold', createdAt: '2026-01-01T00:00:00Z' } as const;
  const original = JSON.stringify([
    { ...base, id: 'a', nodeKey: 'verse:Ruth/2/44', quote: 'Then Booz went up', range: { lang: 'english', line: 43, start: 5, end: 22 } },
    { ...base, id: 'b', nodeKey: 'verse:Ruth/2/50', quote: '', range: { lang: 'english', line: 0, start: 0, end: 4 } },
    { ...base, id: 'c', nodeKey: 'bible:Ruth/2', quote: 'kinsman' },
  ]);
  store.set('sanctissimissa.annotations.v1', original);
  assert.equal(relocateAnnotations(db), 2);
  const [a, b, c] = JSON.parse(store.get('sanctissimissa.annotations.v1')!) as Annotation[];
  assert.equal(a.nodeKey, 'verse:Ruth/4/1');
  assert.equal(a.relocatedFrom, 'verse:Ruth/2/44');
  assert.equal(a.quoteAlt, 'Ascendit ergo Booz ad portam');
  assert.deepEqual(a.range, { lang: 'english', line: 0, start: 0, end: 17 });
  assert.equal(b.nodeKey, 'verse:Ruth/2/1');
  assert.equal(b.needsReview, true);
  assert.equal(b.range, undefined);
  assert.equal(c.nodeKey, 'bible:Ruth/2');
  assert.equal(store.get('sanctissimissa.annotations.v1.backup.bible-clementine-1'), original);
  const after = store.get('sanctissimissa.annotations.v1');
  assert.equal(relocateAnnotations(db), 0);
  assert.equal(store.get('sanctissimissa.annotations.v1'), after);
});

test('journal anchors: changed rows backed up and saved, second run changes nothing', () => {
  let entries = [
    { id: '1', quote: 'Then Booz went up to the gate', anchors: ['verse:Ruth/2/44', 'section:Ordo#x'] },
    { id: '2', quote: null, anchors: ['verse:Ruth/2/5'] },
  ] as unknown as Accompaniment[];
  const sidecar = {
    list: () => entries,
    save: (e: Partial<Accompaniment>) => {
      entries = entries.map((x) => (x.id === e.id ? (e as Accompaniment) : x));
      return e as Accompaniment;
    },
  };
  assert.equal(relocateAccompanimentAnchors(db, sidecar), 1);
  assert.deepEqual(entries[0].anchors, ['verse:Ruth/4/1', 'section:Ordo#x']);
  assert.match(store.get('sanctissimissa.sidecar.backup.bible-clementine-1')!, /verse:Ruth\/2\/44/);
  assert.equal(relocateAccompanimentAnchors(db, sidecar), 0);
});

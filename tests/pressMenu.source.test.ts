/** §L.46.5 — a long press opens our menu alone, and choosing an entry ends the selection. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const RULE = '[data-press-menu], .mass-context-menu, .ctx-menu > .sel, .ctx-menu button { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }';

test('our controls and menus are not selectable text', () => {
  assert.equal(read('styles.css').split('\n').filter((line) => line === RULE).length, 1);
});

test('every control with a long-press menu carries data-press-menu', () => {
  const source = read('ui/MapInteraction.tsx');
  const handlers = source.slice(source.indexOf('const handlers'), source.indexOf('const layers'));
  assert.match(handlers, /'data-press-menu': '',/);
  assert.match(source, /return \{ trigger, handlers, layers/);
});

for (const [file, layer] of [['ui/SectionReader.tsx', 'selection-menu'], ['ui/AnnotationIndex.tsx', 'annotation-menu']]) {
  test(`choosing an entry of ${layer} ends the selection`, () => {
    const source = read(file);
    const at = source.indexOf(`data-back-layer="${layer}"`);
    assert.ok(at > 0);
    const tag = source.slice(at, source.indexOf('className="sel"', at));
    assert.match(tag, /onClickCapture=\{\(e\) => \{[\s\S]*?closest\('button'\)\) window\.getSelection\(\)\?\.removeAllRanges\(\);/);
  });
}

test('the note box keeps its selection', () => {
  const source = read('ui/SectionReader.tsx');
  const at = source.indexOf('data-back-layer="note-box"');
  assert.doesNotMatch(source.slice(at, source.indexOf('className="sel"', at)), /onClickCapture/);
});

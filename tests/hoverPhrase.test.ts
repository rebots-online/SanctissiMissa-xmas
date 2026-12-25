/** §L.54.3 — what hovering, touching and selecting draw, in both layouts. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildSync } from 'esbuild';
import { alignPhrase, parseWordPairs } from '../src/core/text/align.ts';
import { belongsToSibling } from '../src/core/annotations/positions.ts';
import { MASS_EMBEDDED_RUBRICS } from '../src/core/liturgy/massRubricTranslations.ts';
import { hasInitialMarks } from '../src/core/text/initialMark.ts';
import {
  boxContent, holdLight, hoverLights, matchOfRange, phraseHit, phrasePieces, selectionLights, splitPhrases, type ReaderLang,
} from '../src/core/text/phrases.ts';

type Component = ComponentType<Record<string, unknown>>;
function load(entry: string): Record<string, Component> {
  const built = buildSync({
    entryPoints: [entry], bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic',
    packages: 'external', loader: { '.css': 'empty', '.svg': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.webp': 'dataurl' },
    define: { 'import.meta.env': '{}', 'import.meta.url': '"file:///"' }, logLevel: 'silent',
  });
  const mod = { exports: {} as Record<string, Component> };
  new Function('module', 'exports', 'require', built.outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url));
  return mod.exports;
}
const BilingualText = load('src/ui/BilingualText.tsx').default;
const { TranslationBox, MatchHeading } = load('src/ui/SectionReader.tsx');
const reader = readFileSync('src/ui/SectionReader.tsx', 'utf8');

const pairs = parseWordPairs(JSON.parse(readFileSync('src/core/text/wordPairs.json', 'utf8')));
const db = new DatabaseSync('assets/missal.db', { readOnly: true });
type Block = { key: string; latin: string; english: string };
const textOf = db.prepare('select n.key, t.latin, t.english from text_blocks t join nodes n on n.id = t.node_id where n.key = ?');
const introit = textOf.get('section:Horas/Sancti/12-24#Introitus') as Block;
const LINE = 1;
const [latin, english] = [introit.latin.split('\n')[LINE], introit.english.split('\n')[LINE]];
const phrases = splitPhrases(pairs, latin, english);

const hitOn = (word: string, lang: ReaderLang) => {
  const at = (lang === 'latin' ? latin : english).indexOf(word);
  assert.ok(at >= 0, word);
  return phraseHit(pairs, phrases, latin, english, lang, LINE, at)!;
};
const draw = (layout: string, props: Record<string, unknown> = {}, b: Block = introit) =>
  renderToStaticMarkup(createElement(BilingualText, {
    latin: b.latin, english: b.english, layout, initialMarks: hasInitialMarks(b.key), ...props,
  }));
const words = (html: string) => html.replace(/<[^>]*>/g, '');
const pieces = (html: string, className: string) =>
  [...html.matchAll(new RegExp(`<span class="${className}">([^<]*)</span>`, 'g'))].map((m) => m[1]);

for (const layout of ['columns', 'interleaved']) {
  test(`${layout}: a hovered word lights its phrase and the matching phrase, and the text stays the same`, () => {
    const hit = hitOn('véniet', 'latin');
    const html = draw(layout, { lights: hoverLights(hit, false) });
    assert.equal(words(html), words(draw(layout)));
    assert.ok(pieces(html, 'hover-word').includes('véniet'));
    assert.ok(hit.otherWord && pieces(html, 'hover-word').includes(english.slice(hit.otherWord.start, hit.otherWord.end)));
    const soft = [...pieces(html, 'hover-phrase'), ...pieces(html, 'hover-word')].join('').replace(/\s/g, '').length;
    const whole = [latin.slice(hit.phrase!.start, hit.phrase!.end), english.slice(hit.otherPhrase!.start, hit.otherPhrase!.end)]
      .join('').replace(/\s/g, '').length;
    assert.equal(soft, whole);
  });

  test(`${layout}: the line band gives way to a phrase, and stays without one`, () => {
    const echo = { echoLine: LINE };
    assert.match(draw(layout, echo), /xlate-echo/);
    assert.doesNotMatch(draw(layout, { ...echo, lights: hoverLights(hitOn('véniet', 'latin'), false) }), /xlate-echo/);
    const alone = phraseHit(null, null, latin, english, 'latin', LINE, latin.indexOf('véniet'))!;
    const html = draw(layout, { ...echo, lights: hoverLights(alone, false) });
    assert.match(html, /xlate-echo/);
    assert.deepEqual(pieces(html, 'hover-word'), ['véniet']);
  });

  test(`${layout}: a word under a saved highlight keeps the highlight and its colour`, () => {
    const start = latin.indexOf('véniet');
    const marks = [{ lang: 'latin', line: LINE, start, end: start + 15, color: 'yellow', annotationId: 'a1' }];
    const html = draw(layout, { marks, lights: hoverLights(hitOn('véniet', 'latin'), false) });
    assert.match(html, /<mark class="ann" data-ink="yellow" data-annotation="a1"><span class="hover-word">véniet<\/span>/);
    assert.equal(words(html), words(draw(layout)));
  });

  test(`${layout}: a touch draws nothing on the touched line`, () => {
    const hit = hitOn('véniet', 'latin');
    const html = draw(layout, { lights: hoverLights(hit, true) });
    assert.ok(!pieces(html, 'hover-word').includes('véniet'));
    const lit = [...pieces(html, 'hover-phrase'), ...pieces(html, 'hover-word')];
    assert.ok(lit.length > 0);
    for (const piece of lit) assert.ok(english.includes(piece), piece);
  });

  test(`${layout}: a selection lights only the other side, softly, under its matching words`, () => {
    const start = latin.indexOf('véniet');
    const range = { start, end: start + 'véniet'.length };
    const echo = alignPhrase(pairs, introit, { srcLang: 'latin', idx: LINE, ...range })!;
    const match = matchOfRange(pairs, phrases, latin, english, 'latin', range)!;
    const html = draw(layout, {
      selectionEcho: { lang: echo.dstLang, line: LINE, runs: echo.runs },
      lights: selectionLights(match, 'latin', LINE),
    });
    assert.deepEqual(pieces(html, 'hover-word'), []);
    for (const piece of pieces(html, 'hover-phrase')) assert.ok(english.includes(piece), piece);
    assert.match(html, /<mark class="selection-echo"><span class="hover-phrase">/);
    assert.equal(words(html), words(draw(layout)));
  });

  test(`${layout}: the line being read aloud has no hover, the other language may`, () => {
    const start = english.indexOf('Lord');
    const html = draw(layout, {
      karaokeWord: { line: LINE, start, end: start + 4 },
      lights: hoverLights(hitOn('véniet', 'latin'), false),
    });
    assert.match(html, /karaoke-word active[^>]*>Lord</);
    const lit = [...pieces(html, 'hover-phrase'), ...pieces(html, 'hover-word')];
    assert.ok(lit.includes('véniet'));
    for (const piece of lit) assert.ok(latin.includes(piece), piece);
  });
}

test('a press takes the light away but leaves the hovered line cut as it was, so a selection can start', () => {
  const [own] = hoverLights(hitOn('véniet', 'latin'), false);
  const lit = draw('columns', { lights: [own], echoLine: LINE });
  const quiet = draw('columns', { lights: [holdLight(own)], echoLine: LINE });
  assert.doesNotMatch(quiet, /hover-/);
  assert.match(quiet, /xlate-echo/);
  const shape = (html: string) => html.replace(/ class="[^"]*"/g, '');
  assert.equal(shape(quiet), shape(lit));
});

test('a rubric inside a lit phrase keeps its class', () => {
  const rubric = MASS_EMBEDDED_RUBRICS.map((r) => r.latin).find((r) => /^\([^()]+\)$/.test(r));
  assert.ok(rubric);
  const line = `Pater ${rubric} noster`;
  const html = draw('columns', {
    lights: [{ lang: 'latin', line: 0, phrase: { start: 0, end: line.length }, words: [{ start: 0, end: 5 }] }],
  }, { key: 'x', latin: line, english: 'Our Father' });
  assert.ok(html.includes(`<span class="rubric-text inline-rubric"><span class="hover-phrase">${rubric}</span></span>`), html);
});

test('the box says what is lit: "nostro" shows its phrase and never "lord"', () => {
  const [la, en] = ['cum ángelis in cælo nostro', 'with the angels in our heaven'];
  const split = splitPhrases(pairs, la, en);
  const hit = phraseHit(pairs, split, la, en, 'latin', 0, la.indexOf('nostro'))!;
  const box = boxContent(hit, la, en, false)!;
  const html = renderToStaticMarkup(createElement(TranslationBox, { ...box }));
  assert.match(html, /^<b lang="la">nostro<\/b><span class="xlate-callout-line" lang="en">/);
  assert.equal(words(html), `nostro${en.slice(hit.otherPhrase!.start, hit.otherPhrase!.end)}`);
  assert.doesNotMatch(html, /lord/i);
});

test('while the comparison is open there is no box, and the phrase stays lit', () => {
  const hit = hitOn('véniet', 'latin');
  assert.ok(boxContent(hit, latin, english, false));
  assert.equal(boxContent(hit, latin, english, true), null);
  assert.equal(hoverLights(hit, false).length, 2);
  assert.match(reader, /boxContent\(hit, litLatin, litEnglish, suppressCallout\)/);
  assert.match(readFileSync('src/ui/MassReferenceView.tsx', 'utf8'), /suppressCallout=\{calloutAnchor !== null\}/);
});

test('without a phrase there is no box', () => {
  const alone = phraseHit(null, null, latin, english, 'latin', LINE, latin.indexOf('véniet'));
  assert.equal(boxContent(alone, latin, english, false), null);
});

test('the menu has the second heading for a word and a selection within one line, none across lines', () => {
  const range = { start: latin.indexOf('véniet'), end: latin.indexOf('véniet') + 6 };
  const match = matchOfRange(pairs, phrases, latin, english, 'latin', range)!;
  const html = renderToStaticMarkup(createElement(MatchHeading, {
    lang: 'english', pieces: phrasePieces(english, match.phrase, match.words),
  }));
  assert.match(html, /^<div class="sel sel-match" lang="en">/);
  assert.match(html, /<b>[^<]+<\/b>/);
  // Both a word and a selection reach the menu as a range within one line; across lines there is none.
  assert.match(reader, /match: section && range \? matchFor\(section, range\) : undefined/);
  assert.match(reader, /\{menu\.match && <MatchHeading/);
});

test('sections that share one key are kept apart: what is lit belongs to the section under the pointer', () => {
  // The Office draws the five antiphons of Lauds as five sections of one source.
  for (const state of ['echo', 'held']) assert.ok(reader.includes(`${state}?.section === s.anchor`), state);
  assert.ok(reader.includes('litSection === s.anchor'));
  assert.ok(!/(?:echo|held|hoverAt|selected)\??\.nodeKey/.test(reader));
  assert.ok(reader.includes('!belongsToSibling(sections, s, a.range, a.quote)'));
});

test('a saved highlight shows only on the antiphon it was made on', () => {
  const key = 'section:Horas/Sancti/12-24#Ant Laudes';
  const antiphon = (n: number, latin: string) => ({ anchor: `${key}#${n}`, nodeKey: key, latin, english: '' });
  const all = [antiphon(1, 'Ant. Judǽa et Jerúsalem'), antiphon(3, 'Ant. Hódie sciétis quia'), antiphon(5, 'Ant. Hódie sciétis quia')];
  const at = all[1].latin.indexOf('sciétis');
  const range = { lang: 'latin' as const, line: 0, start: at, end: at + 7 };
  const shown = (quote: string, r: typeof range | undefined) => all.filter((s) => !belongsToSibling(all, s, r, quote)).map((s) => s.anchor.slice(-1));
  assert.deepEqual(shown('sciétis', range), ['3', '5'], 'the same antiphon said again shows it again');
  assert.deepEqual(shown('nusquam', range), ['1', '3', '5'], 'words found nowhere hide nothing');
  assert.deepEqual(shown('sciétis', undefined), ['1', '3', '5'], 'without a position the words decide, as before');
  assert.equal(belongsToSibling([{ ...all[0], nodeKey: 'other' }, all[1]], { ...all[0], nodeKey: 'other' }, range, 'sciétis'), false);
});

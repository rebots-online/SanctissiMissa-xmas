/** §L.50.2, §L.50.3, §L.50.5 — what the reader draws, in both layouts. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildSync } from 'esbuild';
import { alignPhrase, parseWordPairs } from '../src/core/text/align.ts';
import { hasInitialMarks } from '../src/core/text/initialMark.ts';
import { nearestOccurrence, storedPosition } from '../src/core/annotations/positions.ts';
import { tokenizeEnglishLines } from '../src/core/tts/wordTiming.ts';

const built = buildSync({
  entryPoints: ['src/ui/BilingualText.tsx'], bundle: true, write: false, format: 'cjs', platform: 'node',
  jsx: 'automatic', packages: 'external', loader: { '.css': 'empty', '.svg': 'dataurl', '.png': 'dataurl' },
});
const mod = { exports: {} as { default: ComponentType<Record<string, unknown>> } };
new Function('module', 'exports', 'require', built.outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url));
const BilingualText = mod.exports.default;

const db = new DatabaseSync('assets/missal.db', { readOnly: true });
const textOf = db.prepare('select n.key, t.latin, t.english from text_blocks t join nodes n on n.id = t.node_id where n.key = ?');
type Block = { key: string; latin: string; english: string };
const introit = textOf.get('section:Horas/Sancti/12-24#Introitus') as Block;
/** A chapter as the Scripture reader puts it together: one line per verse, "chapter:verse " first. */
function chapter(book: string, n: number): Block {
  const rows = db.prepare(`select n.key, t.latin, t.english from text_blocks t join nodes n on n.id = t.node_id
    where n.key glob ?`).all(`verse:${book}/${n}/*`) as unknown as Block[];
  assert.ok(rows.length > 10, `${book} ${n}`);
  const verse = (key: string) => Number(key.split('/').pop());
  rows.sort((x, y) => verse(x.key) - verse(y.key));
  const join = (lang: 'latin' | 'english') => rows.map((r) => `${n}:${verse(r.key)} ${r[lang] ?? ''}`.trimEnd()).join('\n');
  return { key: `bible:${book}/${n}`, latin: join('latin'), english: join('english') };
}
const pairs = parseWordPairs(JSON.parse(readFileSync('src/core/text/wordPairs.json', 'utf8')));

const unescape = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const draw = (b: Block, layout: 'columns' | 'interleaved', props: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(BilingualText, { latin: b.latin, english: b.english, layout, initialMarks: hasInitialMarks(b.key), ...props }));

interface Drawn { lang: 'latin' | 'english'; line: number; text: string; hidden: number; body: number }
/** Every drawn line with the text the browser measures and its position attributes. */
function drawnLines(html: string, layout: 'columns' | 'interleaved'): Drawn[] {
  const out: Drawn[] = [];
  const englishFrom = html.indexOf('<div class="english"');
  for (const m of html.matchAll(/<span([^>]*\bdata-line="(\d+)"[^>]*)>/g)) {
    let depth = 1;
    let at = m.index + m[0].length;
    const from = at;
    for (const tag of html.slice(from).matchAll(/<(\/?)span\b[^>]*>/g)) {
      depth += tag[1] ? -1 : 1;
      if (!depth) { at = from + tag.index; break; }
    }
    const attr = (name: string) => Number(new RegExp(`data-${name}="(\\d+)"`).exec(m[1])?.[1] ?? 0);
    const english = layout === 'columns' ? m.index > englishFrom : /data-lang="en"/.test(m[1]);
    out.push({
      lang: english ? 'english' : 'latin', line: Number(m[2]), hidden: attr('hidden'), body: attr('body'),
      text: unescape(html.slice(from, at).replace(/<[^>]*>/g, '')),
    });
  }
  return out;
}

for (const layout of ['columns', 'interleaved'] as const) {
  test(`${layout}: the Introit shows no "v.", and its first word is stored at 3`, () => {
    const lines = drawnLines(draw(introit, layout), layout);
    assert.ok(lines.length >= 8);
    for (const l of lines) assert.doesNotMatch(l.text, /^\s*[vr]\./);
    const first = lines.find((l) => l.lang === 'latin' && l.line === 1)!;
    assert.match(first.text, /^Hódie/);
    assert.equal(storedPosition(0, first.hidden, first.body), 3);
    assert.equal(introit.latin.split('\n')[1].slice(3, 8), 'Hódie');
  });

  test(`${layout}: every drawn word gives its stored position, in Mass, Office, Psalms and Scripture`, () => {
    const some = db.prepare(`select n.key, t.latin, t.english from text_blocks t join nodes n on n.id = t.node_id
      where t.latin is not null and t.english is not null and n.key like ? order by n.key limit 40 offset 60`);
    let words = 0;
    let verses = 0;
    const blocks = ['section:Sancti/%', 'section:Horas/Tempora/%', 'section:Psalterium/Psalmorum/Psalm%']
      .map((like) => some.all(like) as unknown as Block[]);
    for (const list of [...blocks, [chapter('Gen', 1), chapter('Ruth', 2)]]) {
      for (const b of list) {
        for (const l of drawnLines(draw(b, layout), layout)) {
          const stored = b[l.lang].split('\n')[l.line];
          const number = /^\d+:(\d+)\s/.exec(stored);
          const shownNumber = number && !(layout === 'interleaved' && l.lang === 'english') ? number[1].length + 1 : 0;
          if (number) verses++;
          for (const w of l.text.matchAll(/[\p{L}\p{M}]+/gu)) {
            if (w.index < shownNumber) continue;
            const at = storedPosition(w.index, l.hidden, l.body);
            assert.equal(stored.slice(at, at + w[0].length), w[0], `${b.key} line ${l.line}`);
            words++;
          }
        }
      }
    }
    assert.ok(words > 5000 && verses > 100, `${words} words, ${verses} verses`);
  });

  test(`${layout}: a highlight that began on the hidden mark is still drawn`, () => {
    const html = draw(introit, layout, { marks: [{ lang: 'latin', line: 1, start: 0, end: 8, color: 'yellow' }] });
    assert.match(html, /<mark class="ann"[^>]*>Hódie<\/mark>/);
  });

  test(`${layout}: the echo marks only the matching words, and no highlight under it`, () => {
    const line = introit.latin.split('\n')[1];
    const start = line.indexOf('ejus');
    const r = alignPhrase(pairs, introit, { srcLang: 'latin', idx: 1, start, end: start + 4 })!;
    const html = draw(introit, layout, {
      selectionEcho: { lang: r.dstLang, line: 1, runs: r.runs },
      marks: [{ lang: 'english', line: 1, start: 3, end: 40, color: 'yellow' }],
    });
    assert.deepEqual([...html.matchAll(/<mark class="selection-echo">([^<]*)<\/mark>/g)].map((m) => m[1]), ['His']);
    assert.doesNotMatch(html, /class="ann"/);
  });

  test(`${layout}: on the line being read aloud only the spoken word is marked (§L.45.9)`, () => {
    const start = introit.english.split('\n')[1].indexOf('day');
    const html = draw(introit, layout, {
      karaokeWord: { line: 1, start, end: start + 3 },
      selectionEcho: { lang: 'english', line: 1, runs: [{ start: 3, end: 7 }] },
    });
    assert.match(html, /<mark class="karaoke-word active"[^>]*>day<\/mark>/);
    assert.doesNotMatch(html, /selection-echo/);
  });

  test(`${layout}: lines that hold only a mark are not drawn`, () => {
    const b = { key: 'section:x', latin: 'v. ~\nr. Amen', english: 'v. ~\nr. Amen' };
    assert.deepEqual(drawnLines(draw(b, layout), layout).map((l) => l.text.trim()), ['Amen', 'Amen']);
  });
}

test('a saved Scripture range moves to its own words on the same line', () => {
  assert.equal(nearestOccurrence('98:7 Dóminus et Dóminus', 'Dóminus', 2), 5);
  assert.equal(nearestOccurrence('98:7 Dóminus et Dóminus', 'Dóminus', 15), 16);
  assert.equal(nearestOccurrence('98:7 Dóminus', 'Deus', 5), null);
  assert.equal(nearestOccurrence(undefined, 'Deus', 5), null);
});

test('the reader works out the other side afresh and saves only the matching words (§L.50.5)', () => {
  const src = readFileSync('src/ui/SectionReader.tsx', 'utf8');
  assert.doesNotMatch(src, /rangeAlt:/, 'one range cannot hold several runs, so it is no longer written');
  assert.doesNotMatch(src, /a\.rangeAlt/, 'nor drawn');
  assert.equal(src.match(/quoteAlt: matchingText\(/g)?.length, 3, 'highlight, Save annotation and the companion');
  assert.match(src, /isWholeLine\(a\.quoteAlt\) && !isWholeLine\(a\.quote\)/);
});

test('the first spoken word of the Introit is its first real word', () => {
  const words = tokenizeEnglishLines(introit.english, 1, hasInitialMarks(introit.key)).map((w) => w.text);
  assert.equal(words[0].toLowerCase(), 'this');
  assert.ok(!words.includes('v'));
});

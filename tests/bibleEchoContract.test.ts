import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { alignPhrase, parseWordPairs, type PhraseSelectionInput } from '../src/core/text/align.ts';

const pairs = parseWordPairs(JSON.parse(readFileSync('src/core/text/wordPairs.json', 'utf-8')));
const block = {
  latin: '1:1 In princípio erat Verbum, et Verbum erat apud Deum, et Deus erat Verbum.',
  english: '1:1 In the beginning was the Word, and the Word was with God, and the Word was God.',
};
const select = (srcLang: 'latin' | 'english', words: string, nth = 0): PhraseSelectionInput => {
  let start = -1;
  for (let i = 0; i <= nth; i++) start = block[srcLang].indexOf(words, start + 1);
  assert.ok(start >= 0, words);
  return { srcLang, idx: 0, start, end: start + words.length };
};
const lit = (selection: PhraseSelectionInput) => {
  const r = alignPhrase(pairs, block, selection);
  return r?.runs.map((x) => r.dstLine.slice(x.start, x.end)) ?? null;
};

describe('BS.1R2 Bible Echo Contract', () => {
  describe('Source contract tests', () => {
    it('align.ts has exactly one PhraseAlignment interface', () => {
      const alignTs = readFileSync('src/core/text/align.ts', 'utf-8');
      const matches = alignTs.match(/interface PhraseAlignment/g);
      assert.strictEqual(matches?.length, 1, 'Must have exactly one PhraseAlignment interface declaration');
    });

    it('align.ts has at most one PhraseSelectionInput interface', () => {
      const alignTs = readFileSync('src/core/text/align.ts', 'utf-8');
      const matches = alignTs.match(/interface PhraseSelectionInput/g);
      assert.ok((matches?.length ?? 0) <= 1, 'Must have at most one PhraseSelectionInput interface declaration');
    });

    it('SectionReader.tsx imports SelectionEcho from BilingualText.tsx', () => {
      const src = readFileSync('src/ui/SectionReader.tsx', 'utf-8');
      assert.ok(src.includes('SelectionEcho') && src.includes("from './BilingualText.tsx';"),
        'SectionReader must import SelectionEcho type from BilingualText.tsx');
    });

    it('SectionReader.tsx declares livePhraseEcho typed as SelectionEcho | null', () => {
      const src = readFileSync('src/ui/SectionReader.tsx', 'utf-8');
      assert.ok(src.includes('const [livePhraseEcho, setLivePhraseEcho] = useState<SelectionEcho | null>(null);'),
        'SectionReader must declare livePhraseEcho state with correct type');
    });

    it('SectionReader.tsx passes every matching run to the other language (§L.50.4)', () => {
      const src = readFileSync('src/ui/SectionReader.tsx', 'utf-8');
      assert.match(src, /setLivePhraseEcho\(aligned && \{ lang: aligned\.dstLang, line: src\.line, runs: aligned\.runs \}\)/,
        'the reciprocal words must be set via livePhraseEcho, not only echoVerse');
    });

    it('SectionReader.tsx has selectionEcho rendering in both panes (count >= 2)', () => {
      const src = readFileSync('src/ui/SectionReader.tsx', 'utf-8');
      // The aligned phrase range must reach BOTH panes: the interleaved
      // renderer once, and each column renderer under its own language guard.
      const passes = src.match(/selectionEcho=\{/g) ?? [];
      assert.ok(passes.length >= 3,
        `SectionReader must pass selectionEcho to the interleaved renderer and both columns (found ${passes.length})`);
      assert.ok(/selectionEcho\?\.lang === 'latin'/.test(src) && /selectionEcho\?\.lang === 'english'/.test(src)
        || /sectionEcho\?\.lang === 'latin'/.test(src) && /sectionEcho\?\.lang === 'english'/.test(src),
        'each column must receive only its own language\'s echo');
    });

    it('SectionReader.tsx does NOT have renderWithSelectionEcho local workaround', () => {
      const src = readFileSync('src/ui/SectionReader.tsx', 'utf-8');
      assert.ok(!src.includes('renderWithSelectionEcho'),
        'SectionReader must not have renderWithSelectionEcho function (use shared renderer)');
    });

    it('SectionReader.tsx does NOT have direct <mark className="selection-echo"> workaround', () => {
      const src = readFileSync('src/ui/SectionReader.tsx', 'utf-8');
      assert.ok(!src.includes('<mark className="selection-echo">') && !src.includes('<mark class="selection-echo">'),
        'SectionReader must not have direct selection-echo mark elements (use shared renderer)');
    });
  });

  // §L.50.4 replaced the proportional range by whole matching words from the
  // generated table; these keep the older cases, on a real verse.
  describe('Matching words of a verse', () => {
    it('stay inside the other line, on the counterpart language', () => {
      for (const lang of ['latin', 'english'] as const) {
        const r = alignPhrase(pairs, block, select(lang, lang === 'latin' ? 'princípio' : 'beginning'));
        assert.ok(r);
        assert.equal(r.dstLang, lang === 'latin' ? 'english' : 'latin');
        assert.equal(r.dstLine, block[r.dstLang]);
        for (const run of r.runs) assert.ok(run.start >= 0 && run.start < run.end && run.end <= r.dstLine.length);
      }
    });

    it('Latin to English and back', () => {
      assert.deepEqual(lit(select('latin', 'princípio')), ['beginning']);
      assert.deepEqual(lit(select('english', 'beginning')), ['princípio']);
    });

    it('a selection dragged backwards is the same selection', () => {
      const s = select('latin', 'In princípio');
      assert.deepEqual(lit({ ...s, start: s.end, end: s.start }), lit(s));
    });

    it('a longer selection never matches less; a part never matches the whole line', () => {
      const size = (s: PhraseSelectionInput) => (lit(s) ?? []).join('').length;
      assert.ok(size(select('latin', 'In princípio erat')) >= size(select('latin', 'princípio')));
      assert.ok(size(select('latin', 'In princípio erat')) < block.english.length * 0.8);
    });

    it('the whole line matches the whole line, without its verse number', () => {
      assert.deepEqual(lit({ srcLang: 'latin', idx: 0, start: 0, end: block.latin.length }), [block.english.slice(4, -1)]);
    });

    it('one character or part of a word matches the whole word', () => {
      const s = select('latin', 'princípio');
      assert.deepEqual(lit({ ...s, end: s.start + 1 }), ['beginning']);
      assert.deepEqual(lit({ ...s, start: s.start + 2, end: s.start + 5 }), ['beginning']);
    });

    it('a repeated word matches its own occurrence', () => {
      const places = [0, 1, 2].map((n) => alignPhrase(pairs, block, select('latin', 'Verbum', n))?.runs[0]?.start);
      const found = places.filter((p) => p !== undefined);
      assert.equal(new Set(found).size, found.length);
    });
  });
});

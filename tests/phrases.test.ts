/** §L.54.2 — the phrases of a line, and what a word in it answers to. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { lineWords, linkLine, parseWordPairs } from '../src/core/text/align.ts';
import {
  matchOfRange, phraseHit, phrasePieces, phraseSteps, splitPhrases, verbForms, type PhrasePair,
} from '../src/core/text/phrases.ts';

const fixture = (name: string) => readFileSync(`tests/fixtures/${name}`, 'utf8');
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const trial = parseWordPairs({ source: 'trial', la: JSON.parse(fixture('wordPairs-trial.json')) });
const pairs = parseWordPairs(JSON.parse(readFileSync('src/core/text/wordPairs.json', 'utf8')));

/** 2,000 line pairs spread evenly over the corpus. */
const corpusLines = (() => {
  const db = new DatabaseSync('assets/missal.db', { readOnly: true });
  const rows = db.prepare(`select latin, english from text_blocks
    where latin is not null and english is not null order by node_id`).all() as { latin: string; english: string }[];
  const all = rows.flatMap((r) => {
    const english = r.english.split('\n');
    return r.latin.split('\n').map((latin, i) => [latin, english[i] ?? '']);
  }).filter(([l, e]) => l.length < 1500 && lineWords(l).length > 0 && lineWords(e).length > 0);
  const step = all.length / 2000;
  return Array.from({ length: 2000 }, (_, i) => all[Math.floor(i * step)]);
})();

test('the fixtures are the signed ones', () => {
  assert.equal(sha(fixture('phrase-matching-sample.json')), '758e60c4734cbd89dd7cff26dde4a96edf976a7b4580e72d465a574ef0c66bc2');
  assert.equal(sha(fixture('expected-phrases.json')), 'f56c8d7bd2c76ce7c403ac211871e3207404f52fc74363bddb360f6909a9a837');
  assert.equal(sha(fixture('wordPairs-trial.json')), '501aa7393ec24a212604cdc97aaadd031ef80919d09a225092ad1654bae85441');
});

test('over 2,000 corpus lines every word is in exactly one phrase, in order, and none is empty', () => {
  for (const [latin, english] of corpusLines) {
    const phrases = splitPhrases(pairs, latin, english);
    assert.ok(phrases.length > 0, latin);
    for (const [lang, line] of [['latin', latin], ['english', english]] as const) {
      const words = lineWords(line);
      let next = 0;
      for (const p of phrases) {
        const inside = words.filter((w) => w.start >= p[lang].start && w.end <= p[lang].end);
        assert.ok(inside.length > 0, `empty phrase: ${line}`);
        assert.equal(inside[0], words[next], line);
        assert.equal(p[lang].start, inside[0].start);
        assert.equal(p[lang].end, inside.at(-1)!.end);
        next += inside.length;
      }
      assert.equal(next, words.length, line);
    }
  }
});

test('worked out in slices the phrases are the same', () => {
  for (const [latin, english] of corpusLines.filter((_, i) => i % 40 === 0)) {
    const steps = phraseSteps(pairs, latin, english);
    let slices = 0;
    let result: PhrasePair[] | null = null;
    while (!result) {
      const step = steps.next();
      if (step.done) result = step.value;
      else slices++;
    }
    assert.equal(slices, lineWords(latin).length);
    assert.deepEqual(result, splitPhrases(pairs, latin, english));
  }
});

test('an empty side gives no phrases, and a missing table gives the word alone', () => {
  assert.deepEqual(splitPhrases(pairs, '', 'Amen.'), []);
  assert.deepEqual(splitPhrases(pairs, 'Amen.', ''), []);
  const alone = { lang: 'latin', line: 4, word: { start: 0, end: 4 }, phrase: null, otherPhrase: null, otherWord: null };
  assert.deepEqual(phraseHit(null, null, 'Erat autem', 'Now was', 'latin', 4, 1), alone);
  assert.deepEqual(phraseHit(pairs, [], 'Erat autem', 'Now was', 'latin', 4, 1), alone);
  assert.deepEqual(phraseHit(pairs, null, 'Erat autem', null, 'latin', 4, 1), alone);
  assert.equal(phraseHit(pairs, null, 'Erat autem', null, 'latin', 4, 4), null, 'no word stands between two words');
});

test('a link that points outside the matching phrase is not returned', () => {
  let outside = 0;
  for (const [latin, english] of corpusLines) {
    const phrases = splitPhrases(pairs, latin, english);
    const links = linkLine(pairs, latin, english);
    links.latin.forEach((w, i) => {
      const hit = phraseHit(pairs, phrases, latin, english, 'latin', 0, w.start)!;
      const linked = links.english[links.toEnglish[i]];
      if (!linked) return assert.equal(hit.otherWord, null);
      const inside = linked.start >= hit.otherPhrase!.start && linked.end <= hit.otherPhrase!.end;
      if (!inside) outside++;
      assert.deepEqual(hit.otherWord, inside ? { start: linked.start, end: linked.end } : null);
    });
  }
  assert.ok(outside > 0, 'the case occurs in these lines');
});

test('the lines of the preview give its phrases, with the table they were made from', () => {
  type Line = { latin: string; english: string; phrases: [string, string][] };
  const expected = JSON.parse(fixture('expected-phrases.json')) as Record<string, Record<string, Line>>;
  const lines = Object.values(expected).flatMap((group) => Object.values(group));
  assert.equal(lines.length, 8);
  for (const l of lines) {
    const got = splitPhrases(trial, l.latin, l.english)
      .map((p) => [l.latin.slice(p.latin.start, p.latin.end), l.english.slice(p.english.start, p.english.end)]);
    assert.deepEqual(got, l.phrases);
  }
});

test('verbs are derived from the table', () => {
  const verbs = verbForms(trial);
  assert.equal(verbs.english.size, 1129);
  assert.equal(verbs.latin.size, 5331);
});

test('a selection takes in every phrase it touches, joined', () => {
  const latin = 'Erat autem viro Elimelech consanguineus, homo potens, et magnarum opum, nomine Booz.';
  const english = 'Now her husband Elimelech had a kinsman, a powerful man, and very rich, whose name was Booz.';
  const phrases = splitPhrases(trial, latin, english);
  const start = latin.indexOf('consanguineus');
  const match = matchOfRange(trial, phrases, latin, english, 'latin', { start, end: latin.indexOf(' potens') })!;
  assert.equal(english.slice(match.phrase.start, match.phrase.end), 'Now her husband Elimelech had a kinsman, a powerful man');
});

test('a long phrase is shown cut at words, with its counterpart kept', () => {
  const line = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ');
  const whole = { start: 0, end: line.length };
  const text = (strong: { start: number; end: number }[]) => phrasePieces(line, whole, strong).map((p) => p.text).join('');
  const early = text([]);
  assert.match(early, /^word0 .*word\d+…$/);
  assert.ok(early.length <= 161);
  const at = line.indexOf('word50');
  const strong = { start: at, end: at + 6 };
  const late = phrasePieces(line, whole, [strong]);
  assert.deepEqual(late.filter((p) => p.strong).map((p) => p.text), ['word50']);
  const before = late.slice(0, late.findIndex((p) => p.strong)).map((p) => p.text).join('');
  assert.match(before, /^…word\d+ /);
  assert.ok(before.length >= 41, 'at least 40 characters stand before the counterpart');
});

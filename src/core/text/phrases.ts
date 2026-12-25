/**
 * §L.54.2 — the matching phrases of one line and its partner. Both lines are
 * cut, in order, into the same number of phrases; phrase k of one belongs to
 * phrase k of the other. All positions count characters of the stored line.
 */
import { linkLine, lineWords, type LineLinks, type LineWord, type TextRun, type WordPairs } from './align.ts';

export type ReaderLang = 'latin' | 'english';

export interface PhrasePair {
  latin: TextRun;
  english: TextRun;
}

export interface PhraseHit {
  lang: ReaderLang;
  line: number;
  word: TextRun;
  phrase: TextRun | null;
  otherPhrase: TextRun | null;
  /** The counterpart word, only when it lies inside the matching phrase. */
  otherWord: TextRun | null;
}

const set = (words: string) => new Set(words.split(' '));
const ARTICLES = set('the a an');
const SMALL_LATIN = set('a ab ac ad ante apud atque aut contra cum de e et ex in inter ne nec neque non o per post pro propter quae quam quem qui quia quod sed sine sub super ut vel');
const SMALL_ENGLISH = set('a an and as at be but by for from her his in into is its my no nor not o of on or our shall that the their thy to unto upon was were who whom whose which will with your');
const BREAK = /[.,;:!?*†()[\]—]/;

const MAX_LATIN = 10;
const MAX_ENGLISH = 18;
/** How far, in English words, a cut may stand from its place in proportion. */
const BAND = 60;

// ── Verbs ────────────────────────────────────────────────────────────

const NOT_VERBS = set('et ut at aut sicut velut sicuti caput sat dumtaxat prout tot quot quotquot aliquot licet scilicet videlicet amet nisut nihilominut david judit japhet nazareth');
const AUXILIARIES = set('am is are art was were wast wert be been being hath has have had hast hadst do did doth does didst dost shall shalt will wilt would wouldst should shouldst may mayest might can canst could let');

const looksLikeVerb = (form: string): boolean =>
  (form.length >= 3 && /(?:t|tur)$/.test(form) && !NOT_VERBS.has(form)) ||
  (form.length > 5 && /(?:isti|istis|erunt|imini|mini|bimus|abamus|ebamus)$/.test(form));

/** The part of a word's scores that falls on forms the test accepts. */
function share(scores: Map<string, number>, accepts: (form: string) => boolean): number {
  let inside = 0;
  let all = 0;
  for (const [form, score] of scores) {
    all += score;
    if (accepts(form)) inside += score;
  }
  return inside / all;
}

export interface VerbForms {
  latin: Set<string>;
  english: Set<string>;
}

const verbCache = new WeakMap<WordPairs, VerbForms>();

/** The verb forms of both languages, derived from the table once. */
export function verbForms(pairs: WordPairs): VerbForms {
  const known = verbCache.get(pairs);
  if (known) return known;
  const latin = new Set<string>();
  const english = new Set(AUXILIARIES);
  for (const [form, scores] of pairs.english) if (share(scores, looksLikeVerb) >= 0.3) english.add(form);
  for (const [form, scores] of pairs.latin) {
    if (looksLikeVerb(form) || (!NOT_VERBS.has(form) && share(scores, (e) => english.has(e)) >= 0.5)) latin.add(form);
  }
  for (const [form, scores] of pairs.english) if (share(scores, (l) => latin.has(l)) >= 0.6) english.add(form);
  for (const [form, scores] of pairs.latin) {
    if (!NOT_VERBS.has(form) && share(scores, (e) => english.has(e)) >= 0.6) latin.add(form);
  }
  const verbs = { latin, english };
  verbCache.set(pairs, verbs);
  return verbs;
}

// ── Splitting ────────────────────────────────────────────────────────

/** What the scoring needs to know of one line; sums run up to, not including, an index. */
interface Side {
  size: number;
  small: boolean[];
  /** Whether a break stands after a word. */
  breaks: boolean[];
  breakSum: number[];
  verbSum: number[];
  weightSum: number[];
}

function sideOf(line: string, words: LineWord[], smallWords: Set<string>, isVerb: (form: string) => boolean): Side {
  const sums = (value: (i: number) => number) => {
    const out = [0];
    words.forEach((_, i) => out.push(out[i] + value(i)));
    return out;
  };
  const small = words.map((w) => smallWords.has(w.form));
  const breaks = words.map((w, i) => i === words.length - 1 || BREAK.test(line.slice(w.end, words[i + 1].start)));
  return {
    size: words.length,
    small,
    breaks,
    breakSum: sums((i) => (breaks[i] ? 1 : 0)),
    verbSum: sums((i) => (isVerb(words[i].form) ? 1 : 0)),
    weightSum: sums((i) => (small[i] ? 0.5 : 1)),
  };
}

/** 1 when a phrase lacks the verb its line has, though it is not closed off by breaks. */
function lacksVerb(side: Side, from: number, to: number): number {
  if (side.verbSum[side.size] === 0 || side.verbSum[to] > side.verbSum[from]) return 0;
  return (from === 0 || side.breaks[from - 1]) && side.breaks[to - 1] ? 0 : 1;
}

/** The value of a cut after Latin word i and English word j. */
function cutValue(la: Side, en: Side, i: number, j: number): number {
  if (i === la.size && j === en.size) return 0;
  const a = la.breaks[i - 1];
  const b = en.breaks[j - 1];
  let value = a && b ? 0.35 : a || b ? -0.25 : 0;
  if (!a && la.small[i - 1]) value -= 0.35;
  if (!b && en.small[j - 1]) value -= 0.35;
  return value;
}

/** Fills row i+1 of the summed evidence between Latin word i and the English words. */
function evidenceRow(
  pairs: WordPairs, latinLine: string, englishLine: string, links: LineLinks, i: number, above: Float64Array,
): Float64Array {
  const { latin, english, toEnglish } = links;
  const row = new Float64Array(english.length + 1);
  const hasDigit = (line: string, w: LineWord) => /\d/.test(line.slice(w.start, w.end));
  const scores = hasDigit(latinLine, latin[i]) ? undefined : pairs.latin.get(latin[i].form);
  const linked = toEnglish[i];
  let sum = 0;
  english.forEach((w, j) => {
    const score = scores?.get(w.form);
    if (linked === j) sum += 0.5 + (score ?? 0) / 100;
    else if (linked < 0 && score !== undefined && !ARTICLES.has(w.form) && !hasDigit(englishLine, w)) sum += 0.5 * (score / 100);
    row[j + 1] = above[j + 1] + sum;
  });
  return row;
}

const runOf = (words: LineWord[], from: number, to: number): TextRun => ({ start: words[from].start, end: words[to - 1].end });

/** The best division of a line pair; yields after each Latin word, so a long line can be worked out in slices. */
export function* phraseSteps(pairs: WordPairs, latin: string, english: string): Generator<void, PhrasePair[], void> {
  if (!lineWords(latin).length || !lineWords(english).length) return [];
  const links = linksOf(pairs, latin, english);
  const verbs = verbForms(pairs);
  const la = sideOf(latin, links.latin, SMALL_LATIN, (f) => verbs.latin.has(f) || looksLikeVerb(f));
  const en = sideOf(english, links.english, SMALL_ENGLISH, (f) => verbs.english.has(f));
  const n = la.size;
  const m = en.size;
  const ratio = en.weightSum[m] / la.weightSum[n];

  const evidence: Float64Array[] = [new Float64Array(m + 1)];
  const best = [new Float64Array(m + 1).fill(-Infinity)];
  best[0][0] = 0;
  /** For each cut the earlier one, as x * (m + 1) + y. */
  const from = [new Int32Array(m + 1)];

  for (let i = 1; i <= n; i++) {
    const seen = evidenceRow(pairs, latin, english, links, i - 1, evidence[i - 1]);
    const total = new Float64Array(m + 1).fill(-Infinity);
    const back = new Int32Array(m + 1);
    evidence.push(seen);
    best.push(total);
    from.push(back);
    const first = Math.max(1, Math.floor((i * m) / n - BAND));
    const last = Math.min(m, Math.ceil((i * m) / n + BAND));
    for (let j = first; j <= last; j++) {
      const cut = cutValue(la, en, i, j);
      for (let x = Math.max(0, i - MAX_LATIN); x < i; x++) {
        const earlier = best[x];
        const seenBefore = evidence[x];
        const latinWeight = la.weightSum[i] - la.weightSum[x];
        const latinVerb = la.verbSum[i] > la.verbSum[x];
        const latinLacks = lacksVerb(la, x, i);
        const latinBreaks = la.breakSum[i - 1] - la.breakSum[x];
        for (let y = Math.max(0, j - MAX_ENGLISH); y < j; y++) {
          if (earlier[y] === -Infinity) continue;
          const g = seen[j] - seenBefore[j] - seen[y] + seenBefore[y];
          const englishWeight = (en.weightSum[j] - en.weightSum[y]) / ratio;
          const value = earlier[y] + g + cut - 0.2
            - (g > 1e-9 ? 0 : 0.8)
            - 0.12 * Math.abs(latinWeight - englishWeight)
            - 0.02 * latinWeight * englishWeight
            - 0.3 * (latinLacks + lacksVerb(en, y, j))
            - (latinVerb === en.verbSum[j] > en.verbSum[y] ? 0 : 0.3)
            - 0.2 * (latinBreaks + en.breakSum[j - 1] - en.breakSum[y]);
          if (value > total[j] + 1e-12) {
            total[j] = value;
            back[j] = x * (m + 1) + y;
          }
        }
      }
    }
    yield;
  }

  const pair = (x: number, i: number, y: number, j: number): PhrasePair => ({
    latin: runOf(links.latin, x, i),
    english: runOf(links.english, y, j),
  });
  if (best[n][m] === -Infinity) return [pair(0, n, 0, m)];
  const phrases: PhrasePair[] = [];
  for (let i = n, j = m; i > 0;) {
    const x = Math.floor(from[i][j] / (m + 1));
    const y = from[i][j] % (m + 1);
    phrases.push(pair(x, i, y, j));
    i = x;
    j = y;
  }
  return phrases.reverse();
}

export function splitPhrases(pairs: WordPairs, latin: string, english: string): PhrasePair[] {
  const steps = phraseSteps(pairs, latin, english);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

// ── Lookup ───────────────────────────────────────────────────────────

export const otherLang = (lang: ReaderLang): ReaderLang => (lang === 'latin' ? 'english' : 'latin');

/** The links of the line last asked for: hovering asks for the same line again and again. */
let lastLinks: { pairs: WordPairs; latin: string; english: string; links: LineLinks } | null = null;

function linksOf(pairs: WordPairs, latin: string, english: string): LineLinks {
  if (!lastLinks || lastLinks.pairs !== pairs || lastLinks.latin !== latin || lastLinks.english !== english) {
    lastLinks = { pairs, latin, english, links: linkLine(pairs, latin, english) };
  }
  return lastLinks.links;
}

export interface RangeMatch {
  /** The joined phrases of the other language. */
  phrase: TextRun;
  /** The counterparts, inside that phrase, of the words in the range. */
  words: TextRun[];
}

/** What a range within one line matches in the other language; null when it touches no phrase. */
export function matchOfRange(
  pairs: WordPairs, phrases: PhrasePair[], latin: string, english: string, lang: ReaderLang, range: TextRun,
): RangeMatch | null {
  const touched = phrases.filter((p) => range.start < p[lang].end && range.end > p[lang].start);
  if (!touched.length) return null;
  const other = otherLang(lang);
  const phrase = { start: touched[0][other].start, end: touched[touched.length - 1][other].end };
  const links = linksOf(pairs, latin, english);
  const forward = lang === 'latin' ? links.toEnglish : links.toLatin;
  const words = links[lang]
    .flatMap((w, i) => (range.start < w.end && range.end > w.start && forward[i] >= 0 ? [links[other][forward[i]]] : []))
    .filter((w) => phrase.start <= w.start && w.end <= phrase.end)
    .map((w) => ({ start: w.start, end: w.end }))
    .sort((x, y) => x.start - y.start);
  return { phrase, words };
}

/** The word at a stored position with its phrase and counterparts; null when no word stands there. */
export function phraseHit(
  pairs: WordPairs | null, phrases: PhrasePair[] | null,
  latin: string | null, english: string | null,
  lang: ReaderLang, line: number, offset: number,
): PhraseHit | null {
  const at = lineWords((lang === 'latin' ? latin : english) ?? '').find((w) => w.start <= offset && offset < w.end);
  if (!at) return null;
  const word = { start: at.start, end: at.end };
  const match = pairs && phrases && latin !== null && english !== null
    ? matchOfRange(pairs, phrases, latin, english, lang, word) : null;
  if (!match) return { lang, line, word, phrase: null, otherPhrase: null, otherWord: null };
  const phrase = phrases?.find((p) => p[lang].start <= word.start && word.end <= p[lang].end)?.[lang] ?? null;
  return { lang, line, word, phrase, otherPhrase: match.phrase, otherWord: match.words[0] ?? null };
}

/** What is lit in one line of one language. */
export interface LineLight {
  lang: ReaderLang;
  line: number;
  phrase: TextRun | null;
  words: TextRun[];
  /** Keeps the line cut as it is but shows nothing: see `holdLight`. */
  quiet?: boolean;
}

/**
 * A browser starts a selection from the text it found under the pointer before
 * the page heard of the press. Taking the hovered pieces apart then would lose
 * the selection, so they stay in place, unlit, until it is over.
 */
export const holdLight = (light: LineLight): LineLight => ({ ...light, quiet: true });

/** §L.54.3 — what a hovered word lights. A finger lights only the other language's line. */
export function hoverLights(hit: PhraseHit, touch: boolean): LineLight[] {
  const own: LineLight = { lang: hit.lang, line: hit.line, phrase: hit.phrase, words: [hit.word] };
  const other: LineLight = {
    lang: otherLang(hit.lang), line: hit.line, phrase: hit.otherPhrase, words: hit.otherWord ? [hit.otherWord] : [],
  };
  return [...(touch ? [] : [own]), ...(hit.otherPhrase ? [other] : [])];
}

/** §L.54.3 — what a selection within one line lights: the joined phrases on the other side. */
export function selectionLights(match: RangeMatch, lang: ReaderLang, line: number): LineLight[] {
  return [{ lang: otherLang(lang), line, phrase: match.phrase, words: [] }];
}

export interface BoxContent {
  word: string;
  lang: ReaderLang;
  pieces: PhrasePiece[];
}

/** §L.54.3 — what the translation box says about a hit; null when there is no box. */
export function boxContent(
  hit: PhraseHit | null, latin: string | null, english: string | null, suppressed: boolean,
): BoxContent | null {
  if (!hit?.otherPhrase || suppressed) return null;
  const own = hit.lang === 'latin' ? latin : english;
  const other = hit.lang === 'latin' ? english : latin;
  if (own === null || other === null) return null;
  return {
    word: own.slice(hit.word.start, hit.word.end),
    lang: hit.lang,
    pieces: phrasePieces(other, hit.otherPhrase, hit.otherWord ? [hit.otherWord] : []),
  };
}

const SHOWN_LENGTH = 160;
const SHOWN_BEFORE = 40;

export interface PhrasePiece {
  text: string;
  strong: boolean;
}

/** A phrase as the box and the menu show it: at most about 160 characters, the first counterpart always among them. */
export function phrasePieces(line: string, phrase: TextRun, strong: TextRun[]): PhrasePiece[] {
  const cutAfter = (from: number): number => {
    if (phrase.end - from <= SHOWN_LENGTH) return phrase.end;
    const space = line.lastIndexOf(' ', from + SHOWN_LENGTH);
    return space > from ? space : from + SHOWN_LENGTH;
  };
  let start = phrase.start;
  let end = cutAfter(start);
  const first = strong[0];
  if (first && first.end > end) {
    start = Math.max(phrase.start, line.lastIndexOf(' ', first.start - SHOWN_BEFORE - 1) + 1);
    end = cutAfter(start);
  }
  const pieces: PhrasePiece[] = [];
  const add = (text: string, isStrong: boolean) => { if (text) pieces.push({ text, strong: isStrong }); };
  if (start > phrase.start) add('…', false);
  let at = start;
  for (const run of strong) {
    if (run.start < at || run.end > end) continue;
    add(line.slice(at, run.start), false);
    add(line.slice(run.start, run.end), true);
    at = run.end;
  }
  add(line.slice(at, end), false);
  if (end < phrase.end) add('…', false);
  return pieces;
}

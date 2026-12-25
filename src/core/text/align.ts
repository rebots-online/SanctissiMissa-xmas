/**
 * align — line-level Latin⇄English alignment inside one bilingual block.
 *
 * DO section texts are typically line-parallel between languages, and Bible
 * verses are aligned by construction — so the honest unit of "the direct
 * translation in context" is the LINE: find the line whose normalized form
 * (diacritics/ligatures/punctuation/case stripped) contains the normalized
 * selection, and pair it with the same-index line of the counterpart.
 *
 * Inside a line, whole words are matched by a table generated from the corpus
 * (§L.50.4, scripts/build-word-pairs.mjs). A word is matched only when the
 * choice is strong and unambiguous; otherwise it has no counterpart.
 */

import { normalizeText } from './normalize.ts';

export interface PhraseSelectionInput {
  srcLang: 'latin' | 'english';
  idx: number;
  start: number;
  end: number;
}

/** A span of characters in one stored line, `end` exclusive. */
export interface TextRun {
  start: number;
  end: number;
}

export interface PhraseAlignment {
  dstLang: 'latin' | 'english';
  dstLine: string;
  /** The matching words, in line order; every run begins and ends on a word edge. */
  runs: TextRun[];
}

export interface AlignedLine {
  srcLang: 'latin' | 'english';
  /** Line index within the source-language block. */
  idx: number;
  srcLine: string;
  /** Same-index counterpart line, or null when the counterpart is missing. */
  dstLine: string | null;
  /** False when line counts differ — the pairing is positional best-effort. */
  countsMatch: boolean;
}

export function alignSelection(
  block: { latin: string | null; english: string | null },
  term: string,
): AlignedLine | null {
  const norm = normalizeText(term);
  if (!norm) return null;
  for (const srcLang of ['latin', 'english'] as const) {
    const src = block[srcLang];
    if (!src) continue;
    const lines = src.split('\n');
    const idx = lines.findIndex((l) => normalizeText(l).includes(norm));
    if (idx < 0) continue;
    const dst = block[srcLang === 'latin' ? 'english' : 'latin'];
    const dstLines = dst ? dst.split('\n') : null;
    return {
      srcLang,
      idx,
      srcLine: lines[idx],
      dstLine: dstLines && idx < dstLines.length ? dstLines[idx] : null,
      countsMatch: dstLines !== null && dstLines.length === lines.length,
    };
  }
  return null;
}

// ── Word-level echo (corpus-attested correspondence) ─────────────────
// No word alignments exist in the corpus; the corresponding word is
// DERIVED: across all aligned line pairs containing the source word
// (FTS concordance), count counterpart-line tokens — the most frequent
// non-stopword co-occurring token that also appears in the local aligned
// line is the best-attested correspondence. Positional ratio breaks ties.

const STOP_EN = new Set(('the and of a an to in is was be for with on by at it he she they them his her their that this not but as are were have has had from or who whom which what all my your our us we you i me him shall will may let o unto thee thou thy ye hath do did no nor so if then when there out up upon over also more than hast dost didst art wilt shalt canst mayest hadst wert').split(' '));
const STOP_LA = new Set(('et in ad de cum ex ut non est sunt esse qui quae quod quia sed si a ab per pro sub super me te se nos vos tu ego mihi tibi sibi nobis vobis meus tuus suus noster vester hic ille ipse is ea id o ne nec atque aut vel iam tam tunc ergo autem enim etiam quoque omnis omnes omnia').split(' '));

/** Minimal query surface wordEcho needs (CorpusDb and the node adapter both satisfy it). */
interface EchoDb {
  concordance(term: string, k?: number): { key: string }[];
  textOf(nodeKey: string): { latin: string | null; english: string | null } | null;
}

export interface WordEchoResult {
  /** Best-attested corresponding word (original casing/diacritics), or null. */
  word: string | null;
  /** The aligned counterpart line — always shown as context. */
  line: string | null;
  srcLang: 'latin' | 'english';
}

const tokens = (s: string) => normalizeText(s).split(/\s+/).filter(Boolean);

export function wordEcho(db: EchoDb, block: { latin: string | null; english: string | null }, rawWord: string): WordEchoResult | null {
  const w = normalizeText(rawWord).trim();
  if (!w || w.includes(' ')) return null;
  const aligned = alignSelection(block, rawWord);
  if (!aligned || !aligned.dstLine) return null;
  const dstLang = aligned.srcLang === 'latin' ? 'english' : 'latin';
  const stop = dstLang === 'english' ? STOP_EN : STOP_LA;
  const localDst = tokens(aligned.dstLine).filter((t) => !stop.has(t));

  // Corpus evidence: counterpart tokens co-occurring with w across aligned pairs.
  const freq = new Map<string, number>();
  for (const hit of db.concordance(w, 12)) {
    const t = db.textOf(hit.key);
    if (!t) continue;
    const src = t[aligned.srcLang];
    const dst = t[dstLang];
    if (!src || !dst) continue;
    const srcLines = src.split('\n');
    const dstLines = dst.split('\n');
    srcLines.forEach((line, i) => {
      if (!tokens(line).includes(w) || i >= dstLines.length) return;
      for (const tok of new Set(tokens(dstLines[i]))) {
        if (!stop.has(tok)) freq.set(tok, (freq.get(tok) ?? 0) + 1);
      }
    });
  }

  // Best candidate PRESENT in the local aligned line; positional ratio breaks ties.
  const srcToks = tokens(aligned.srcLine);
  const ratio = Math.max(0, srcToks.indexOf(w)) / Math.max(1, srcToks.length - 1);
  let best: string | null = null;
  let bestScore = -1;
  localDst.forEach((tok, i) => {
    const posCloseness = 1 - Math.abs(i / Math.max(1, localDst.length - 1) - ratio);
    const score = (freq.get(tok) ?? 0) * 10 + posCloseness;
    if (score > bestScore) {
      bestScore = score;
      best = tok;
    }
  });
  // Recover original casing/diacritics from the raw counterpart line.
  let display: string | null = null;
  if (best) {
    display = aligned.dstLine.split(/\s+/).find((orig) => tokens(orig)[0] === best) ?? best;
    display = display.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
  }
  return { word: display, line: aligned.dstLine, srcLang: aligned.srcLang };
}

// ── Matching words within one line (§L.50.4) ─────────────────────────

/** Verse number, initial-letter mark and speaker mark: never words. */
const LEAD = /^(?:\d+:\d+\s+)?\s*(?:[vr]\.\s*)?(?:[V℣PR℟SM]\.\s*)?/;
const WORD = /[\p{L}\p{N}]+(?:[\p{M}'’-]+[\p{L}\p{N}]+)*/gu;
const ARTICLES = new Set(['the', 'a', 'an']);
/** A word competes for a counterpart from this share of the best score on. */
const RIVAL_SHARE = 0.6;
/** How much nearer, in shares of the line, the chosen counterpart must be. */
const PLACE_MARGIN = 0.12;
/** Unlinked words that may stand inside one run. */
const MAX_JOINED_GAP = 2;

export interface LineWord extends TextRun {
  /** Lower case, without accents and without a final possessive 's. */
  form: string;
}

/** The words of one stored line, with their character positions. */
export function lineWords(line: string): LineWord[] {
  const words: LineWord[] = [];
  const offset = LEAD.exec(line)?.[0].length ?? 0;
  for (const m of line.slice(offset).matchAll(WORD)) {
    const form = normalizeText(m[0].replace(/['’]s$/i, '')).replace(/ /g, '');
    if (!form) continue;
    const start = offset + m.index;
    words.push({ start, end: start + m[0].length, form });
  }
  return words;
}

/** Only the forms, for scripts/build-word-pairs.mjs. */
export const lineForms = (line: string): string[] => lineWords(line).map((w) => w.form);

/** How strongly words translate each other, from 20 to 100, by word form. */
export interface WordPairs {
  /** SHA-256 of the corpus the table was made from. */
  source: string;
  latin: Map<string, Map<string, number>>;
  english: Map<string, Map<string, number>>;
}

export function parseWordPairs(raw: { source: string; la: Record<string, string> }): WordPairs {
  const latin = new Map<string, Map<string, number>>();
  const english = new Map<string, Map<string, number>>();
  for (const [la, list] of Object.entries(raw.la)) {
    const scores = new Map<string, number>();
    for (const entry of list.split(' ')) {
      const colon = entry.indexOf(':');
      const en = entry.slice(0, colon);
      const score = Number(entry.slice(colon + 1));
      scores.set(en, score);
      let back = english.get(en);
      if (!back) english.set(en, (back = new Map()));
      back.set(la, score);
    }
    latin.set(la, scores);
  }
  return { source: raw.source, latin, english };
}

let wordPairs: Promise<WordPairs> | null = null;

/** The generated table, loaded once per run when a reader first needs it. */
export function loadWordPairs(): Promise<WordPairs> {
  // No import attribute: Vite serves the file as a script, and a browser told to expect JSON refuses it.
  wordPairs ??= import('./wordPairs.json').then((m) => parseWordPairs(m.default));
  return wordPairs;
}

interface Choice {
  form: string;
  score: number;
}

const linkable = (line: string, w: LineWord) => !/\d/.test(line.slice(w.start, w.end)) && !ARTICLES.has(w.form);

/** Each word's best-scoring form among the other line's; null without a score. */
function choices(
  words: LineWord[],
  usable: boolean[],
  otherForms: string[],
  scores: Map<string, Map<string, number>>,
): (Choice | null)[] {
  return words.map((w, i) => {
    const row = usable[i] ? scores.get(w.form) : undefined;
    let best: Choice | null = null;
    if (row) {
      for (const form of otherForms) {
        const score = row.get(form);
        if (score !== undefined && (!best || score > best.score)) best = { form, score };
      }
    }
    return best;
  });
}

export interface LineLinks {
  latin: LineWord[];
  english: LineWord[];
  /** Per Latin word, the index of its English word, or -1. */
  toEnglish: number[];
  /** Per English word, the index of its Latin word, or -1. */
  toLatin: number[];
}

/** Links each word of a line to at most one word of the other language. */
export function linkLine(pairs: WordPairs, latinLine: string, englishLine: string): LineLinks {
  const latin = lineWords(latinLine);
  const english = lineWords(englishLine);
  const toEnglish = latin.map(() => -1);
  const toLatin = english.map(() => -1);
  const latinUsable = latin.map((w) => linkable(latinLine, w));
  const englishUsable = english.map((w) => linkable(englishLine, w));
  const formsOf = (words: LineWord[], usable: boolean[]) =>
    [...new Set(words.filter((_, i) => usable[i]).map((w) => w.form))].sort();
  const latinChoice = choices(latin, latinUsable, formsOf(english, englishUsable), pairs.latin);
  const englishChoice = choices(english, englishUsable, formsOf(latin, latinUsable), pairs.english);
  const distance = (i: number, j: number) =>
    Math.abs((i + 0.5) / latin.length - (j + 0.5) / english.length);
  const link = (i: number, j: number) => {
    toEnglish[i] = j;
    toLatin[j] = i;
  };

  const chosenBy = new Map<string, number[]>();
  latinChoice.forEach((c, i) => {
    if (!c) return;
    const list = chosenBy.get(c.form);
    if (list) list.push(i);
    else chosenBy.set(c.form, [i]);
  });
  for (const [form, choosers] of chosenBy) {
    const scoreOf = (i: number) => latinChoice[i]?.score ?? 0;
    const max = Math.max(...choosers.map(scoreOf));
    const I = choosers.filter((i) => scoreOf(i) >= RIVAL_SHARE * max);
    const forms = new Set(I.map((i) => latin[i].form));
    const J = english.flatMap((w, j) => {
      const own = englishChoice[j];
      return w.form === form && own && forms.has(own.form) ? [j] : [];
    });
    if (!J.length) continue;
    if (I.length === J.length) {
      I.forEach((i, k) => link(i, J[k]));
      continue;
    }
    for (const i of I) {
      const j = J.reduce((best, k) => (distance(i, k) < distance(i, best) ? k : best));
      const limit = distance(i, j) + PLACE_MARGIN;
      if (J.every((k) => k === j || distance(i, k) >= limit) && I.every((k) => k === i || distance(k, j) >= limit)) {
        link(i, j);
      }
    }
  }
  return { latin, english, toEnglish, toLatin };
}

/** The words of the other language that match a selection within one line. */
export function alignPhrase(
  pairs: WordPairs,
  block: { latin: string | null; english: string | null },
  selection: PhraseSelectionInput,
): PhraseAlignment | null {
  const { srcLang, idx } = selection;
  const start = Math.min(selection.start, selection.end);
  const end = Math.max(selection.start, selection.end);
  const latinLine = block.latin?.split('\n')[idx];
  const englishLine = block.english?.split('\n')[idx];
  if (start === end || latinLine === undefined || englishLine === undefined) return null;
  const srcIsLatin = srcLang === 'latin';
  const srcLine = srcIsLatin ? latinLine : englishLine;
  if (start < 0 || end > srcLine.length) return null;

  const links = linkLine(pairs, latinLine, englishLine);
  const src = srcIsLatin ? links.latin : links.english;
  const dst = srcIsLatin ? links.english : links.latin;
  const forward = srcIsLatin ? links.toEnglish : links.toLatin;
  const backward = srcIsLatin ? links.toLatin : links.toEnglish;
  const selected = src.flatMap((w, i) => (start < w.end && end > w.start ? [i] : []));
  if (!selected.length || !dst.length) return null;

  const result = (runs: TextRun[]): PhraseAlignment => ({
    dstLang: srcIsLatin ? 'english' : 'latin',
    dstLine: srcIsLatin ? englishLine : latinLine,
    runs,
  });
  if (selected.length === src.length) {
    return result([{ start: dst[0].start, end: dst[dst.length - 1].end }]);
  }

  const matched = selected.map((i) => forward[i]).filter((j) => j >= 0).sort((a, b) => a - b);
  const runs: TextRun[] = [];
  let last = -1;
  for (const j of matched) {
    const between = backward.slice(last + 1, j);
    if (runs.length && between.length <= MAX_JOINED_GAP && between.every((k) => k < 0)) {
      runs[runs.length - 1].end = dst[j].end;
    } else {
      runs.push({ start: dst[j].start, end: dst[j].end });
    }
    last = j;
  }
  return runs.length ? result(runs) : null;
}

/** Caret (node, offset) at a viewport point, across the two caret APIs. */
function caretAtPoint(x: number, y: number): { node: Node; offset: number } | null {
  type CaretPos = { offsetNode: Node; offset: number };
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => CaretPos | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  if (doc.caretPositionFromPoint) {
    const p = doc.caretPositionFromPoint(x, y);
    return p ? { node: p.offsetNode, offset: p.offset } : null;
  }
  const r = doc.caretRangeFromPoint?.(x, y);
  return r ? { node: r.startContainer, offset: r.startOffset } : null;
}

/** The word at a viewport point, as its text node and offsets in it. */
export function wordRangeAtPoint(x: number, y: number): { node: Text; start: number; end: number } | null {
  const p = caretAtPoint(x, y);
  if (!p || p.node.nodeType !== Node.TEXT_NODE) return null;
  const node = p.node as Text;
  const text = node.data;
  const isWord = (ch: string) => /[\p{L}\p{M}]/u.test(ch);
  const { offset } = p;
  if (!isWord(text[offset] ?? '') && !isWord(text[offset - 1] ?? '')) return null;
  let start = offset;
  let end = offset;
  while (start > 0 && isWord(text[start - 1])) start--;
  while (end < text.length && isWord(text[end])) end++;
  return end - start >= 2 ? { node, start, end } : null;
}

export function wordAtPoint(x: number, y: number): string | null {
  const w = wordRangeAtPoint(x, y);
  return w ? w.node.data.slice(w.start, w.end) : null;
}

/**
 * The text rectangle at a viewport point — the box of the character the
 * pointer is on, with the line's height. Anchors popups to the text under
 * the cursor so they can open clear of it. Null off-text.
 */
export function caretRectAtPoint(x: number, y: number): DOMRect | null {
  const p = caretAtPoint(x, y);
  if (!p) return null;
  const range = document.createRange();
  try {
    range.setStart(p.node, p.offset);
    range.setEnd(p.node, p.offset);
  } catch {
    return null;
  }
  const rect = range.getBoundingClientRect();
  return rect.width > 0 || rect.height > 0 ? rect : null;
}

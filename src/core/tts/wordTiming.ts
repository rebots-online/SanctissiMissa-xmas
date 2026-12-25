import type { KaraokeWordSpan } from './types.ts';
import { INITIAL_MARK } from '../text/initialMark.ts';

const WORD_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;
const LEADING_VERSE_RE = /^(\d+:\d+)\s+/;
const LEADING_DIALOGUE_RE = /^\s*(?:V|℣|P|R|℟|S)\.\s*/u;
export const CITATION_LINE = /^\((?:\d\s*)?[A-Za-z]\S*\s*\d+(?:\s*[-,;:]\s*\d+)*[a-z]?\.?\)[.,;:]?$/;

function estimateWordBaseMs(word: string, trailingPunct: string): number {
  const letters = word.replace(/[^a-zA-Z]/g, '').length;
  const syllables = Math.max(1, Math.round(letters / 3.1));
  let ms = 145 + syllables * 115;
  if (/[.!?]/.test(trailingPunct)) ms += 240;
  else if (/[,;:]/.test(trailingPunct)) ms += 130;
  return ms;
}

/**
 * Tokenizes an English passage line-by-line into karaoke word spans whose
 * `{ line, start, end }` coordinates match `BilingualText`'s raw line indices
 * and character offsets exactly (skipping `!` rubric lines and leading verse/
 * dialogue markers so only spoken English words illuminate). With
 * `initialMarks` the hidden initial-letter mark is skipped too (§L.50.2).
 * A line that is only a scripture reference in brackets (CITATION_LINE) is skipped whole.
 */
export function tokenizeEnglishLines(englishText: string, rate = 1.0, initialMarks = false): KaraokeWordSpan[] {
  const safeRate = Math.max(0.5, Math.min(2.5, rate || 1.0));
  const lines = englishText.split('\n');
  const spans: KaraokeWordSpan[] = [];
  let cursorMs = 0;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const raw = lines[lineIdx];
    if (!raw || !raw.trim() || raw.startsWith('!')) continue;
    if (CITATION_LINE.test(raw.trim())) continue;

    let minOffset = 0;
    const verseMatch = LEADING_VERSE_RE.exec(raw);
    if (verseMatch) minOffset = verseMatch[0].length;
    if (initialMarks) minOffset += INITIAL_MARK.exec(raw.slice(minOffset))?.[0].length ?? 0;
    const dialMatch = LEADING_DIALOGUE_RE.exec(raw.slice(minOffset));
    if (dialMatch) minOffset += dialMatch[0].length;

    WORD_RE.lastIndex = minOffset;
    let m: RegExpExecArray | null;
    while ((m = WORD_RE.exec(raw)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      const trailing = raw.slice(end, end + 2);
      const dur = Math.max(70, Math.round(estimateWordBaseMs(m[0], trailing) / safeRate));
      spans.push({
        index: spans.length,
        line: lineIdx,
        start,
        end,
        text: m[0],
        startMs: cursorMs,
        endMs: cursorMs + dur,
      });
      cursorMs += dur;
    }
    cursorMs += Math.round(180 / safeRate);
  }

  return spans;
}

export function totalDurationMs(words: readonly KaraokeWordSpan[]): number {
  return words.length ? words[words.length - 1].endMs : 0;
}

/** O(log n) lookup for the active karaoke word at a given playback timestamp. */
export function activeWordAtTime(
  words: readonly KaraokeWordSpan[],
  elapsedMs: number,
): KaraokeWordSpan | null {
  if (!words.length) return null;
  if (elapsedMs <= 0) return words[0];
  const last = words[words.length - 1];
  if (elapsedMs >= last.endMs) return last;

  let lo = 0;
  let hi = words.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const w = words[mid];
    if (elapsedMs < w.startMs) {
      hi = mid - 1;
    } else if (elapsedMs >= w.endMs) {
      lo = mid + 1;
    } else {
      return w;
    }
  }
  return words[Math.min(lo, words.length - 1)] ?? null;
}

export function retimeWordsForRate(
  words: readonly KaraokeWordSpan[],
  oldRate: number,
  newRate: number,
): KaraokeWordSpan[] {
  const factor = (oldRate || 1) / (newRate || 1);
  return words.map((w) => ({
    ...w,
    startMs: Math.round(w.startMs * factor),
    endMs: Math.round(w.endMs * factor),
  }));
}

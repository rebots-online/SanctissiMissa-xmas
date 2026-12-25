/** Positions in a stored line, which the screen may show only in part (§L.50.3). */

/**
 * Turns a count of drawn characters into a position in the stored line.
 * `hidden` and `body` are the line's `data-hidden` and `data-body`; both are 0
 * on a line that hides nothing.
 */
export function storedPosition(drawn: number, hidden: number, body: number): number {
  return Math.max(body, drawn + hidden);
}

/** Where `quote` stands in `line`, nearest to `position`; null when it does not. */
export function nearestOccurrence(line: string | undefined, quote: string | undefined, position: number): number | null {
  const words = quote?.trim();
  if (!line || !words) return null;
  let best: number | null = null;
  for (let at = line.indexOf(words); at >= 0; at = line.indexOf(words, at + 1)) {
    if (best === null || Math.abs(at - position) < Math.abs(best - position)) best = at;
  }
  return best;
}

/** The part of a section that a saved highlight is looked up in. */
interface SavedTexts { anchor: string; nodeKey: string; latin: string | null; english: string | null }

/**
 * In the Office several sections come from one source and share its `nodeKey`:
 * the five antiphons of Lauds, for example. A saved highlight names only that
 * key, a line and a position, so it fits them all. True when its words do not
 * stand there in `section` but do in another section of the same key: it
 * belongs to that one and is not shown here.
 */
export function belongsToSibling(
  sections: readonly SavedTexts[],
  section: SavedTexts,
  range: { lang: 'latin' | 'english'; line: number; start: number; end: number } | undefined,
  quote: string,
): boolean {
  if (!range || !quote.trim()) return false;
  const holds = (s: SavedTexts) =>
    s[range.lang]?.split('\n')[range.line]?.slice(range.start, range.end).trim() === quote.trim();
  return !holds(section) && sections.some((s) => s.anchor !== section.anchor && s.nodeKey === section.nodeKey && holds(s));
}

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

/**
 * §L.50.2 — the lower-case "v." and "r." at the start of a Mass or Office line
 * are the source's printing instruction for the initial letter, not words.
 * They stay in the corpus and are hidden where its text is drawn, spoken or
 * exported. The capitals (V. R. ℣. ℟. P. S. M.) are real speaker marks and are
 * never touched.
 */

export const INITIAL_MARK = /^\s*[vr]\.\s*/;

/** Only Mass and Office texts carry the mark; a commentary line may begin with "v. 52)". */
export function hasInitialMarks(nodeKey: string): boolean {
  return nodeKey.startsWith('section:');
}

/** Removes the mark from every line; the number of lines does not change. */
export function stripInitialMarks(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      const rest = line.replace(INITIAL_MARK, '');
      return rest.trim() === '~' ? '' : rest;
    })
    .join('\n');
}

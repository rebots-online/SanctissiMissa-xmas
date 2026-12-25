/**
 * Where a saved verse reference belongs after the Bible repair
 * (ARCHITECTURE §L.51.10). Latin keys kept their text; an English highlight in
 * a damaged book may sit on a key that now holds another verse, or none.
 * Nothing is ever deleted here.
 */

import { normalizeText } from '../text/normalize.ts';
import type { CorpusDb } from './corpusDb.ts';

export type RelocationStatus = 'kept' | 'moved' | 'unverified' | 'unplaced';

export interface VerseRow {
  key: string;
  latin: string | null;
  english: string | null;
}

const VERSE_KEY = /^verse:([A-Za-z0-9]+)\/(\d+)\/(\d+)$/;

/** Rules 1–4 of §L.51.10. */
export function relocateVerseAnchor(
  db: Pick<CorpusDb, 'getBookVerses'>,
  input: { nodeKey: string; quote: string; lang?: 'latin' | 'english' },
): { nodeKey: string; status: RelocationStatus } {
  const { nodeKey, quote, lang } = input;
  const m = nodeKey.match(VERSE_KEY);
  if (!m) return { nodeKey, status: 'kept' };
  const [, book, chapter] = m;
  const q = normalizeText(quote);
  const rows = db.getBookVerses(book);
  const holds = (row: VerseRow) =>
    (lang ? [row[lang]] : [row.latin, row.english]).some((t) => normalizeText(t ?? '').includes(q));
  const here = rows.find((r) => r.key === nodeKey);
  if (q) {
    if (here && holds(here)) return { nodeKey, status: 'kept' };
    const hits = rows.filter(holds);
    if (hits.length) {
      const sameChapter = hits.find((r) => r.key.startsWith(`verse:${book}/${chapter}/`));
      return { nodeKey: (sameChapter ?? hits[0]).key, status: 'moved' };
    }
  }
  if (here) return { nodeKey, status: 'unverified' };
  const inChapter = `verse:${book}/${chapter}/1`;
  const fallback = rows.some((r) => r.key === inChapter) ? inChapter : `verse:${book}/1/1`;
  return { nodeKey: fallback, status: 'unplaced' };
}

/**
 * The link rule of §L.51.10 for a reader reference "Book", "Book/ch" or
 * "Book/ch/verse": a missing verse opens the chapter at its top, a missing
 * chapter opens chapter 1.
 */
export function resolveVerseRef(
  db: Pick<CorpusDb, 'getBookVerses'>,
  ref: string,
): string {
  const m = ref.match(/^([A-Za-z0-9]+)\/(\d+)(?:\/(\d+))?$/);
  if (!m) return ref;
  const [, book, chapter, verse] = m;
  const rows = db.getBookVerses(book);
  if (!rows.length) return ref;
  if (!rows.some((r) => r.key.startsWith(`verse:${book}/${chapter}/`))) return `${book}/1`;
  if (verse !== undefined && !rows.some((r) => r.key === `verse:${book}/${chapter}/${verse}`)) return `${book}/${chapter}`;
  return ref;
}

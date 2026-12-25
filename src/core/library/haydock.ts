/** C002 is free and corpus-backed; old packaged sample remains a historical
 * artifact, never a fallback masquerading as the full source. */
export const HAYDOCK_EDITION_ID = 'haydock-commentary-en';
export const HAYDOCK_TITLE = 'Haydock Catholic Bible Commentary';
export const HAYDOCK_AUTHOR = 'George Leo Haydock and contributors';
export const HAYDOCK_PROVENANCE = '1883 expanded edition · vendored public-domain transcription';
const LEGACY_PREFIX: Record<string, string> = { Gen:'gen', Ps:'ps', Matt:'matt', Joann:'john', '1Cor':'1cor' };
export function haydockSectionId(book: string, chapter: number): string {
  return `${LEGACY_PREFIX[book] ?? book.toLowerCase()}-${chapter}`;
}
export function haydockBlockId(book: string, chapter: number, verse: number): string {
  return `${haydockSectionId(book, chapter)}-${verse}`;
}

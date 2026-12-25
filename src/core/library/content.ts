import type { ReaderSection } from '../../ui/SectionReader.tsx';
import { parseVersionTriple } from './versions.ts';
import type { EditionContent, ReadingAnchor } from './types.ts';

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function nonempty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}
function optionalText(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

export function validateEditionContent(raw: unknown): EditionContent {
  if (!record(raw)) throw new Error('Edition content must be a JSON object');
  if (raw.schemaVersion !== 1) throw new Error('Unsupported edition content schemaVersion');
  for (const field of ['editionId', 'workId', 'catalogueId', 'title', 'author', 'version', 'provenance', 'rightsSummary']) {
    if (!nonempty(raw[field])) throw new Error(`Edition content missing or invalid identity metadata: ${field}`);
  }
  if (raw.language !== 'en' && raw.language !== 'la-en') throw new Error('Invalid edition language');
  parseVersionTriple(String(raw.version));
  if (!Array.isArray(raw.sections) || raw.sections.length === 0) {
    throw new Error('Edition must contain at least one section');
  }
  const sectionIds = new Set<string>();
  for (const [i, sec] of raw.sections.entries()) {
    if (!record(sec) || !nonempty(sec.id) || !nonempty(sec.title) ||
        !optionalText(sec.subtitle) || !Array.isArray(sec.blocks) || sec.blocks.length === 0) {
      throw new Error(`Invalid section at index ${i}`);
    }
    if (sectionIds.has(sec.id)) throw new Error(`Duplicate section id at index ${i}`);
    sectionIds.add(sec.id);
    const blockIds = new Set<string>();
    for (const [j, blk] of sec.blocks.entries()) {
      if (!record(blk) || !nonempty(blk.id) || !nonempty(blk.text) ||
          !optionalText(blk.heading) || !optionalText(blk.latin) || !optionalText(blk.citation)) {
        throw new Error(`Invalid block at section index ${i}, block index ${j}`);
      }
      if (blockIds.has(blk.id)) throw new Error(`Duplicate block id at section index ${i}, block index ${j}`);
      blockIds.add(blk.id);
    }
  }
  // Validation is observational: never omit, normalise or replace saved text.
  return raw as unknown as EditionContent;
}

/**
 * Projects a structured Library Edition into `ReaderSection[]` consumed by the
 * shared `SectionReader`. Monolingual English editions keep `latin: null` so
 * the reader renders a clean single-column English layout without fake Latin.
 */
export function editionSections(content: EditionContent): ReaderSection[] {
  return content.sections.map((sec) => {
    const englishLines = sec.blocks
      .map((blk) => (blk.heading ? `${blk.heading}\n${blk.text}` : blk.text))
      .join('\n\n');
    const hasLatin = sec.blocks.some((b) => typeof b.latin === 'string' && b.latin.trim().length > 0);
    const latinLines = hasLatin
      ? sec.blocks.map((blk) => blk.latin ?? '').join('\n\n')
      : null;

    return {
      anchor: sec.id,
      nodeKey: `book:${content.editionId}/${sec.id}`,
      quoteKeys: sec.blocks.map((b) => `book:${content.editionId}/${sec.id}#${b.id}`),
      title: sec.title,
      meta: sec.subtitle ?? undefined,
      latin: latinLines,
      english: englishLines,
      sectionClass: hasLatin ? 'library-section-bilingual' : 'library-section-monolingual',
    };
  });
}

export function resolveReadingAnchor(
  content: EditionContent,
  requestedSectionId?: string,
  requestedBlockId?: string,
): ReadingAnchor {
  const section =
    (requestedSectionId && content.sections.find((s) => s.id === requestedSectionId)) ||
    content.sections[0];
  const block =
    (requestedBlockId && section.blocks.find((b) => b.id === requestedBlockId)) ||
    section.blocks[0];
  return {
    kind: 'book',
    editionId: content.editionId,
    sectionId: section.id,
    blockId: block?.id,
  };
}

import type { ReaderSection } from '../../ui/SectionReader.tsx';
import { parseVersionTriple } from './versions.ts';
import type { EditionContent, ReadingAnchor } from './types.ts';

export function validateEditionContent(raw: unknown): EditionContent {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Edition content must be a JSON object');
  }
  const ed = raw as Partial<EditionContent>;
  if (ed.schemaVersion !== 1) {
    throw new Error(`Unsupported edition content schemaVersion: ${String(ed.schemaVersion)}`);
  }
  if (!ed.editionId || !ed.workId || !ed.catalogueId || !ed.title || !ed.author) {
    throw new Error('Edition content missing required identity metadata');
  }
  parseVersionTriple(String(ed.version ?? ''));
  if (!Array.isArray(ed.sections) || ed.sections.length === 0) {
    throw new Error(`Edition ${ed.editionId} must contain at least one section`);
  }
  for (const sec of ed.sections) {
    if (!sec.id || !sec.title || !Array.isArray(sec.blocks) || sec.blocks.length === 0) {
      throw new Error(`Invalid section in edition ${ed.editionId}`);
    }
    for (const blk of sec.blocks) {
      if (!blk.id || typeof blk.text !== 'string' || !blk.text.trim()) {
        throw new Error(`Invalid empty block in ${ed.editionId}/${sec.id}`);
      }
    }
  }
  return ed as EditionContent;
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

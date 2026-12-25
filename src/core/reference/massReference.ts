import referenceRaw from '../../../content/chant/reference.json' with { type: 'json' };
import { MASS_ORDO } from '../model/massOrdo.ts';
import { normalizeSearch } from '../library/catalogue.ts';
import type { ReaderSection } from '../../ui/SectionReader.tsx';

export type ReferenceGroup = 'introduction' | 'catechumens' | 'faithful';

export interface MassReferenceArticle {
  id: string;
  stationId: string | null;
  group: ReferenceGroup;
  order: number;
  title: string;
  latinTitle: string;
  summary: string;
  body: string[];
  ordinaryFormNote: string;
  ordinaryFormLink: string;
  sources: string[];
}

export interface MassReferenceCorpus {
  schemaVersion: 1;
  normativeRite: string;
  articles: MassReferenceArticle[];
}

export const MASS_REFERENCE_CORPUS: MassReferenceCorpus = referenceRaw as MassReferenceCorpus;

export function allReferenceArticles(): MassReferenceArticle[] {
  return [...MASS_REFERENCE_CORPUS.articles].sort((a, b) => a.order - b.order);
}

export function articleById(id: string | null | undefined): MassReferenceArticle | null {
  if (!id) return null;
  return MASS_REFERENCE_CORPUS.articles.find((a) => a.id === id) ?? null;
}

export function articleForStation(stationId: string | null | undefined): MassReferenceArticle | null {
  if (!stationId) return null;
  return MASS_REFERENCE_CORPUS.articles.find((a) => a.stationId === stationId) ?? null;
}

export function searchReferenceArticles(query: string): MassReferenceArticle[] {
  const q = normalizeSearch(query);
  const sorted = allReferenceArticles();
  if (!q) return sorted;
  const matched = sorted.filter((a) => {
    const hay = normalizeSearch(
      `${a.title} ${a.latinTitle} ${a.summary} ${a.body.join(' ')} ${a.sources.join(' ')}`,
    );
    return hay.includes(q);
  });
  return matched.sort((a, b) => {
    const aTitle = normalizeSearch(`${a.title} ${a.latinTitle}`).includes(q) ? 0 : 1;
    const bTitle = normalizeSearch(`${b.title} ${b.latinTitle}`).includes(q) ? 0 : 1;
    return aTitle - bTitle || a.order - b.order;
  });
}

export function validateMassReferenceCorpus(corpus: MassReferenceCorpus = MASS_REFERENCE_CORPUS): {
  ok: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (corpus.schemaVersion !== 1) {
    errors.push(`Unsupported schemaVersion ${String(corpus.schemaVersion)}`);
  }
  if (corpus.articles.length !== 37) {
    errors.push(`Expected 37 Mass Reference articles, found ${corpus.articles.length}`);
  }
  const seenIds = new Set<string>();
  const coveredStations = new Set<string>();
  for (const a of corpus.articles) {
    if (!a.id || seenIds.has(a.id)) errors.push(`Duplicate or missing article id: ${a.id}`);
    seenIds.add(a.id);
    if (!a.title.trim() || !a.summary.trim() || a.body.length === 0) {
      errors.push(`Article ${a.id} has empty content`);
    }
    if (!Array.isArray(a.sources) || a.sources.length === 0) {
      errors.push(`Article ${a.id} is missing primary source citations`);
    }
    if (!a.ordinaryFormLink.startsWith('https://')) {
      errors.push(`Article ${a.id} must use an official HTTPS reference link`);
    }
    if (a.stationId) coveredStations.add(a.stationId);
  }
  for (const st of MASS_ORDO) {
    if (!coveredStations.has(st.id)) {
      errors.push(`MASS_ORDO station '${st.id}' has no Mass Reference article`);
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Projects a Mass Reference article into `ReaderSection[]` so it inherits the
 * shared `SectionReader` (highlighting, annotations, Kokoro-82M English TTS +
 * glowing karaoke word-highlight, and single-column monolingual rendering).
 */
export function articleToReaderSections(
  article: MassReferenceArticle,
  showOrdinaryFormComparison: boolean,
): ReaderSection[] {
  const sections: ReaderSection[] = [
    {
      anchor: article.id,
      nodeKey: `ref:${article.id}`,
      title: article.title,
      meta: article.latinTitle,
      latin: null,
      english: article.body.join('\n\n'),
      sectionClass: 'reference-article-section',
    },
  ];
  if (showOrdinaryFormComparison) {
    sections.push({
      anchor: `${article.id}-of`,
      nodeKey: `ref:${article.id}/ordinary-form`,
      title: '1962 vs. Ordinary Form Comparison',
      meta: 'Factual summary · link-only external source',
      latin: null,
      english: article.ordinaryFormNote,
      sectionClass: 'reference-comparison-section',
    });
  }
  return sections;
}

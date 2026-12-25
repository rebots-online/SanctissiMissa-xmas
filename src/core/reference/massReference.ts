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

/**
 * §L.44.1 — the authored body paragraphs (zero-based) at which an article's
 * Ordinary Form comparison is offered as a hover callout.
 */
export const REFERENCE_COMPARISON_PARAGRAPHS: Readonly<Record<string, readonly number[]>> = {
  'intro-missal-1962': [1, 2],
  'intro-liturgical-year': [0, 1, 2],
  'intro-sanctuary-vestments': [0, 1, 2],
  'intro-ministers-vessels': [0],
  'intro-postures-gestures': [0, 2],
  'intro-forms-of-mass': [0, 1],
  'station-asperges': [0],
  'station-iudica': [0],
  'station-confiteor': [0, 1],
  'station-introitus': [0, 1],
  'station-kyrie': [0],
  'station-gloria': [1],
  'station-oratio': [0, 2],
  'station-lectio-l1': [0],
  'station-graduale-l1': [0, 1],
  'station-oratio-l1': [0],
  'station-lectio': [0, 2],
  'station-graduale': [0],
  'station-alleluia': [0],
  'station-tractus': [0],
  'station-graduale-p': [0],
  'station-evangelium': [1, 2],
  'station-credo': [0, 1],
  'station-offertorium': [0, 2],
  'station-lavabo': [0],
  'station-orate-fratres': [0, 2],
  'station-secreta': [0, 1],
  'station-praefatio': [1],
  'station-sanctus': [0, 1],
  'station-canon': [0, 2],
  'station-pater-noster': [0, 1],
  'station-agnus-dei': [1, 2],
  'station-communio': [0],
  'station-postcommunio': [0],
  'station-super-populum': [0],
  'station-ite': [0, 2],
  'station-ultimum-evangelium': [0],
};

function validComparisonParagraph(article: MassReferenceArticle, p: number): boolean {
  return Number.isInteger(p) && p >= 0 && p < article.body.length;
}

/**
 * §L.44.1 — the reader `data-line` indexes of an article's mapped paragraphs.
 * The body renders as `body.join('\n\n')`, so each earlier paragraph
 * contributes its own lines plus one blank separator line.
 */
export function referenceComparisonLines(article: MassReferenceArticle): number[] {
  const mapped = REFERENCE_COMPARISON_PARAGRAPHS[article.id];
  if (!mapped) return [];
  const lines = new Set<number>();
  for (const p of mapped) {
    if (!validComparisonParagraph(article, p)) continue;
    let line = 0;
    for (let q = 0; q < p; q++) line += article.body[q].split('\n').length + 1;
    lines.add(line);
  }
  return [...lines].sort((a, b) => a - b);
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
    const mapped = REFERENCE_COMPARISON_PARAGRAPHS[a.id];
    if (!mapped || mapped.length === 0) errors.push(`Article ${a.id} has no comparison paragraph`);
    for (const p of mapped ?? []) {
      if (!validComparisonParagraph(a, p)) errors.push(`Article ${a.id} comparison paragraph ${String(p)} is out of range`);
    }
    if (!a.ordinaryFormNote.trim()) errors.push(`Article ${a.id} has no Ordinary Form note`);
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
export function articleToReaderSections(article: MassReferenceArticle): ReaderSection[] {
  return [
    {
      anchor: article.id,
      nodeKey: `ref:${article.id}`,
      title: article.title,
      meta: article.latinTitle,
      latin: null,
      english: article.body.join('\n\n'),
      sectionClass: 'reference-article-section',
    },
    {
      anchor: `${article.id}-of`,
      nodeKey: `ref:${article.id}/ordinary-form`,
      title: '1962 vs. Ordinary Form Comparison',
      meta: 'Factual summary · link-only external source',
      latin: null,
      english: article.ordinaryFormNote,
      sectionClass: 'reference-comparison-section',
    },
  ];
}

import { useEffect, useMemo, useState } from 'react';
import type { CorpusDb } from '../core/data/corpusDb.ts';
import type { SidecarDb } from '../core/accompaniment/store.ts';
import { MASS_ORDO, type Station } from '../core/model/massOrdo.ts';
import {
  MASS_REFERENCE_CORPUS,
  allReferenceArticles,
  articleById,
  articleToReaderSections,
  searchReferenceArticles,
  type MassReferenceArticle,
} from '../core/reference/massReference.ts';
import SectionReader, { type SelectionAction } from './SectionReader.tsx';

interface Props {
  db: CorpusDb;
  sidecar: SidecarDb | null;
  initialArticleId?: string | null;
  onAction: (a: SelectionAction) => void;
  onCapture: (c: { quote: string; quoteAlt?: string; anchor: string | null }) => void;
  onOpenStation: (station: Station) => void;
}

export default function MassReferenceView({
  db,
  sidecar,
  initialArticleId,
  onAction,
  onCapture,
  onOpenStation,
}: Props) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(initialArticleId || 'intro-missal-1962');
  const [showComparison, setShowComparison] = useState(false);

  useEffect(() => {
    if (initialArticleId && articleById(initialArticleId)) {
      setSelectedId(initialArticleId);
    }
  }, [initialArticleId]);

  const filtered = useMemo(() => searchReferenceArticles(query), [query]);

  const activeArticle: MassReferenceArticle = useMemo(() => {
    return articleById(selectedId) ?? filtered[0] ?? allReferenceArticles()[0];
  }, [selectedId, filtered]);

  const grouped = useMemo(() => {
    return {
      introduction: filtered.filter((a) => a.group === 'introduction'),
      catechumens: filtered.filter((a) => a.group === 'catechumens'),
      faithful: filtered.filter((a) => a.group === 'faithful'),
    };
  }, [filtered]);

  const matchingStation = useMemo(
    () => (activeArticle.stationId ? MASS_ORDO.find((s) => s.id === activeArticle.stationId) ?? null : null),
    [activeArticle.stationId],
  );

  const readerSections = useMemo(
    () => articleToReaderSections(activeArticle, showComparison),
    [activeArticle, showComparison],
  );

  return (
    <div className="content mass-ref-surface">
      <div className="lib-hero">
        <div>
          <h2>1962 Mass Reference Guide</h2>
          <p>
            37 sourced ceremonial articles — 6 rite introductions plus every one of the 31 Mass stations on the Subway
            Map, with on-device Kokoro-82M English narration and optional Ordinary Form comparison.
          </p>
        </div>
        <div id="rite-profile" className="lib-hero-actions">
          <span className="work-state free-included">{MASS_REFERENCE_CORPUS.normativeRite}</span>
          <label className="lib-ready-toggle">
            <input
              type="checkbox"
              checked={showComparison}
              onChange={(e) => setShowComparison(e.target.checked)}
            />
            Compare with Ordinary Form
          </label>
        </div>
      </div>

      <div className="mass-ref-layout">
        <aside id="mass-order" className="mass-order-nav" aria-label="Mass Reference articles">
          <input
            id="mass-reference-search"
            className="lib-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search 37 articles (e.g. Ite, Canon, Lavabo)…"
            aria-label="Search Mass Reference Guide"
          />

          {grouped.introduction.length > 0 && (
            <div className="mass-order-group">
              <h4>Introductions ({grouped.introduction.length})</h4>
              <ul className="mass-order-list">
                {grouped.introduction.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      className={`mass-order-btn${activeArticle.id === a.id ? ' active' : ''}`}
                      onClick={() => setSelectedId(a.id)}
                    >
                      <span>{a.order}. {a.title}</span>
                      <small>{a.latinTitle}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {grouped.catechumens.length > 0 && (
            <div className="mass-order-group catechumens">
              <h4>Mass of the Catechumens ({grouped.catechumens.length})</h4>
              <ul className="mass-order-list">
                {grouped.catechumens.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      className={`mass-order-btn${activeArticle.id === a.id ? ' active' : ''}`}
                      onClick={() => setSelectedId(a.id)}
                    >
                      <span>{a.title}</span>
                      <small>{a.latinTitle}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {grouped.faithful.length > 0 && (
            <div className="mass-order-group faithful">
              <h4>Mass of the Faithful ({grouped.faithful.length})</h4>
              <ul className="mass-order-list">
                {grouped.faithful.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      className={`mass-order-btn${activeArticle.id === a.id ? ' active' : ''}`}
                      onClick={() => setSelectedId(a.id)}
                    >
                      <span>{a.title}</span>
                      <small>{a.latinTitle}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {filtered.length === 0 && (
            <p className="lib-empty-note">No Mass Reference articles match “{query}”.</p>
          )}
        </aside>

        <article id="reference-article" className="reference-article-host">
          <div className="reference-article-head">
            <div className="work-card-top">
              <span className="work-code">Article {activeArticle.order} of 37</span>
              {matchingStation && (
                <button
                  type="button"
                  className="lib-btn primary"
                  onClick={() => onOpenStation(matchingStation)}
                >
                  Open “{matchingStation.latin}” in Missal Reader →
                </button>
              )}
            </div>
            <h3>{activeArticle.title}</h3>
            <div className="reference-article-latin">{activeArticle.latinTitle}</div>
            <p style={{ margin: 0, color: 'var(--ink-soft)', fontSize: '0.92rem' }}>{activeArticle.summary}</p>
          </div>

          <SectionReader
            db={db}
            sections={readerSections}
            sidecar={sidecar}
            onAction={onAction}
            onCapture={onCapture}
            collapsible={false}
            baseClass="reference-reader-surface"
          />

          <section id="reference-sources" className="reference-sources-card">
            <h4>Primary Liturgical &amp; Rubrical Sources</h4>
            <ul>
              {activeArticle.sources.map((src) => (
                <li key={src}>{src}</li>
              ))}
            </ul>
            {showComparison && (
              <a
                className="reference-of-link"
                href={activeArticle.ordinaryFormLink}
                target="_blank"
                rel="noopener noreferrer"
              >
                Official Ordinary Form reference (GIRM / Vatican / USCCB) ↗
              </a>
            )}
          </section>
        </article>
      </div>
    </div>
  );
}

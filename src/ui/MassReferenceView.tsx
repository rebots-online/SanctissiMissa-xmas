import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CorpusDb } from '../core/data/corpusDb.ts';
import type { SidecarDb } from '../core/accompaniment/store.ts';
import { MASS_ORDO, type Station } from '../core/model/massOrdo.ts';
import {
  MASS_REFERENCE_CORPUS,
  allReferenceArticles,
  articleById,
  articleToReaderSections,
  referenceComparisonLines,
  searchReferenceArticles,
  type MassReferenceArticle,
} from '../core/reference/massReference.ts';
import SectionReader, { type SelectionAction } from './SectionReader.tsx';
import { placeFloatingCallout } from '../core/ui/calloutPlacement.ts';

/** §L.44.3 — how long a mouse must rest on a mapped paragraph. */
const COMPARISON_DWELL_MS = 400;

interface Props {
  db: CorpusDb;
  sidecar: SidecarDb | null;
  selectedArticleId: string;
  /** §L.44.6 — bumped on every selection, also of the same article. */
  selectionNonce: number;
  /** §L.44.3 — true while the comparison dialog is open. */
  comparisonOpen: boolean;
  onCompare: (articleId: string) => void;
  onSelectArticle: (id: string) => void;
  onAction: (a: SelectionAction) => void;
  onCapture: (c: { quote: string; quoteAlt?: string; anchor: string | null }) => void;
  onOpenStation: (station: Station) => void;
}

export default function MassReferenceView({
  db,
  sidecar,
  selectedArticleId,
  selectionNonce,
  comparisonOpen,
  onCompare,
  onSelectArticle,
  onAction,
  onCapture,
  onOpenStation,
}: Props) {
  const [query, setQuery] = useState('');
  const [hoverComparison, setHoverComparison] = useState(true);
  const surface = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const calloutEl = useRef<HTMLDivElement>(null);
  const dwell = useRef<number | null>(null);
  /** The line span the pointer is resting on, shown or pending. */
  const hoverLine = useRef<HTMLElement | null>(null);
  /** After a press or menu, stay quiet until the pointer reaches another span or re-enters. */
  const quietLine = useRef<HTMLElement | null>(null);
  const [calloutAnchor, setCalloutAnchor] = useState<HTMLElement | null>(null);
  const [calloutPlace, setCalloutPlace] = useState<{ left: number; top: number } | null>(null);

  const filtered = useMemo(() => searchReferenceArticles(query), [query]);

  const activeArticle: MassReferenceArticle = useMemo(() => {
    return articleById(selectedArticleId) ?? allReferenceArticles()[0];
  }, [selectedArticleId]);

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
    () => articleToReaderSections(activeArticle),
    [activeArticle],
  );

  const comparisonLines = useMemo(() => new Set(referenceComparisonLines(activeArticle)), [activeArticle]);

  const clearDwell = () => {
    if (dwell.current !== null) window.clearTimeout(dwell.current);
    dwell.current = null;
  };
  const hideCallout = () => {
    clearDwell();
    hoverLine.current = null;
    setCalloutAnchor(null);
    setCalloutPlace(null);
  };
  /** Hide and stay hidden for the span under the pointer (§L.44.3). */
  const quietCallout = (target: EventTarget | null) => {
    const span = target instanceof Element ? target.closest<HTMLElement>('span[data-line]') : null;
    quietLine.current = span ?? surface.current;
    hideCallout();
  };

  const onComparePointer = (e: React.PointerEvent) => {
    const target = e.target instanceof Element ? e.target : null;
    const span = target?.closest<HTMLElement>('span[data-line]') ?? null;
    if (span !== quietLine.current) quietLine.current = null;
    const section = span?.closest<HTMLElement>('section[data-nodekey]') ?? null;
    const selection = window.getSelection();
    const eligible =
      hoverComparison &&
      !comparisonOpen &&
      e.pointerType === 'mouse' &&
      e.buttons === 0 &&
      window.matchMedia('(hover: hover)').matches &&
      span !== null &&
      quietLine.current === null &&
      section?.dataset.nodekey === `ref:${activeArticle.id}` &&
      comparisonLines.has(Number(span.dataset.line)) &&
      (!selection || selection.isCollapsed);
    if (!eligible) {
      if (hoverLine.current) hideCallout();
      return;
    }
    if (hoverLine.current === span) return;
    hideCallout();
    hoverLine.current = span;
    dwell.current = window.setTimeout(() => {
      dwell.current = null;
      if (hoverLine.current === span && span.isConnected) setCalloutAnchor(span);
    }, COMPARISON_DWELL_MS);
  };

  // Leaving the article, switching the callouts off or opening the dialog removes the callout.
  useEffect(() => {
    quietLine.current = null;
    hideCallout();
    return clearDwell;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeArticle.id, hoverComparison, comparisonOpen]);

  useEffect(() => {
    const hide = () => hideCallout();
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') hideCallout(); };
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    document.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      document.removeEventListener('keydown', escape);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Measure, then place with the shared placement rule.
  useLayoutEffect(() => {
    const el = calloutEl.current;
    if (!calloutAnchor || !el) return;
    if (!calloutAnchor.isConnected) {
      setCalloutAnchor(null);
      return;
    }
    const r = calloutAnchor.getBoundingClientRect();
    const placed = placeFloatingCallout(
      { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
      { width: el.offsetWidth, height: el.offsetHeight },
      { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight, width: window.innerWidth, height: window.innerHeight },
    );
    setCalloutPlace({ left: placed.left, top: placed.top });
  }, [calloutAnchor]);

  // §L.44.6 — every selection (also a repeated one) brings the article into view.
  useLayoutEffect(() => {
    if (selectionNonce === 0) return;
    const frame = requestAnimationFrame(() => {
      const container = surface.current;
      const article = container?.querySelector<HTMLElement>('#reference-article');
      if (!container || !article) return;
      const top = container.scrollTop + (article.getBoundingClientRect().top - container.getBoundingClientRect().top) - 12;
      container.scrollTo({
        top,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
      heading.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [selectionNonce]);

  return (
    <div className="content mass-ref-surface" ref={surface}>
      <div className="lib-hero">
        <div>
          <h2>1962 Mass Reference Guide</h2>
          <p>
            37 sourced ceremonial articles — 6 rite introductions plus every one of the 31 Mass stations on the Subway
            Map, with on-device Kokoro-82M English narration and an Ordinary Form comparison for every article.
          </p>
        </div>
        <div id="rite-profile" className="lib-hero-actions">
          <span className="work-state free-included">{MASS_REFERENCE_CORPUS.normativeRite}</span>
          <label className="lib-ready-toggle of-hover-toggle">
            <input
              type="checkbox"
              checked={hoverComparison}
              onChange={(e) => setHoverComparison(e.target.checked)}
            />
            Ordinary Form callouts on hover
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
                      onClick={() => onSelectArticle(a.id)}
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
                      onClick={() => onSelectArticle(a.id)}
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
                      onClick={() => onSelectArticle(a.id)}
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
            <h3 ref={heading} tabIndex={-1}>{activeArticle.title}</h3>
            <div className="reference-article-latin">{activeArticle.latinTitle}</div>
            <p style={{ margin: 0, color: 'var(--ink-soft)', fontSize: '0.92rem' }}>{activeArticle.summary}</p>
          </div>

          <div
            className="reference-compare-host"
            onPointerMove={onComparePointer}
            onPointerOver={onComparePointer}
            onPointerLeave={() => { quietLine.current = null; hideCallout(); }}
            onPointerDownCapture={(e) => quietCallout(e.target)}
            onContextMenuCapture={(e) => quietCallout(e.target)}
          >
            <SectionReader
              db={db}
              sections={readerSections}
              sidecar={sidecar}
              onAction={onAction}
              onCapture={onCapture}
              contextActions={({ nodeKey }) =>
                nodeKey === `ref:${activeArticle.id}` || nodeKey === `ref:${activeArticle.id}/ordinary-form`
                  ? [{ label: 'Compare with Ordinary Form', run: () => onCompare(activeArticle.id) }]
                  : []
              }
              suppressCallout={calloutAnchor !== null}
              collapsible={false}
              baseClass="reference-reader-surface"
            />
          </div>

          <section id="reference-sources" className="reference-sources-card">
            <h4>Primary Liturgical &amp; Rubrical Sources</h4>
            <ul>
              {activeArticle.sources.map((src) => (
                <li key={src}>{src}</li>
              ))}
            </ul>
            <a
              className="reference-of-link"
              href={activeArticle.ordinaryFormLink}
              target="_blank"
              rel="noopener noreferrer"
            >
              Official Ordinary Form reference (GIRM / Vatican / USCCB) ↗
            </a>
          </section>
        </article>
      </div>
      {calloutAnchor &&
        createPortal(
          <div
            ref={calloutEl}
            className="reference-of-callout"
            role="tooltip"
            style={{
              left: calloutPlace?.left ?? 0,
              top: calloutPlace?.top ?? 0,
              visibility: calloutPlace ? 'visible' : 'hidden',
            }}
          >
            <strong>Ordinary Form comparison</strong>
            <p>{activeArticle.ordinaryFormNote}</p>
            <small>Right-click for the full comparison and official source</small>
          </div>,
          document.body,
        )}
    </div>
  );
}

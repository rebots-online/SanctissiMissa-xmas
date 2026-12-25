import { useEffect, useMemo, useRef, useState } from 'react';
import type { CorpusDb } from '../../core/data/corpusDb.ts';
import type { SidecarDb } from '../../core/accompaniment/store.ts';
import { hasInstalledFullText } from '../../core/library/catalogue.ts';
import { editionSections, validateEditionContent } from '../../core/library/content.ts';
import { debugEvent } from '../../core/diagnostics/store.ts';
import { canonicalJson, sha256Hex, type EditionInstaller } from '../../core/library/download.ts';
import type { LibraryMediaBackend } from '../../core/library/media.ts';
import type { RecordingController } from '../../core/library/recording.ts';
import type { LibraryStore } from '../../core/library/store.ts';
import type { EditionContent } from '../../core/library/types.ts';
import SectionReader, { type SelectionAction } from '../SectionReader.tsx';
import StudyTools from './StudyTools.tsx';
import RecordingPanel from './RecordingPanel.tsx';
import HaydockReader from './HaydockReader.tsx';
import { HAYDOCK_EDITION_ID } from '../../core/library/haydock.ts';

interface Props {
  db: CorpusDb;
  sidecar: SidecarDb | null;
  editionId: string;
  initialSectionId?: string;
  store: LibraryStore;
  media: LibraryMediaBackend;
  installer: EditionInstaller;
  recordingController: RecordingController;
  onAction: (a: SelectionAction) => void;
  onCapture: (c: { quote: string; quoteAlt?: string; anchor: string | null }) => void;
  onBack: () => void;
}


export default function LibraryReader(props: Props) {
  if (props.editionId === HAYDOCK_EDITION_ID) return <HaydockReader {...props} />;
  return <PackagedLibraryReader {...props} />;
}

function PackagedLibraryReader({
  db,
  sidecar,
  editionId,
  initialSectionId,
  store,
  media,
  installer,
  recordingController,
  onAction,
  onCapture,
  onBack,
}: Props) {
  const [content, setContent] = useState<EditionContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string>(initialSectionId ?? '');
  const [storeVersion, setStoreVersion] = useState(0);
  const [openNonce, setOpenNonce] = useState(0);
  const readerRef = useRef<HTMLDivElement>(null);
  const scrollOnLoad = useRef(false);

  useEffect(() => store.subscribe(() => setStoreVersion((v) => v + 1)), [store]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    setContent(null);
    (async () => {
      try {
        const installed = store.getInstalled(editionId);
        if (!hasInstalledFullText(installed)) {
          throw new Error('Complete edition not yet installed and verified. Historical bytes and ownership are preserved.');
        }
        const loaded = await media.getEdition(editionId);
        if (!alive) return;
        if (!loaded) {
          throw new Error(`Edition "${editionId}" is not installed on this device yet.`);
        } else {
          const validated = validateEditionContent(loaded);
          if (validated.editionId !== editionId) throw new Error('Installed edition identity does not match the requested edition');
          if (await sha256Hex(new TextEncoder().encode(canonicalJson(validated))) !== installed?.sha256) {
            throw new Error('Cached edition bytes no longer match reviewed complete-work digest');
          }
          if (!alive) return;
          const saved = store.getProgress(editionId)?.sectionId;
          const resumeTarget =
            (initialSectionId && validated.sections.some((s) => s.id === initialSectionId) && initialSectionId) ||
            (saved && validated.sections.some((s) => s.id === saved) && saved);
          const target = resumeTarget || validated.sections[0].id;
          scrollOnLoad.current = Boolean(resumeTarget);
          setContent(validated);
          setActiveSectionId(target);
        }
      } catch (err) {
        if (alive) {
          setContent(null);
          setError(err instanceof Error ? err.message : String(err));
          debugEvent('library', 'edition.open.error', { editionId, error: err }, 'error');
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [editionId, initialSectionId, media, installer, store, loadAttempt]);

  const sections = useMemo(() => (content ? editionSections(content) : []), [content]);

  const activeSection = useMemo(() => {
    if (!content) return null;
    return content.sections.find((s) => s.id === activeSectionId) ?? content.sections[0] ?? null;
  }, [content, activeSectionId]);

  const bookmarks = useMemo(() => {
    void storeVersion;
    return store.bookmarksFor(editionId);
  }, [store, editionId, storeVersion]);

  const recordings = useMemo(() => {
    void storeVersion;
    return store.recordingsFor(editionId);
  }, [store, editionId, storeVersion]);

  // Restore requested/saved sections after actual reader mount, as well as
  // subsequent TOC jumps. A selection before mount has no DOM target yet.
  useEffect(() => {
    if (loading || !content || !activeSectionId || (!openNonce && !scrollOnLoad.current)) return;
    const frame = requestAnimationFrame(() => {
      const target = Array.from(readerRef.current?.querySelectorAll<HTMLElement>('section[data-section]') ?? [])
        .find(el => el.dataset.section === activeSectionId);
      target?.scrollIntoView({ behavior: openNonce ? 'smooth' : 'auto', block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [content, loading, activeSectionId, openNonce]);

  const jumpToSection = (sectionId: string) => {
    if (!content) return;
    const idx = content.sections.findIndex(s => s.id === sectionId);
    if (idx < 0) {
      debugEvent('library', 'edition.section.missing', { editionId, sectionId }, 'warn');
      return;
    }
    setActiveSectionId(sectionId);
    setOpenNonce((n) => n + 1);
    const pct = Math.round(((idx + 1) / content.sections.length) * 100);
    void store.setProgress({
      editionId: content.editionId,
      sectionId,
      percent: pct,
      updatedAt: new Date().toISOString(),
    });
  };

  if (loading) {
    return (
      <div className="content library-surface">
        <p>Opening edition…</p>
      </div>
    );
  }

  if (error || !content || !activeSection) {
    return (
      <div className="content library-surface">
        <div className="lib-hero">
          <div>
            <h2>Edition Unavailable</h2>
            <p>{error ?? 'This edition could not be loaded.'}</p>
          </div>
          <div className="lib-hero-actions">
            <button type="button" className="lib-btn primary" onClick={() => setLoadAttempt(n => n + 1)}>Retry edition</button>
            <button type="button" className="lib-btn" onClick={onBack}>← Back to My Library</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="content library-surface">
      <div className="lib-hero">
        <div>
          <span className="work-code">{content.catalogueId} · v{content.version} · Offline Edition</span>
          <h2>{content.title}</h2>
          <p>{content.author} — {content.provenance}</p>
        </div>
        <div className="lib-hero-actions">
          <button type="button" className="lib-btn" onClick={onBack}>
            ← My Library
          </button>
        </div>
      </div>

      <div className="book-reader-shell">
        <nav id="book-toc" className="book-toc-panel" aria-label="Book table of contents">
          <h4>Contents ({content.sections.length})</h4>
          <ul className="book-toc-list">
            {content.sections.map((sec) => (
              <li key={sec.id}>
                <button
                  type="button"
                  className={`book-toc-btn${activeSection.id === sec.id ? ' active' : ''}`}
                  onClick={() => jumpToSection(sec.id)}
                >
                  {sec.title}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div id="book-reader-host">
          <SectionReader
            db={db}
            sections={sections}
            sidecar={sidecar}
            onAction={onAction}
            onCapture={onCapture}
            baseClass="book-reader-surface"
            rootRef={readerRef}
            openAnchor={activeSection.id}
            openNonce={openNonce}
          />
        </div>

        <aside id="reader-tools" className="book-tools-rail" aria-label="Study tools">
          <StudyTools
            editionId={content.editionId}
            currentSectionId={activeSection.id}
            currentSectionTitle={activeSection.title}
            store={store}
            bookmarks={bookmarks}
            onJumpSection={jumpToSection}
            onChanged={() => setStoreVersion((v) => v + 1)}
          />
          <RecordingPanel
            editionId={content.editionId}
            currentSectionId={activeSection.id}
            currentSectionTitle={activeSection.title}
            controller={recordingController}
            media={media}
            recordings={recordings}
            onChanged={() => setStoreVersion((v) => v + 1)}
          />
        </aside>
      </div>
    </div>
  );
}

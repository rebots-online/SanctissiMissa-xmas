import { useEffect, useMemo, useRef, useState } from 'react';
import includedRaw from '../../../content/library/included.json';
import type { CorpusDb } from '../../core/data/corpusDb.ts';
import type { SidecarDb } from '../../core/accompaniment/store.ts';
import { editionSections } from '../../core/library/content.ts';
import type { EditionInstaller, IncludedBundleEntry } from '../../core/library/download.ts';
import type { LibraryMediaBackend } from '../../core/library/media.ts';
import type { RecordingController } from '../../core/library/recording.ts';
import type { LibraryStore } from '../../core/library/store.ts';
import type { EditionContent } from '../../core/library/types.ts';
import SectionReader, { type SelectionAction } from '../SectionReader.tsx';
import StudyTools from './StudyTools.tsx';
import RecordingPanel from './RecordingPanel.tsx';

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

const INCLUDED_ENTRIES = (includedRaw as { editions: IncludedBundleEntry[] }).editions;

export default function LibraryReader({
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
  const [error, setError] = useState<string | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string>(initialSectionId ?? '');
  const [storeVersion, setStoreVersion] = useState(0);
  const [openNonce, setOpenNonce] = useState(0);
  const readerRef = useRef<HTMLDivElement>(null);

  useEffect(() => store.subscribe(() => setStoreVersion((v) => v + 1)), [store]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        let loaded = await media.getEdition(editionId);
        if (!loaded) {
          const bundled = INCLUDED_ENTRIES.find((e) => e.editionId === editionId);
          if (bundled) {
            await installer.installIncluded(bundled);
            loaded = await media.getEdition(editionId);
          }
        }
        if (!alive) return;
        if (!loaded) {
          setError(`Edition "${editionId}" is not installed on this device yet.`);
          setContent(null);
        } else {
          setContent(loaded);
          const saved = store.getProgress(editionId)?.sectionId;
          const target =
            (initialSectionId && loaded.sections.some((s) => s.id === initialSectionId) && initialSectionId) ||
            (saved && loaded.sections.some((s) => s.id === saved) && saved) ||
            loaded.sections[0].id;
          setActiveSectionId(target);
        }
      } catch (err) {
        if (alive) setError((err as Error).message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [editionId, initialSectionId, media, installer, store]);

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

  const jumpToSection = (sectionId: string) => {
    setActiveSectionId(sectionId);
    setOpenNonce((n) => n + 1);
    if (content) {
      const idx = Math.max(0, content.sections.findIndex((s) => s.id === sectionId));
      const pct = Math.round(((idx + 1) / Math.max(1, content.sections.length)) * 100);
      void store.setProgress({
        editionId: content.editionId,
        sectionId,
        percent: pct,
        updatedAt: new Date().toISOString(),
      });
    }
    requestAnimationFrame(() => {
      const target = readerRef.current?.querySelector(`section[data-section="${CSS.escape(sectionId)}"]`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
          <button type="button" className="lib-btn primary" onClick={onBack}>
            ← Back to My Library
          </button>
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

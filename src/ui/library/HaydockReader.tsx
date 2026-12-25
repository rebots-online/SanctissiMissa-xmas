import { useEffect, useMemo, useRef, useState } from 'react';
import type { CorpusDb, HaydockChapterIndexEntry } from '../../core/data/corpusDb.ts';
import type { SidecarDb } from '../../core/accompaniment/store.ts';
import { HAYDOCK_EDITION_ID, HAYDOCK_TITLE, HAYDOCK_AUTHOR, HAYDOCK_PROVENANCE, haydockSectionId, haydockBlockId } from '../../core/library/haydock.ts';
import { debugEvent } from '../../core/diagnostics/store.ts';
import type { LibraryMediaBackend } from '../../core/library/media.ts';
import type { RecordingController } from '../../core/library/recording.ts';
import type { LibraryStore } from '../../core/library/store.ts';
import SectionReader, { type ReaderSection, type SelectionAction } from '../SectionReader.tsx';
import StudyTools from './StudyTools.tsx';
import RecordingPanel from './RecordingPanel.tsx';

interface Props {
  db: CorpusDb;
  sidecar: SidecarDb | null;
  initialSectionId?: string;
  store: LibraryStore;
  media: LibraryMediaBackend;
  recordingController: RecordingController;
  onAction: (a: SelectionAction) => void;
  onCapture: (c: { quote: string; quoteAlt?: string; anchor: string | null }) => void;
  onBack: () => void;
}
type Chapter = HaydockChapterIndexEntry & { id: string };
type Loaded = { section: ReaderSection; blockLines: Map<string, number> };

export default function HaydockReader({ db, sidecar, initialSectionId, store, media, recordingController, onAction, onCapture, onBack }: Props) {
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [activeId, setActiveId] = useState('');
  const [blockId, setBlockId] = useState<string>();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [jumpNonce, setJumpNonce] = useState(0);
  const [storeVersion, setStoreVersion] = useState(0);
  const readerRef = useRef<HTMLDivElement>(null);
  useEffect(() => store.subscribe(() => setStoreVersion(v => v + 1)), [store]);

  // The edition and every prior chapter/block anchor live in the same
  // sidecar. Never install or prefer the old curated sample.
  useEffect(() => {
    setLoading(true);
    setError(null);
    setLoaded(null);
    try {
      const index = db.haydockChapterIndex().map(c => ({ ...c, id: haydockSectionId(c.book, c.chapter) }));
      const saved = store.getProgress(HAYDOCK_EDITION_ID);
      const requested = initialSectionId || saved?.sectionId;
      const target = index.find(c => c.id === requested) ?? index[0];
      if (!target) throw new Error('No Haydock chapters are present in the local corpus.');
      setChapters(index);
      setActiveId(target.id);
      setBlockId(target.id === saved?.sectionId && !initialSectionId ? saved?.blockId : undefined);
    } catch (err) {
      setChapters([]);
      setError(err instanceof Error ? err.message : String(err));
      debugEvent('library', 'haydock.index.error', { error: err }, 'error');
      setLoading(false);
    }
  }, [db, store, initialSectionId, retry]);

  const active = chapters.find(c => c.id === activeId);
  useEffect(() => {
    if (!active) return;
    setLoading(true);
    setLoaded(null);
    setError(null);
    try {
      const blocks = db.haydockChapter(active.book, active.chapter);
      if (!blocks.length || blocks.length !== active.blockCount) throw new Error('Haydock chapter did not match its local corpus index.');
      const blockLines = new Map<string, number>();
      const quoteKeys: string[] = [];
      const lines: string[] = [];
      for (const block of blocks) {
        const id = haydockBlockId(active.book, active.chapter, block.verseStart);
        blockLines.set(id, lines.length);
        blockLines.set(block.key, lines.length);
        quoteKeys.push(`book:${HAYDOCK_EDITION_ID}/${active.id}#${id}`, block.key);
        lines.push(block.citation, ...block.text.split('\n'), '');
      }
      lines.pop();
      setLoaded({ blockLines, section: {
        anchor: active.id, nodeKey: `book:${HAYDOCK_EDITION_ID}/${active.id}`, quoteKeys,
        title: `${active.bookTitle}, Chapter ${active.chapter}`, meta: `${blocks.length} commentary notes · Haydock 1883`,
        latin: null, english: lines.join('\n'), sectionClass: 'library-section-monolingual',
      } });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      debugEvent('library', 'haydock.chapter.error', { activeId, error: err }, 'error');
    } finally { setLoading(false); }
  }, [db, active, activeId, retry]);

  // A saved legacy block begins at the same verse-start key as the actual
  // corpus. Scroll only after active chapter and its text lines are mounted.
  useEffect(() => {
    if (!loaded || loaded.section.anchor !== activeId || loading) return;
    const frame = requestAnimationFrame(() => {
      const line = blockId && loaded.blockLines.get(blockId);
      const root = readerRef.current;
      const target = typeof line === 'number' ? root?.querySelector<HTMLElement>(`span[data-line="${line}"]`) : root?.querySelector<HTMLElement>('section[data-section]');
      target?.scrollIntoView({ block: 'start', behavior: 'auto' });
    });
    return () => cancelAnimationFrame(frame);
  }, [loaded, loading, activeId, blockId, jumpNonce]);

  const jumpToSection = (sectionId: string, nextBlockId?: string) => {
    const target = chapters.find(c => c.id === sectionId);
    if (!target) {
      debugEvent('library', 'haydock.anchor.missing', { sectionId, blockId: nextBlockId }, 'warn');
      return;
    }
    // Progress and annotations from the sample are preserved, using its exact
    // IDs for the five old chapters and eleven old verse starts.
    if (target.id !== activeId) setLoading(true);
    setActiveId(target.id);
    setBlockId(nextBlockId);
    setJumpNonce(n => n + 1);
    const idx = chapters.indexOf(target);
    void store.setProgress({ editionId: HAYDOCK_EDITION_ID, sectionId: target.id, blockId: nextBlockId,
      percent: Math.round((idx + 1) / chapters.length * 100), updatedAt: new Date().toISOString() });
  };

  const groups = useMemo(() => {
    const byBook = new Map<string, { book: string; title: string; chapters: Chapter[] }>();
    for (const chapter of chapters) {
      let group = byBook.get(chapter.book);
      if (!group) { group = { book: chapter.book, title: chapter.bookTitle, chapters: [] }; byBook.set(chapter.book, group); }
      group.chapters.push(chapter);
    }
    return [...byBook.values()];
  }, [chapters]);
  void storeVersion;
  const bookmarks = store.bookmarksFor(HAYDOCK_EDITION_ID);
  const recordings = store.recordingsFor(HAYDOCK_EDITION_ID);
  const activeIndex = chapters.findIndex(c => c.id === activeId);

  if (error) return <div className="content library-surface"><div className="lib-hero"><div><h2>Haydock corpus unavailable</h2><p>{error}</p><p>The historical sample is not shown as the full edition.</p></div><div className="lib-hero-actions"><button type="button" className="lib-btn primary" onClick={() => setRetry(n => n + 1)}>Retry corpus</button><button type="button" className="lib-btn" onClick={onBack}>← My Library</button></div></div></div>;
  if (!active) return <div className="content library-surface"><p role="status">Opening Haydock corpus…</p></div>;
  const sectionTitle = `${active.bookTitle}, Chapter ${active.chapter}`;
  return <div className="content library-surface">
    <div className="lib-hero">
      <div><span className="work-code">C002 · Free · Offline corpus</span><h2>{HAYDOCK_TITLE}</h2><p>{HAYDOCK_AUTHOR} — {HAYDOCK_PROVENANCE}</p></div>
      <div className="lib-hero-actions"><button type="button" className="lib-btn" onClick={onBack}>← My Library</button></div>
    </div>
    <div className="book-reader-shell">
      <nav id="book-toc" className="book-toc-panel" aria-label="Haydock table of contents">
        <h4>Contents ({groups.length} books · {chapters.length} chapters)</h4>
        <label>Book <select aria-label="Haydock book" value={active.book} onChange={e => { const c = chapters.find(ch => ch.book === e.target.value); if (c) jumpToSection(c.id); }}>
          {groups.map(group => <option key={group.book} value={group.book}>{group.title}</option>)}
        </select></label>
        <label>Chapter <select aria-label="Haydock chapter" value={active.id} onChange={e => jumpToSection(e.target.value)}>
          {groups.find(group => group.book === active.book)?.chapters.map(chapter => <option key={chapter.id} value={chapter.id}>{chapter.chapter}</option>)}
        </select></label>
        <div className="lib-hero-actions">
          <button type="button" className="lib-btn" disabled={activeIndex <= 0} onClick={() => jumpToSection(chapters[activeIndex - 1].id)}>‹ Previous</button>
          <button type="button" className="lib-btn" disabled={activeIndex < 0 || activeIndex >= chapters.length - 1} onClick={() => jumpToSection(chapters[activeIndex + 1].id)}>Next ›</button>
        </div>
      </nav>
      <div id="book-reader-host">
        {loading || !loaded || loaded.section.anchor !== active.id ? <p role="status">Opening chapter…</p> :
          <SectionReader db={db} sections={[loaded.section]} sidecar={sidecar} onAction={onAction} onCapture={onCapture} baseClass="book-reader-surface" rootRef={readerRef} openAnchor={active.id} openNonce={jumpNonce} collapsible={false} />}
      </div>
      <aside id="reader-tools" className="book-tools-rail" aria-label="Study tools">
        <StudyTools editionId={HAYDOCK_EDITION_ID} currentSectionId={active.id} currentSectionTitle={sectionTitle} store={store} bookmarks={bookmarks} onJumpSection={jumpToSection} onChanged={() => setStoreVersion(v => v + 1)} />
        <RecordingPanel editionId={HAYDOCK_EDITION_ID} currentSectionId={active.id} currentSectionTitle={sectionTitle} controller={recordingController} media={media} recordings={recordings} onChanged={() => setStoreVersion(v => v + 1)} />
      </aside>
    </div>
  </div>;
}

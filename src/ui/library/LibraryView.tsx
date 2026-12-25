import { useEffect, useMemo, useRef, useState } from 'react';
import includedRaw from '../../../content/library/included.json';
import editionsRaw from '../../../content/library/editions.json';
import { normalizeSearch } from '../../core/library/catalogue.ts';
import type { EditionInstaller, IncludedBundleEntry } from '../../core/library/download.ts';
import type { LibraryStore } from '../../core/library/store.ts';
import type { DownloadProgress, PublishedEditionDescriptor } from '../../core/library/types.ts';
import { mergeRemoteEditions } from '../../core/entitlements/api.ts';
import { useEntitlements } from '../../core/entitlements/index.ts';

interface Props {
  store: LibraryStore;
  installer: EditionInstaller;
  onOpenEdition: (editionId: string) => void;
  onOpenBookstore: () => void;
}

const INCLUDED_ENTRIES = (includedRaw as { editions: IncludedBundleEntry[] }).editions;
const BUNDLED_EDITIONS = (editionsRaw as { editions: PublishedEditionDescriptor[] }).editions;

export default function LibraryView({
  store,
  installer,
  onOpenEdition,
  onOpenBookstore,
}: Props) {
  const [query, setQuery] = useState('');
  const [version, setVersion] = useState(0);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [failedEditionId, setFailedEditionId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);
  const { state: entitlements, controller: entController } = useEntitlements();

  useEffect(() => {
    const unsub = store.subscribe(() => setVersion((v) => v + 1));
    return () => {
      unsub();
      downloadAbortRef.current?.abort();
    };
  }, [store]);

  const installed = useMemo(() => {
    void version;
    return store.installedList();
  }, [store, version]);

  const filtered = useMemo(() => {
    const q = normalizeSearch(query);
    if (!q) return installed;
    return installed.filter((r) =>
      normalizeSearch(`${r.title} ${r.author} ${r.catalogueId} ${r.editionId}`).includes(q),
    );
  }, [installed, query]);

  const notYetInstalledIncluded = useMemo(() => {
    void version;
    return INCLUDED_ENTRIES.filter((entry) => !store.getInstalled(entry.editionId));
  }, [store, version]);

  const notYetInstalledOwned = useMemo(() => {
    void version;
    const active = new Set(entitlements.activeEntitlements);
    if (active.size === 0) return [];
    const merged = mergeRemoteEditions(BUNDLED_EDITIONS, entitlements.remoteCatalogue?.editions);
    return merged.filter(
      (ed) =>
        !ed.bundledIncluded &&
        !store.getInstalled(ed.editionId) &&
        ed.entitlementKey !== null &&
        (active.has(ed.entitlementKey) || active.has('study_library_all')),
    );
  }, [store, version, entitlements.activeEntitlements, entitlements.remoteCatalogue]);

  const installIncluded = async (entry: IncludedBundleEntry) => {
    setMessage(null);
    setFailedEditionId(null);
    try {
      await installer.installIncluded(entry, setProgress);
      setProgress(null);
      setMessage(`${entry.content.title} is ready offline.`);
    } catch (err) {
      setProgress(null);
      setMessage((err as Error).message);
    }
  };

  const installOwnedRemote = async (editionId: string) => {
    setMessage(null);
    setFailedEditionId(null);
    if (!entController.api.configured) {
      setMessage('Bookstore delivery server is not configured for this build yet.');
      return;
    }
    downloadAbortRef.current?.abort();
    const abort = new AbortController();
    downloadAbortRef.current = abort;
    try {
      const fetcher = entController.api.createEditionFetcher(entitlements.downloadToken, abort.signal);
      const rec = await installer.installRemote(editionId, fetcher, setProgress, abort.signal);
      downloadAbortRef.current = null;
      setProgress(null);
      setMessage(`${rec.title} verified and ready offline.`);
    } catch (err) {
      downloadAbortRef.current = null;
      setProgress(null);
      if ((err as Error).name === 'AbortError') {
        setMessage('Download cancelled.');
      } else {
        setFailedEditionId(editionId);
        setMessage((err as Error).message);
      }
    }
  };

  const uninstall = async (editionId: string, title: string) => {
    setMessage(null);
    await installer.uninstallEdition(editionId);
    setMessage(`Removed offline text for ${title}. Your bookmarks, notes, and voice memos remain intact.`);
  };

  return (
    <div className="content library-surface">
      <div className="lib-hero">
        <div>
          <h2>My Library</h2>
          <p>
            Your installed offline study editions, reading progress, bookmarks, and local voice memos. Every English
            book supports on-device Kokoro-82M narration with glowing karaoke word-highlight.
          </p>
        </div>
        <div className="lib-hero-actions">
          <button type="button" className="lib-btn primary" onClick={onOpenBookstore}>
            Browse Bookstore (61 works)
          </button>
        </div>
      </div>

      <div style={{ marginBottom: 16 }}>
        <input
          id="library-search"
          className="lib-search-input"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter your installed editions by title or author…"
          aria-label="Search My Library"
        />
      </div>

      {(message || progress) && (
        <div className="lib-status-banner" style={{ marginBottom: 14 }}>
          {progress ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <span>
                {progress.phase}: {progress.editionId} (
                {progress.bytesTotal > 0
                  ? `${Math.min(100, Math.round((progress.bytesReceived / progress.bytesTotal) * 100))}%`
                  : `${progress.bytesReceived} B`}
                )
              </span>
              <button
                type="button"
                className="lib-btn"
                onClick={() => {
                  downloadAbortRef.current?.abort();
                  downloadAbortRef.current = null;
                  setProgress(null);
                }}
              >
                Cancel
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <span>{message}</span>
              {failedEditionId && (
                <button
                  type="button"
                  className="lib-btn"
                  onClick={() => void installOwnedRemote(failedEditionId)}
                >
                  Retry download
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div id="library-grid" className="library-grid">
        {filtered.map((rec) => {
          const prog = store.getProgress(rec.editionId);
          const bms = store.bookmarksFor(rec.editionId);
          const recs = store.recordingsFor(rec.editionId);
          const pct = prog?.percent ?? 0;
          return (
            <article key={rec.editionId} className="shelf-card">
              <div className="work-card-top">
                <span className="work-code">{rec.catalogueId} · v{rec.version}</span>
                <span className={`work-state ${rec.access === 'free' ? 'free-included' : 'owned'}`}>
                  {rec.access === 'free' ? 'Free · included' : 'Owned'}
                </span>
              </div>
              <h3>{rec.title}</h3>
              <div className="shelf-meta">{rec.author}</div>
              <div className="shelf-progress" aria-label={`Reading progress ${pct}%`}>
                <div className="shelf-progress-fill" style={{ width: `${pct}%` }} />
              </div>
              <div className="shelf-stats">
                <span>{pct}% read</span>
                <span>{bms.length} bookmark{bms.length === 1 ? '' : 's'}</span>
                <span>{recs.length} voice memo{recs.length === 1 ? '' : 's'}</span>
                <span>{(rec.byteLength / 1024).toFixed(1)} KB offline</span>
              </div>
              <div className="shelf-actions">
                <button
                  type="button"
                  className="lib-btn primary"
                  onClick={() => onOpenEdition(rec.editionId)}
                >
                  Open Reader
                </button>
                <button
                  type="button"
                  className="lib-btn"
                  onClick={() => void uninstall(rec.editionId, rec.title)}
                >
                  Remove text
                </button>
              </div>
            </article>
          );
        })}

        {filtered.length === 0 && installed.length === 0 && (
          <article className="shelf-card">
            <h3>Start with Haydock Catholic Bible Commentary</h3>
            <p className="shelf-meta">
              Included permanently free in SanctissiMissa v3.0 — install offline below or browse the Bookstore.
            </p>
            <div className="shelf-actions">
              {INCLUDED_ENTRIES[0] && (
                <button
                  type="button"
                  className="lib-btn primary"
                  onClick={() =>
                    void installIncluded(INCLUDED_ENTRIES[0]).then(() =>
                      onOpenEdition(INCLUDED_ENTRIES[0].editionId),
                    )
                  }
                >
                  Install Free Haydock &amp; Read
                </button>
              )}
              <button type="button" className="lib-btn" onClick={onOpenBookstore}>
                Open Bookstore
              </button>
            </div>
          </article>
        )}
      </div>

      <section id="download-manager" className="download-manager-box" aria-label="Offline download manager">
        <h3>Offline Storage &amp; Available Downloads</h3>
        {notYetInstalledIncluded.length > 0 || notYetInstalledOwned.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {notYetInstalledIncluded.map((entry) => (
              <div key={entry.editionId} className="lib-modal-row">
                <div>
                  <strong>{entry.content.title}</strong>
                  <div className="lib-empty-note" style={{ margin: 0 }}>
                    {entry.content.author} · Permanently free bundled edition
                  </div>
                </div>
                <button
                  type="button"
                  className="lib-btn primary"
                  onClick={() => void installIncluded(entry)}
                >
                  Install Offline
                </button>
              </div>
            ))}
            {notYetInstalledOwned.map((ed) => (
              <div key={ed.editionId} className="lib-modal-row">
                <div>
                  <strong>{ed.title}</strong>
                  <div className="lib-empty-note" style={{ margin: 0 }}>
                    {ed.author} · Owned edition ready to download offline
                  </div>
                </div>
                <button
                  type="button"
                  className="lib-btn primary"
                  onClick={() => void installOwnedRemote(ed.editionId)}
                >
                  Download Offline
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="lib-empty-note" style={{ margin: 0 }}>
            All available editions are installed offline ({installed.length} edition{installed.length === 1 ? '' : 's'} ready).
            Removing an edition frees storage while preserving all bookmarks, highlights, notes, and local voice memos.
          </p>
        )}
      </section>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import editionsRaw from '../../../content/library/editions.json';
import { completeEditionAvailable, hasInstalledFullText, normalizeSearch } from '../../core/library/catalogue.ts';
import { HAYDOCK_EDITION_ID, HAYDOCK_TITLE, HAYDOCK_AUTHOR } from '../../core/library/haydock.ts';
import type { EditionInstaller } from '../../core/library/download.ts';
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
    const abort = new AbortController();
    void entController.refreshCatalogue(abort.signal);
    return () => {
      abort.abort();
      unsub();
      downloadAbortRef.current?.abort();
    };
  }, [store, entController]);

  const installed = useMemo(() => {
    void version;
    return store.installedList().filter(rec => rec.editionId !== HAYDOCK_EDITION_ID);
  }, [store, version]);

  const filtered = useMemo(() => {
    const q = normalizeSearch(query);
    if (!q) return installed;
    return installed.filter((r) =>
      normalizeSearch(`${r.title} ${r.author} ${r.catalogueId} ${r.editionId}`).includes(q),
    );
  }, [installed, query]);

  const merged = useMemo(() => mergeRemoteEditions(BUNDLED_EDITIONS, entitlements.remoteCatalogue?.editions),
    [entitlements.remoteCatalogue]);
  const owned = useMemo(() => {
    void version;
    const active = new Set([...entitlements.activeEntitlements, ...entitlements.permanentEntitlements]);
    return merged.filter((ed) => ed.catalogueId !== 'C002' && ed.entitlementKey !== null &&
      (active.has(ed.entitlementKey) || active.has('study_library_all')) &&
      !hasInstalledFullText(store.getInstalled(ed.editionId)));
  }, [store, version, merged, entitlements.activeEntitlements, entitlements.permanentEntitlements]);
  const notYetInstalledOwned = owned.filter(completeEditionAvailable);
  const heldOwned = owned.filter((ed) => !completeEditionAvailable(ed) && !store.getInstalled(ed.editionId));
  const approvedInstalledCount = installed.filter(hasInstalledFullText).length;

  const installOwnedRemote = async (editionId: string) => {
    setMessage(null);
    setFailedEditionId(null);
    if (!completeEditionAvailable(merged.find((ed) => ed.editionId === editionId))) {
      setMessage('Complete edition not yet available. Ownership remains recorded; no new charge.');
      return;
    }
    if (!entController.api.configured) {
      setMessage('Bookstore delivery server is not configured for this build yet.');
      return;
    }
    downloadAbortRef.current?.abort();
    const abort = new AbortController();
    downloadAbortRef.current = abort;
    try {
      let token = entController.snapshot().downloadToken;
      if (!token) {
        await entController.restorePurchases();
        token = entController.snapshot().downloadToken;
        if (!token) throw new Error('Restore purchases to verify ownership before downloading the complete edition.');
      }
      const fetcher = entController.api.createEditionFetcher(token, abort.signal);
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
            Browse Bookstore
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
        {normalizeSearch(`${HAYDOCK_TITLE} ${HAYDOCK_AUTHOR} C002 ${HAYDOCK_EDITION_ID}`).includes(normalizeSearch(query)) && (
          <article className="shelf-card">
            <div className="work-card-top"><span className="work-code">C002 · Offline corpus</span><span className="work-state free-included">Free · included</span></div>
            <h3>{HAYDOCK_TITLE}</h3><div className="shelf-meta">{HAYDOCK_AUTHOR} · 1883 edition</div>
            <div className="shelf-progress" aria-label={`Reading progress ${store.getProgress(HAYDOCK_EDITION_ID)?.percent ?? 0}%`}><div className="shelf-progress-fill" style={{ width: `${store.getProgress(HAYDOCK_EDITION_ID)?.percent ?? 0}%` }} /></div>
            <div className="shelf-stats"><span>{store.getProgress(HAYDOCK_EDITION_ID)?.percent ?? 0}% read</span><span>{store.bookmarksFor(HAYDOCK_EDITION_ID).length} bookmarks</span><span>{store.recordingsFor(HAYDOCK_EDITION_ID).length} voice memos</span></div>
            <div className="shelf-actions"><button type="button" className="lib-btn primary" onClick={() => onOpenEdition(HAYDOCK_EDITION_ID)}>Open Reader</button></div>
          </article>
        )}
        {filtered.map((rec) => {
          const ready = hasInstalledFullText(rec);
          const prog = store.getProgress(rec.editionId);
          const bms = store.bookmarksFor(rec.editionId);
          const recs = store.recordingsFor(rec.editionId);
          const pct = prog?.percent ?? 0;
          return (
            <article key={rec.editionId} className="shelf-card">
              <div className="work-card-top">
                <span className="work-code">{rec.catalogueId} · v{rec.version}</span>
                <span className={`work-state ${rec.access === 'free' ? 'free-included' : 'owned'}`}>
                  {!ready ? 'Held · complete edition not ready' : rec.access === 'free' ? 'Free · included' : 'Owned'}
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
                {ready ? <button
                  type="button"
                  className="lib-btn primary"
                  onClick={() => onOpenEdition(rec.editionId)}
                >
                  Open Reader
                </button> : <span>Historical bytes preserved; complete edition not yet installed.</span>}
                {ready && <button
                  type="button"
                  className="lib-btn"
                  onClick={() => void uninstall(rec.editionId, rec.title)}
                >
                  Remove text
                </button>}
              </div>
            </article>
          );
        })}

      </div>

      <section id="download-manager" className="download-manager-box" aria-label="Offline download manager">
        <h3>Offline Storage &amp; Available Downloads</h3>
        {notYetInstalledOwned.length > 0 || heldOwned.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {heldOwned.map((ed) => (
              <div key={ed.editionId} className="lib-modal-row">
                <div><strong>{ed.title}</strong><div>Owned · awaiting complete edition. No new charge.</div></div>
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
            {approvedInstalledCount + 1} complete editions available offline, including the free Haydock corpus.
            Removing an edition frees storage while preserving all bookmarks, highlights, notes, and local voice memos.
          </p>
        )}
      </section>
    </div>
  );
}

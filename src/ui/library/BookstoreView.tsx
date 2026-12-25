import { useEffect, useMemo, useRef, useState } from 'react';
import catalogueSeedRaw from '../../../content/library/catalogue.seed.json';
import editionsRaw from '../../../content/library/editions.json';
import bundlesRaw from '../../../content/library/bundles.json';
import includedRaw from '../../../content/library/included.json';
import {
  catalogueAuthors,
  catalogueCategories,
  filterCatalogue,
  validateCatalogueSeed,
} from '../../core/library/catalogue.ts';
import type { EditionInstaller, IncludedBundleEntry } from '../../core/library/download.ts';
import type { LibraryStore } from '../../core/library/store.ts';
import type {
  CatalogueWork,
  DownloadProgress,
  PublishedEditionDescriptor,
} from '../../core/library/types.ts';
import { libraryActionState } from '../../core/library/viewState.ts';
import { mergeRemoteEditions } from '../../core/entitlements/api.ts';
import { useEntitlements } from '../../core/entitlements/index.ts';

interface BundleRecord {
  bundleId: string;
  title: string;
  workIds: string[];
  editionIds: string[];
  entitlementKey: string;
  productId: string;
  description: string;
}

interface Props {
  store: LibraryStore;
  installer: EditionInstaller;
  onOpenEdition: (editionId: string) => void;
  onOpenLibrary: () => void;
}

const CATALOGUE = validateCatalogueSeed(catalogueSeedRaw);
const EDITIONS = (editionsRaw as { editions: PublishedEditionDescriptor[] }).editions;
const BUNDLES = (bundlesRaw as { bundles: BundleRecord[] }).bundles;
const INCLUDED_ENTRIES = (includedRaw as { editions: IncludedBundleEntry[] }).editions;

export default function BookstoreView({
  store,
  installer,
  onOpenEdition,
  onOpenLibrary,
}: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [author, setAuthor] = useState('all');
  const [onlyReady, setOnlyReady] = useState(false);
  const [selectedWorkId, setSelectedWorkId] = useState<string>('work-c002');
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [storeVersion, setStoreVersion] = useState(0);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [failedEditionId, setFailedEditionId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);

  const { state: entitlements, controller: entController } = useEntitlements();

  const mergedEditions = useMemo(
    () => mergeRemoteEditions(EDITIONS, entitlements.remoteCatalogue?.editions),
    [entitlements.remoteCatalogue],
  );

  const mergedBundles = useMemo(() => {
    const byId = new Map<string, BundleRecord>();
    for (const b of BUNDLES) byId.set(b.bundleId, b);
    for (const rb of entitlements.remoteCatalogue?.bundles ?? []) {
      if (!rb.productId) continue;
      const prev = byId.get(rb.bundleId);
      byId.set(rb.bundleId, {
        bundleId: rb.bundleId,
        title: rb.title,
        workIds: rb.workIds,
        editionIds: rb.editionIds,
        entitlementKey: rb.entitlementKey,
        productId: rb.productId,
        description: rb.description ?? prev?.description ?? 'Curated Catholic study bundle.',
      });
    }
    return Array.from(byId.values());
  }, [entitlements.remoteCatalogue]);

  useEffect(() => {
    const unsub = store.subscribe(() => setStoreVersion((v) => v + 1));
    const abort = new AbortController();
    void entController.refreshCatalogue(abort.signal);
    return () => {
      unsub();
      abort.abort();
      downloadAbortRef.current?.abort();
    };
  }, [store, entController]);

  useEffect(() => {
    const productIds = [
      ...mergedEditions.map((e) => e.productId).filter((p): p is string => Boolean(p)),
      ...mergedBundles.map((b) => b.productId),
    ];
    void entController.refreshOffers(productIds);
  }, [entController, mergedEditions, mergedBundles]);

  const editionByWorkId = useMemo(() => {
    const m = new Map<string, PublishedEditionDescriptor>();
    for (const ed of mergedEditions) m.set(ed.workId, ed);
    return m;
  }, [mergedEditions]);

  const includedByEditionId = useMemo(() => {
    const m = new Map<string, IncludedBundleEntry>();
    for (const entry of INCLUDED_ENTRIES) m.set(entry.editionId, entry);
    return m;
  }, []);

  const readyWorkIds = useMemo(
    () => new Set(mergedEditions.filter((e) => e.rightsReviewed).map((e) => e.workId)),
    [mergedEditions],
  );

  const installedIds = useMemo(() => {
    void storeVersion;
    return new Set(store.installedList().map((r) => r.editionId));
  }, [store, storeVersion]);

  const activeEntitlementSet = useMemo(
    () => new Set(entitlements.activeEntitlements),
    [entitlements.activeEntitlements],
  );

  const categories = useMemo(() => catalogueCategories(CATALOGUE.works), []);
  const authors = useMemo(() => catalogueAuthors(CATALOGUE.works), []);

  const filteredWorks = useMemo(
    () =>
      filterCatalogue(
        CATALOGUE.works,
        { query, category, author, onlyReady },
        readyWorkIds,
      ),
    [query, category, author, onlyReady, readyWorkIds],
  );

  const selectedWork: CatalogueWork | null = useMemo(() => {
    const exact = CATALOGUE.works.find((w) => w.id === selectedWorkId);
    return exact ?? filteredWorks[0] ?? CATALOGUE.works[0] ?? null;
  }, [selectedWorkId, filteredWorks]);

  const selectedEdition = selectedWork ? (editionByWorkId.get(selectedWork.id) ?? null) : null;
  const selectedAction = selectedWork
    ? libraryActionState({
        work: selectedWork,
        edition: selectedEdition,
        installedEditionIds: installedIds,
        activeEntitlements: activeEntitlementSet,
        runtimeOffer: selectedEdition?.productId
          ? (entitlements.offers[selectedEdition.productId] ?? null)
          : null,
      })
    : null;

  const matchingBundle = selectedWork
    ? (mergedBundles.find((b) => b.workIds.includes(selectedWork.id)) ?? null)
    : null;

  const cancelDownload = () => {
    downloadAbortRef.current?.abort();
    downloadAbortRef.current = null;
    setProgress(null);
    setNotice('Download cancelled.');
  };

  const installFreeOrOpen = async (editionId: string) => {
    setNotice(null);
    setFailedEditionId(null);
    if (installedIds.has(editionId)) {
      onOpenEdition(editionId);
      return;
    }
    const bundled = includedByEditionId.get(editionId);
    if (bundled) {
      try {
        await installer.installIncluded(bundled, setProgress);
        setProgress(null);
        setNotice(`${bundled.content.title} installed offline in My Library.`);
        onOpenEdition(editionId);
      } catch (err) {
        setProgress(null);
        setFailedEditionId(editionId);
        setNotice((err as Error).message);
      }
      return;
    }
    if (!entController.api.configured) {
      setNotice('Bookstore delivery server is not configured for this build yet.');
      return;
    }
    downloadAbortRef.current?.abort();
    const abort = new AbortController();
    downloadAbortRef.current = abort;
    try {
      const fetcher = entController.api.createEditionFetcher(entitlements.downloadToken, abort.signal);
      const record = await installer.installRemote(editionId, fetcher, setProgress, abort.signal);
      downloadAbortRef.current = null;
      setProgress(null);
      setNotice(`${record.title} verified and installed offline in My Library.`);
      onOpenEdition(editionId);
    } catch (err) {
      downloadAbortRef.current = null;
      setProgress(null);
      if ((err as Error).name === 'AbortError') {
        setNotice('Download cancelled.');
      } else {
        setFailedEditionId(editionId);
        setNotice((err as Error).message);
      }
    }
  };

  return (
    <div className="content library-surface">
      <div className="lib-hero">
        <div>
          <h2>Catholic Study Bookstore</h2>
          <p>
            {CATALOGUE.works.length} curated classic Catholic reference &amp; spiritual works. Haydock Catholic Bible
            Commentary (C002) is permanently free offline; launch flagship works unlock with anonymous Google Play
            Billing — no sign-in required.
          </p>
        </div>
        <div className="lib-hero-actions">
          <button type="button" className="lib-btn" onClick={onOpenLibrary}>
            My Library ({installedIds.size})
          </button>
          <button
            type="button"
            className="lib-btn"
            disabled={entitlements.busy}
            onClick={() => void entController.restorePurchases()}
          >
            Restore purchases
          </button>
        </div>
      </div>

      <div className="lib-toolbar">
        <input
          id="catalogue-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search all 61 works by title, author, code (e.g. C002, Augustine)…"
          aria-label="Search Bookstore catalogue"
        />
        <select
          id="category-filter"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter by category"
        >
          <option value="all">All categories ({categories.length})</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          id="author-filter"
          value={author}
          onChange={(e) => setAuthor(e.target.value)}
          aria-label="Filter by author"
        >
          <option value="all">All authors ({authors.length})</option>
          {authors.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
        <label className="lib-ready-toggle">
          <input
            type="checkbox"
            checked={onlyReady}
            onChange={(e) => setOnlyReady(e.target.checked)}
          />
          Ready editions ({readyWorkIds.size})
        </label>
      </div>

      {(notice || entitlements.statusMessage || progress) && (
        <div className="lib-status-banner" style={{ marginBottom: 14 }}>
          {progress ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <span>
                  {progress.phase === 'verifying'
                    ? `Verifying signature for ${progress.editionId}…`
                    : progress.phase === 'installing'
                      ? `Verifying SHA-256 & installing ${progress.editionId}…`
                      : `Downloading ${progress.editionId} (${progress.bytesTotal > 0 ? Math.min(100, Math.round((progress.bytesReceived / progress.bytesTotal) * 100)) : 0}%)…`}
                </span>
                <button type="button" className="lib-btn" onClick={cancelDownload}>
                  Cancel
                </button>
              </div>
              {progress.bytesTotal > 0 && (
                <div className="shelf-progress" aria-label="Download progress">
                  <div
                    className="shelf-progress-fill"
                    style={{ width: `${Math.min(100, Math.round((progress.bytesReceived / progress.bytesTotal) * 100))}%` }}
                  />
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <span>{notice ?? entitlements.statusMessage}</span>
              {failedEditionId && (
                <button
                  type="button"
                  className="lib-btn"
                  onClick={() => void installFreeOrOpen(failedEditionId)}
                >
                  Retry download
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="bookstore-layout">
        <div id="catalogue-grid" className="catalogue-grid" role="list">
          {filteredWorks.map((work) => {
            const ed = editionByWorkId.get(work.id) ?? null;
            const act = libraryActionState({
              work,
              edition: ed,
              installedEditionIds: installedIds,
              activeEntitlements: activeEntitlementSet,
              runtimeOffer: ed?.productId ? (entitlements.offers[ed.productId] ?? null) : null,
            });
            const isSelected = selectedWork?.id === work.id;
            return (
              <button
                key={work.id}
                type="button"
                role="listitem"
                className={`work-card${isSelected ? ' selected' : ''}`}
                onClick={() => setSelectedWorkId(work.id)}
              >
                <div className="work-card-top">
                  <span className="work-code">{work.catalogueId}</span>
                  <span className={`work-state ${act.kind}`}>{act.label}</span>
                </div>
                <h3 className="work-title">{work.title}</h3>
                <div className="work-author">{work.author}</div>
                <div className="work-cat">{work.category}</div>
              </button>
            );
          })}
          {filteredWorks.length === 0 && (
            <p className="lib-empty-note">No catalogue works match your current search and filters.</p>
          )}
        </div>

        {selectedWork && selectedAction && (
          <aside id="book-detail" className="book-detail-card" aria-label="Selected edition details">
            <div>
              <div className="work-card-top" style={{ marginBottom: 6 }}>
                <span className="work-code">
                  {selectedWork.catalogueId} · {selectedWork.category}
                </span>
                <span className={`work-state ${selectedAction.kind}`}>{selectedAction.label}</span>
              </div>
              <h3>{selectedWork.title}</h3>
              <p className="book-detail-author">{selectedWork.author}</p>
            </div>

            <div id="edition-provenance" className="provenance-box">
              <h4>Edition Provenance &amp; Rights</h4>
              {selectedEdition ? (
                <>
                  <p>
                    <strong>Edition:</strong> {selectedEdition.editionId} (v{selectedEdition.version}) ·{' '}
                    <strong>Rights reviewed:</strong> {selectedEdition.rightsReviewedAt ?? 'Verified'}
                  </p>
                  <p>{selectedEdition.provenance}</p>
                </>
              ) : (
                <>
                  <p>
                    <strong>Status:</strong> Candidate work awaiting public-domain edition verification and packaging.
                  </p>
                  <p>{selectedWork.sourceNotes || 'Rights verification and text structuring in progress.'}</p>
                </>
              )}
              <p>
                <strong>Audio reading:</strong> Supports on-device Kokoro-82M English narration with glowing karaoke
                word-highlight when opened in My Library.
              </p>
            </div>

            <div id="purchase-options" className="purchase-box">
              <h4>Availability &amp; Access</h4>
              {selectedAction.kind === 'free-included' && (
                <>
                  <p>
                    Included permanently free in SanctissiMissa. Install offline with one tap and keep bookmarks,
                    highlights, and local voice memos forever.
                  </p>
                  <div className="purchase-actions">
                    <button
                      type="button"
                      className="lib-btn primary"
                      onClick={() => void installFreeOrOpen(selectedAction.editionId)}
                    >
                      {selectedAction.installed ? 'Open in Reader' : 'Install Free Offline & Read'}
                    </button>
                  </div>
                </>
              )}

              {selectedAction.kind === 'owned' && (
                <>
                  <p>
                    Verified on this device via Ed25519 Offline License. Read offline anytime with full study tools.
                  </p>
                  <div className="purchase-actions">
                    <button
                      type="button"
                      className="lib-btn primary"
                      onClick={() => void installFreeOrOpen(selectedAction.editionId)}
                    >
                      {selectedAction.installed ? 'Open in Reader' : 'Download & Read'}
                    </button>
                  </div>
                </>
              )}

              {selectedAction.kind === 'buy' && (
                <>
                  <p>
                    One-time lifetime edition purchase via anonymous Google Play Billing — zero account sign-in
                    required.
                  </p>
                  <div className="purchase-actions">
                    <button
                      type="button"
                      className="lib-btn gold"
                      onClick={() => setPurchaseModalOpen(true)}
                    >
                      {selectedAction.label}
                    </button>
                    <button
                      type="button"
                      className="lib-btn"
                      onClick={() => setPurchaseModalOpen(true)}
                    >
                      View purchase options
                    </button>
                  </div>
                </>
              )}

              {selectedAction.kind === 'coming-soon' && (
                <>
                  <p>{selectedAction.reason}.</p>
                  {selectedEdition && selectedEdition.access === 'paid' && (
                    <p>
                      Edition text is rights-reviewed and ready for launch. Live local pricing appears automatically
                      once connected to Google Play Billing ({entitlements.channel} channel).
                    </p>
                  )}
                  <div className="purchase-actions">
                    {selectedEdition && selectedEdition.access === 'paid' && (
                      <button
                        type="button"
                        className="lib-btn"
                        onClick={() => setPurchaseModalOpen(true)}
                      >
                        Purchase &amp; restore options
                      </button>
                    )}
                    <button
                      type="button"
                      className="lib-btn"
                      disabled={entitlements.busy}
                      onClick={() => void entController.restorePurchases()}
                    >
                      Restore purchases
                    </button>
                  </div>
                </>
              )}
            </div>
          </aside>
        )}
      </div>

      {purchaseModalOpen && selectedWork && selectedEdition && (
        <div
          className="lib-modal-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={`Purchase options for ${selectedWork.title}`}
          onClick={() => setPurchaseModalOpen(false)}
        >
          <div className="lib-modal" onClick={(e) => e.stopPropagation()}>
            <div className="lib-modal-head">
              <div>
                <h3>{selectedWork.title}</h3>
                <p className="book-detail-author">{selectedWork.author}</p>
              </div>
              <button
                type="button"
                className="lib-icon-btn"
                aria-label="Close purchase sheet"
                onClick={() => setPurchaseModalOpen(false)}
              >
                ×
              </button>
            </div>

            <div className="lib-modal-row">
              <div>
                <strong>Single Edition · Lifetime Access</strong>
                <div className="lib-empty-note" style={{ margin: 0 }}>
                  Entitlement: <code>{selectedEdition.entitlementKey}</code>
                </div>
              </div>
              {selectedEdition.productId && entitlements.offers[selectedEdition.productId] ? (
                <button
                  type="button"
                  className="lib-btn gold"
                  disabled={entitlements.busy}
                  onClick={() => void entController.purchaseAndReconcile(selectedEdition.productId!)}
                >
                  Buy · {entitlements.offers[selectedEdition.productId].priceString}
                </button>
              ) : (
                <span className="work-state">Store price pending</span>
              )}
            </div>

            {matchingBundle && (
              <div className="lib-modal-row">
                <div>
                  <strong>{matchingBundle.title}</strong>
                  <div className="lib-empty-note" style={{ margin: 0 }}>
                    {matchingBundle.description}
                  </div>
                </div>
                {entitlements.offers[matchingBundle.productId] ? (
                  <button
                    type="button"
                    className="lib-btn primary"
                    disabled={entitlements.busy}
                    onClick={() => void entController.purchaseAndReconcile(matchingBundle.productId)}
                  >
                    Buy · {entitlements.offers[matchingBundle.productId].priceString}
                  </button>
                ) : (
                  <span className="work-state">Bundle pending</span>
                )}
              </div>
            )}

            <p className="lib-empty-note" style={{ margin: 0 }}>
              Billing channel: <strong>{entitlements.channel === 'play' ? 'Anonymous Google Play Billing' : 'Web Billing'}</strong>.
              No account or sign-in is required on Android. Already purchased on this Play account? Use Restore purchases
              to verify and mint your offline license.
            </p>

            {entitlements.statusMessage && (
              <div className="lib-status-banner">{entitlements.statusMessage}</div>
            )}

            <div className="lib-modal-foot">
              <button
                type="button"
                className="lib-btn"
                disabled={entitlements.busy}
                onClick={() => void entController.restorePurchases()}
              >
                Restore purchases
              </button>
              <button
                type="button"
                className="lib-btn"
                onClick={() => setPurchaseModalOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

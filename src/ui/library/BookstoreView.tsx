import { useEffect, useMemo, useRef, useState } from 'react';
import catalogueSeedRaw from '../../../content/library/catalogue.seed.json';
import editionsRaw from '../../../content/library/editions.json';
import bundlesRaw from '../../../content/library/bundles.json';
import includedRaw from '../../../content/library/included.json';
import {
  catalogueAuthors,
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
import { bookstoreAvailabilityLabel, bookstoreSummary, filterBookstoreCollections, groupBookstoreWorks, libraryActionState } from '../../core/library/viewState.ts';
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
const SELECTED_READING_EDITION_IDS = new Set([
  'confessions-en',
  'imitation-of-christ-en',
  'introduction-to-the-devout-life-en',
  'true-devotion-to-the-blessed-virgin-en',
]);
const INCLUDED_ENTRIES = (includedRaw as { editions: IncludedBundleEntry[] }).editions;
const FEATURED_WORK = CATALOGUE.works.find((work) => work.catalogueId === 'C002');
const HERO_WORKS = ['C002', 'C004', 'C031'].flatMap((code) => {
  const work = CATALOGUE.works.find((entry) => entry.catalogueId === code);
  return work ? [work] : [];
});
const ALL_SHELVES = groupBookstoreWorks(CATALOGUE.works);
const PLANNED_COLLECTIONS = filterBookstoreCollections(CATALOGUE.collections, {
  query: '', category: 'all', author: 'all', onlyReady: false,
});

function BookCover({ work, prepared }: { work: CatalogueWork; prepared: boolean }) {
  const tone = work.catalogueId === 'C002' ? 'burgundy'
    : work.catalogueId === 'C004' ? 'green'
      : work.catalogueId === 'C031' ? 'ochre' : 'neutral';
  return (
    <span aria-hidden="true" className={`bookstore-cover ${prepared ? 'cloth' : 'paper'} cover-${tone}`}>
      <span className="bookstore-cover-code">{work.catalogueId}</span>
      <span className="bookstore-cover-ornament">✦</span>
      <strong>{work.title}</strong>
      <span className="bookstore-cover-author">{work.author}</span>
    </span>
  );
}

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
  const detailRef = useRef<HTMLElement | null>(null);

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
    () => new Set([...entitlements.activeEntitlements, ...entitlements.permanentEntitlements]),
    [entitlements.activeEntitlements, entitlements.permanentEntitlements],
  );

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

  const summary = bookstoreSummary(CATALOGUE.works, readyWorkIds);
  const preparedWorks = CATALOGUE.works.filter((work) => readyWorkIds.has(work.id));
  const shelves = groupBookstoreWorks(filteredWorks);
  const collections = filterBookstoreCollections(CATALOGUE.collections, { query, category, author, onlyReady });

  const actionFor = (work: CatalogueWork) => {
    const edition = editionByWorkId.get(work.id) ?? null;
    return libraryActionState({
      work,
      edition,
      installedEditionIds: installedIds,
      activeEntitlements: activeEntitlementSet,
      runtimeOffer: edition?.productId && edition.entitlementKey &&
        entController.hasReadyPurchaseTarget(edition.productId, edition.entitlementKey)
        ? (entitlements.offers[edition.productId] ?? null) : null,
    });
  };

  const selectWork = (work: CatalogueWork) => {
    setSelectedWorkId(work.id);
    setPurchaseModalOpen(false);
    detailRef.current?.focus({ preventScroll: true });
    detailRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
  };

  const featuredAction = FEATURED_WORK ? actionFor(FEATURED_WORK) : null;
  const selectedWork: CatalogueWork | null = useMemo(() => {
    const exact = CATALOGUE.works.find((w) => w.id === selectedWorkId);
    return exact ?? filteredWorks[0] ?? CATALOGUE.works[0] ?? null;
  }, [selectedWorkId, filteredWorks]);

  const selectedEdition = selectedWork ? (editionByWorkId.get(selectedWork.id) ?? null) : null;
  const selectedAction = selectedWork ? actionFor(selectedWork) : null;
  const restoreAvailable = entController.canPurchase && !entitlements.busy;

  const matchingBundle = selectedWork
    ? (mergedBundles.find((b) => b.workIds.includes(selectedWork.id) &&
        entController.hasReadyPurchaseTarget(b.productId, b.entitlementKey)) ?? null)
    : null;
  const selectedPurchaseBlocked = Boolean(selectedEdition?.productId && selectedEdition.entitlementKey &&
    entController.hasReadyPurchaseTarget(selectedEdition.productId, selectedEdition.entitlementKey) &&
    entController.isPurchaseBlocked(selectedEdition.productId));

  const restoreWithStatus = async () => {
    setNotice(null);
    await entController.restorePurchases();
  };

  const startPurchase = async (productId: string, entitlementKey: string) => {
    setNotice(null);
    // Dismiss the app's purchase-options scrim; the provider presents its own
    // checkout/payment form and the bookstore keeps global verification status.
    setPurchaseModalOpen(false);
    await entController.purchaseAndReconcile(productId, entitlementKey);
  };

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
      let token = entController.snapshot().downloadToken;
      const edition = mergedEditions.find((entry) => entry.editionId === editionId);
      if (edition?.access === 'paid' && !token) {
        await entController.restorePurchases();
        token = entController.snapshot().downloadToken;
        if (!token) throw new Error('Restore purchases to verify access before downloading this reading.');
      }
      const fetcher = entController.api.createEditionFetcher(token, abort.signal);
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
    <div className="content library-surface bookstore-refresh">
      <header className="bookstore-heading">
        <h2>Bookstore</h2>
        <button type="button" className="lib-btn" onClick={onOpenLibrary}>
          My Library · {installedIds.size}
        </button>
      </header>

      <section className="bookstore-feature" aria-label="Featured edition">
        <div className="bookstore-feature-copy">
          <p className="bookstore-feature-kicker">Scripture · Tradition · Spiritual life</p>
          <h3>{FEATURED_WORK?.title ?? 'Catholic study library'}</h3>
          <p>{summary.total} classics of the Catholic tradition, read beside the Mass. Available editions install to your library and read offline.</p>
          {featuredAction?.kind === 'free-included' && (
            <div className="bookstore-feature-actions">
              <button
                type="button"
                className="lib-btn bookstore-read-btn"
                disabled={progress !== null}
                onClick={() => void installFreeOrOpen(featuredAction.editionId)}
              >
                {featuredAction.installed ? 'Read Haydock' : 'Read Haydock free'}
              </button>
              <button type="button" className="lib-btn bookstore-feature-secondary" disabled={!restoreAvailable}
                onClick={() => void restoreWithStatus()}>
                Restore purchases
              </button>
            </div>
          )}
          {featuredAction?.kind !== 'free-included' && (
            <button type="button" className="lib-btn bookstore-feature-secondary" disabled={!restoreAvailable}
              onClick={() => void restoreWithStatus()}>
              Restore purchases
            </button>
          )}
        </div>
        <div className="bookstore-hero-books" aria-label="Featured works">
          {HERO_WORKS.map((work) => (
            <button type="button" key={work.id} className="bookstore-hero-book"
              aria-label={`View ${work.title}`} onClick={() => selectWork(work)}>
              <BookCover work={work} prepared={readyWorkIds.has(work.id)} />
            </button>
          ))}
        </div>
      </section>
      <div className="bookstore-stats" aria-label="Library catalogue summary">
        <span><strong>{summary.prepared}</strong> prepared editions</span>
        <span><strong>{summary.inPreparation}</strong> in preparation</span>
        <span><strong>{summary.shelves}</strong> shelves</span>
        <span><strong>{PLANNED_COLLECTIONS.length}</strong> planned collections</span>
      </div>

      {(notice || entitlements.statusMessage || progress) && (
        <div className="lib-status-banner" role="status" style={{ marginBottom: 14 }}>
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

      <div className="bookstore-prepared-layout">
        <section className="bookstore-prepared" aria-labelledby="prepared-heading">
          <h3 id="prepared-heading">Prepared editions</h3>
          <ul className="bookstore-prepared-list">
            {preparedWorks.map((work) => {
              const action = actionFor(work);
              return (
                <li key={work.id}>
                  <button type="button" className={`bookstore-edition-row${selectedWork?.id === work.id ? ' selected' : ''}`}
                    aria-pressed={selectedWork?.id === work.id} onClick={() => selectWork(work)}>
                    <BookCover work={work} prepared />
                    <span className="bookstore-edition-info">
                      <strong>{work.title}</strong>
                      <span>{work.author}</span>
                      <span className={`work-state ${action.kind}`}>{bookstoreAvailabilityLabel(action, true)}</span>
                    </span>
                    <span className="bookstore-view-text" aria-hidden="true">View ›</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {preparedWorks.length === 0 && <p className="lib-empty-note">No prepared editions are available in this catalogue.</p>}
        </section>

        {selectedWork && selectedAction && (
          <aside id="book-detail" ref={detailRef} tabIndex={-1} className="book-detail-card" aria-label="Selected edition details">
            <div>
              <div className="work-card-top" style={{ marginBottom: 6 }}>
                <span className="work-code">
                  {selectedWork.catalogueId} · {selectedWork.category}
                </span>
                <span className={`work-state ${selectedAction.kind}`}>
                  {bookstoreAvailabilityLabel(selectedAction, readyWorkIds.has(selectedWork.id))}
                </span>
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
                    <strong>Rights reviewed:</strong> {selectedEdition.rightsReviewed ? (selectedEdition.rightsReviewedAt ?? 'Verified') : 'Pending'}
                  </p>
                  <p>{selectedEdition.provenance}</p>
                  {SELECTED_READING_EDITION_IDS.has(selectedEdition.editionId) && (
                    <p><strong>Edition scope:</strong> Curated selected readings, not the complete book.</p>
                  )}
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
                <strong>Audio reading:</strong> Reading tools and available speech playback are provided in My Library.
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
                      disabled={progress !== null}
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
                      disabled={progress !== null}
                      onClick={() => void installFreeOrOpen(selectedAction.editionId)}
                    >
                      {selectedAction.installed ? 'Open in Reader' : 'Download & Read'}
                    </button>
                  </div>
                </>
              )}

              {selectedAction.kind === 'coming-soon' && (
                <p>{selectedEdition?.access === 'paid' && selectedEdition.rightsReviewed
                  ? 'Purchase is unavailable until live store pricing and verified delivery are ready on this channel.'
                  : selectedAction.reason}</p>
              )}
              {selectedAction.kind === 'buy' && (
                <>
                  <p>
                    {entitlements.channel === 'play'
                      ? 'One-time lifetime edition purchase via Google Play Billing.'
                      : 'One-time lifetime edition purchase through the configured billing channel.'}
                  </p>
                  {!entController.canPurchase && <p role="status">Purchase verification is unavailable in this build.</p>}
                  {selectedPurchaseBlocked && (
                    <p role="status">Restore purchases before attempting payment again.</p>
                  )}
                  <div className="purchase-actions">
                    <button
                      type="button"
                      className="lib-btn gold"
                      disabled={entitlements.busy || !entController.canPurchaseProduct(selectedAction.productId, selectedAction.entitlementKey)}
                      onClick={() => setPurchaseModalOpen(true)}
                    >
                      {selectedAction.label}
                    </button>
                    <button
                      type="button"
                      className="lib-btn"
                      disabled={entitlements.busy || !entController.canPurchaseProduct(selectedAction.productId, selectedAction.entitlementKey)}
                      onClick={() => setPurchaseModalOpen(true)}
                    >
                      View purchase options
                    </button>
                  </div>
                </>
              )}
              {selectedPurchaseBlocked && (
                <button type="button" className="lib-btn" disabled={!restoreAvailable} onClick={() => void restoreWithStatus()}>
                  Restore purchases
                </button>
              )}
            </div>
          </aside>
        )}
      </div>

      <section className="bookstore-catalogue" aria-labelledby="whole-library-heading">
        <div className="bookstore-catalogue-heading">
          <h3 id="whole-library-heading">The whole library</h3>
          <input id="catalogue-search" className="lib-search-input" type="search" value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, author or code"
            aria-label="Search Bookstore catalogue" />
        </div>
        <div id="category-filter" className="bookstore-filters" role="group" aria-label="Catalogue filters">
          <button type="button" className="bookstore-chip" aria-pressed={category === 'all'}
            onClick={() => setCategory('all')}>All · {summary.total}</button>
          {ALL_SHELVES.map((shelf) => (
            <button type="button" className="bookstore-chip" key={shelf.category}
              aria-pressed={category === shelf.category} onClick={() => setCategory(shelf.category)}>
              {shelf.category} · {shelf.works.length}
            </button>
          ))}
          <button type="button" className="bookstore-chip" aria-pressed={onlyReady}
            onClick={() => setOnlyReady((value) => !value)}>Prepared only · {summary.prepared}</button>
          <select id="author-filter" aria-label="Filter by author" value={author}
            onChange={(e) => setAuthor(e.target.value)}>
            <option value="all">All authors</option>
            {authors.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
        <div id="catalogue-grid" className="bookstore-shelves">
          {shelves.map((shelf) => (
            <section className="bookstore-shelf" key={shelf.category} aria-label={shelf.category}>
              <h4>{shelf.category} · {shelf.works.length}</h4>
              <ul className="bookstore-shelf-books">
                {shelf.works.map((work) => {
                  const prepared = readyWorkIds.has(work.id);
                  const action = actionFor(work);
                  return (
                    <li key={work.id}>
                      <button type="button" className={`bookstore-spine${selectedWork?.id === work.id ? ' selected' : ''}`}
                        aria-pressed={selectedWork?.id === work.id} onClick={() => selectWork(work)}>
                        <BookCover work={work} prepared={prepared} />
                        <span className="bookstore-spine-title">{work.title}</span>
                        <span className="bookstore-spine-author">{work.author}</span>
                        <span className={`work-state ${action.kind}`}>{bookstoreAvailabilityLabel(action, prepared)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {collections.length > 0 && (
            <section className="bookstore-collections" aria-label="Collections in preparation">
              <h4>Collections in preparation</h4>
              <ul>
                {collections.map((collection) => (
                  <li key={collection.id}>
                    <strong>{collection.title}</strong>
                    <p>{collection.description}</p>
                    <span className="work-state coming-soon">In preparation</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {filteredWorks.length === 0 && collections.length === 0 && <p className="lib-empty-note" role="status">No catalogue works match your current search and filters.</p>}
        </div>
      </section>

      {purchaseModalOpen && selectedWork && selectedEdition && selectedAction?.kind === 'buy' && (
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
                {SELECTED_READING_EDITION_IDS.has(selectedEdition.editionId) && (
                  <p>Curated selected readings, not the complete book.</p>
                )}
                <div className="lib-empty-note" style={{ margin: 0 }}>
                  Entitlement: <code>{selectedEdition.entitlementKey}</code>
                </div>
              </div>
              {selectedEdition.productId && selectedEdition.entitlementKey && entitlements.offers[selectedEdition.productId] ? (
                <button
                  type="button"
                  className="lib-btn gold"
                  disabled={entitlements.busy || !entController.canPurchaseProduct(selectedEdition.productId, selectedEdition.entitlementKey)}
                  onClick={() => void startPurchase(selectedEdition.productId!, selectedEdition.entitlementKey!)}
                >
                  Buy · {entitlements.offers[selectedEdition.productId].priceString}
                </button>
              ) : (
                <span className="work-state">Store price pending</span>
              )}
              {!entController.canPurchase && (
                <p className="work-state" role="status">Purchase verification is unavailable in this build.</p>
              )}
            </div>

            {matchingBundle && (
              <div className="lib-modal-row">
                <div>
                  <strong>{matchingBundle.title}</strong>
                  <div className="lib-empty-note" style={{ margin: 0 }}>
                    {matchingBundle.description}
                  </div>
                  {matchingBundle.editionIds.some((id) => SELECTED_READING_EDITION_IDS.has(id)) && (
                    <p>Includes curated selected readings rather than complete books.</p>
                  )}
                </div>
                {entitlements.offers[matchingBundle.productId] ? (
                  <button
                    type="button"
                    className="lib-btn primary"
                    disabled={entitlements.busy || !entController.canPurchaseProduct(matchingBundle.productId, matchingBundle.entitlementKey)}
                    onClick={() => void startPurchase(matchingBundle.productId, matchingBundle.entitlementKey)}
                  >
                    Buy · {entitlements.offers[matchingBundle.productId].priceString}
                  </button>
                ) : (
                  <span className="work-state">Bundle pending</span>
                )}
                {!entController.canPurchase && (
                  <p className="work-state" role="status">Purchase verification is unavailable in this build.</p>
                )}
              </div>
            )}

            <p className="lib-empty-note" style={{ margin: 0 }}>
              Billing channel: <strong>{entitlements.channel === 'play' ? 'Google Play Billing' : entitlements.channel === 'web' ? 'Web Billing' : 'Unavailable'}</strong>.
              {entitlements.channel === 'play'
                ? ' Already purchased on this Play account? Use Restore purchases to verify your offline license.'
                : ' Use Restore purchases to verify existing purchases on this channel.'}
            </p>

            {entitlements.statusMessage && (
              <div className="lib-status-banner">{entitlements.statusMessage}</div>
            )}

            <div className="lib-modal-foot">
              <button
                type="button"
                className="lib-btn"
                disabled={!restoreAvailable}
                onClick={() => void restoreWithStatus()}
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


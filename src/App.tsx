import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CorpusDb } from './core/data/corpusDb.ts';
import { loadCorpusBytes } from './core/data/loadCorpus.ts';
import { resolveDay } from './core/data/liturgicalDay.ts';
import { dateForWeekKey } from './core/calendar/computus.ts';
import versionInfo from '../version.json';
import { UPDATE_READY_EVENT, applyPendingUpdate } from './pwa/pwaUpdate.ts';
import type { DayInfo } from './core/data/types.ts';
import { stationForAnchor, type Station } from './core/model/massOrdo.ts';
import SubwayMap from './ui/SubwayMap.tsx';
import MapStrip from './ui/MapStrip.tsx';
import { backToPreviousScreen, handleBackLayerPop, popChangesScreen, initBackLayers, pushScreen, useBackLayer } from './ui/backLayers.ts';
import { PassageContext } from './ui/SectionReader.tsx';
import type { Annotation } from './core/annotations/store.ts';
import ReaderView, { type SelectionAction } from './ui/ReaderView.tsx';
import MeaningPanel from './ui/MeaningPanel.tsx';
import CalendarView from './ui/CalendarView.tsx';
import OfficeView from './ui/OfficeView.tsx';
import BibleView from './ui/BibleView.tsx';
import AnnotationIndex from './ui/AnnotationIndex.tsx';
import { parseHashRoute, type SharePayload } from './core/share/shareLink.ts';
import ShareLanding from './ui/ShareLanding.tsx';
import { SidecarDb, relocateAccompanimentAnchors } from './core/accompaniment/store.ts';
import { relocateAnnotations } from './core/annotations/store.ts';
import JournalSidecar from './ui/JournalSidecar.tsx';
import JournalView from './ui/JournalView.tsx';
import HomilyPlanner from './ui/HomilyPlanner.tsx';
import SettingsView from './ui/SettingsView.tsx';
import OrientationGuide from './ui/OrientationGuide.tsx';
import AboutView from './ui/AboutView.tsx';
import SplashScreen from './ui/SplashScreen.tsx';
import ResizableInspectorLayout from './ui/ResizableInspectorLayout.tsx';
import TrayPanel from './ui/TrayPanel.tsx';
import { useNarrow } from './ui/BilingualText.tsx';
import { applyTheme, readThemePreference, systemMode } from './core/theme/themes.ts';
import {
  COMPANION_ENABLED,
  COMPANION_ACT,
  COMPANION_LAYOUT,
  GUIDE_STEPS,
  readGuideState,
  setGuideLiveContext,
  type CompanionAct,
} from './core/orientation/guide.ts';
import BookstoreView from './ui/library/BookstoreView.tsx';
import LibraryView from './ui/library/LibraryView.tsx';
import LibraryReader from './ui/library/LibraryReader.tsx';
import MassReferenceView from './ui/MassReferenceView.tsx';
import OrdinaryFormComparisonDialog from './ui/OrdinaryFormComparisonDialog.tsx';
import { ReaderSurfaceScope } from './ui/ReaderSurfaceBoundary.tsx';
import { articleById } from './core/reference/massReference.ts';
import AudioMiniPlayer from './ui/tts/AudioMiniPlayer.tsx';
import { LibraryStore } from './core/library/store.ts';
import { LibraryMediaStore } from './core/library/media.ts';
import { EditionInstaller } from './core/library/download.ts';
import { RecordingController } from './core/library/recording.ts';
import { parsePublicKeysEnv } from './core/entitlements/license.ts';
import { debugEvent } from './core/diagnostics/store.ts';
import PageRestartNotice from './ui/PageRestartNotice.tsx';

type View =
  | 'map'
  | 'reader'
  | 'annotations'
  | 'calendar'
  | 'office'
  | 'bible'
  | 'bookstore'
  | 'library'
  | 'reference'
  | 'journal'
  | 'homily'
  | 'settings'
  | 'about';

const NAV: { id: View; ico: string; label: string }[] = [
  { id: 'map', ico: '✠', label: 'Holy Mass' },
  { id: 'reader', ico: '📖', label: 'Missal Reader' },
  { id: 'reference', ico: '🏛', label: 'Mass Reference' },
  { id: 'calendar', ico: '📅', label: 'Perpetual Calendar' },
  { id: 'office', ico: '🕰', label: 'Divine Office' },
  { id: 'bible', ico: '📜', label: 'Sacred Scripture' },
  { id: 'bookstore', ico: '📚', label: 'Bookstore' },
  { id: 'library', ico: '🕮', label: 'My Library' },
  { id: 'journal', ico: '✎', label: 'Journal' },
  { id: 'homily', ico: '✍', label: 'Homily Writer' },
  { id: 'annotations', ico: '🔖', label: 'Annotations' },
];

const PHONE_TABS = [
  { id: 'map', label: 'Mass', path: 'M3 21v-9l9-6 9 6v9H3ZM12 1v6M9 3h6M10 21v-6h4v6' },
  { id: 'reader', label: 'Missal', path: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14' },
  { id: 'office', label: 'Office', path: 'M12 3a9 9 0 1 0 .01 0M12 7v5l4 2' },
  { id: 'bible', label: 'Scripture', path: 'M5 4q0-2 3-2h11v20H8q-3 0-3-3V4ZM5 19q0-2 3-2h11M12 6v7M9 9h6' },
  { id: 'more', label: 'More', path: 'M5 12h.1M12 12h.1M19 12h.1' },
] as const;
function NavIcon({id}: {id: typeof PHONE_TABS[number]['id']}) {
  return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
    strokeWidth={id === 'more' ? 3 : 1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PHONE_TABS.find(t => t.id === id)?.path} />
  </svg>;
}
const MORE_GROUPS: [string, View[]][] = [
  ['Worship', ['reference','calendar']], ['Library', ['bookstore','library']],
  ['Study', ['journal','homily','annotations']], ['System', ['settings','about']],
];

const UTIL_NAV: { id: View; ico: string; label: string }[] = [
  { id: 'settings', ico: '⚙', label: 'Settings' },
  { id: 'about', ico: 'ℹ', label: 'About' },
];

// ── CL.2 (§H.1): COMPANION_ACT routing + live/visibility context ──────
/** Document-plane events App forwards acts onto for CL.5's surfaces (and the
 *  tour engine for OG.10). Values follow the guide.ts event convention
 *  (COMPANION_ACT = 'sanctissimissa:companion-act'); App only forwards — it
 *  never performs the document-plane write itself. */
const COMPANION_DRAFT = 'sanctissimissa:companion-draft';
const COMPANION_ANNOTATE = 'sanctissimissa:companion-annotate';
const COMPANION_SEARCH = 'sanctissimissa:companion-search';
const COMPANION_SHOWPATH = 'sanctissimissa:companion-showpath';

/** The rail's own view set — an `open` act routes through exactly these. */
const RAIL_VIEWS = new Set<string>([...NAV, ...UTIL_NAV].map((n) => n.id));

/** CL.2 act payloads may carry the origin reply (and pre-split path steps)
 *  attached by the sender (CL.4); App reads them defensively only. */
type CompanionActDetail = Partial<CompanionAct> & { reply?: string; steps?: { target: string; narration: string }[] };

/** Real calendar date: pattern + Date round-trip (the grammar already
 *  validated this at parse time; App re-validates before committing state). */
function isRealIsoDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const round = new Date(y, mo - 1, d);
  return round.getFullYear() === y && round.getMonth() === mo - 1 && round.getDate() === d;
}

/** The `visible` snapshot (§H.1): structural, allowlisted facts only, never
 *  page text — rail collapsed/full; the last §D companion-layout announcement
 *  (panel state + dock mode); orientation card + spotlight state; the section
 *  anchors scrolled into view; which registered guide controls intersect the
 *  viewport. */
function visibilitySnapshot(companionPanel: Record<string, unknown> | null): Record<string, unknown> {
  const intersectsViewport = (el: Element): boolean => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
  };
  const railMode = document.querySelector('.app')?.getAttribute('data-rail') === 'icons' ? 'collapsed' : 'full';
  const guide = readGuideState();
  const scrolledSections = [...document.querySelectorAll('[data-section]')]
    .filter(intersectsViewport)
    .map((el) => el.getAttribute('data-section'))
    .filter((anchor): anchor is string => Boolean(anchor))
    .slice(0, 8);
  const visibleControls = GUIDE_STEPS
    .filter((step) => [...document.querySelectorAll(`[data-guide="${step.id}"]`)].some(intersectsViewport))
    .map((step) => step.id);
  return {
    rail: railMode,
    companionPanel,
    orientation: {
      completed: guide.completed,
      step: guide.step,
      targetHeld: Boolean(document.querySelector('.orientation-target')),
      spotlight: Boolean(document.querySelector('.tour-spotlight')),
    },
    scrolledSections,
    visibleControls,
  };
}

export default function App() {
  const [db, setDb] = useState<CorpusDb | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>('map');
  const [splashVisible, setSplashVisible] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('autostart') !== '1';
    } catch {
      return true;
    }
  });
  const phone = useNarrow(699);
  const narrowShell = useNarrow(1099);
  const moreDialog = useRef<HTMLDialogElement>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => {
    if (moreOpen && phone) moreDialog.current?.showModal();
    else moreDialog.current?.close();
    if (!phone) setMoreOpen(false);
  }, [moreOpen, phone]);
  function navigate(id: View) {
    setMoreOpen(false);
    setDayFlyout(false);
    if (id === 'library') setOpenEdition(null);
    setView(id);
  }
  /** null = follow the viewport; otherwise the user's explicit choice, which
   *  wins until they toggle again (hold-open, and hold-collapsed). */
  const [railOverride, setRailOverride] = useState<'open' | 'icons' | null>(null);
  const railCollapsed = narrowShell || railOverride === 'icons';
  const toggleRail = () => setRailOverride(railCollapsed ? 'open' : 'icons');
  const [targetNote, setTargetNote] = useState<Annotation | null>(null);
  const [missingNote, setMissingNote] = useState<Annotation | null>(null);
  const [dayFlyout, setDayFlyout] = useState(false);
  // The user's LOCAL calendar date — never UTC: an evening user in Canada must
  // see today's feast, not tomorrow's (toISOString would skip ahead at 20:00 EDT).
  const [date, setDate] = useState(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  });
  const [focus, setFocus] = useState<{ section: string | null; nonce: number }>({ section: null, nonce: 0 });
  const [action, setAction] = useState<SelectionAction | null>(null);
  // The map strip's you-are-here (station id) and the office strip's hour.
  const [activeStation, setActiveStation] = useState<string | null>(null);
  const [officeHour, setOfficeHour] = useState('laudes');
  // The office strip's part-station (scroll-spy) and its jump command.
  const [activeOfficePart, setActiveOfficePart] = useState<string | null>(null);
  const [officeFocus, setOfficeFocus] = useState<{ anchor: string; nonce: number } | null>(null);
  // Bible deep-link focus ("Gen/1/5"); nonce bumps so re-navigating re-scrolls.
  const [readingBook, setReadingBook] = useState<string | null>(null);
  const [bibleFocus, setBibleFocus] = useState<{ ref: string | null; nonce: number }>({ ref: null, nonce: 0 });
  // Map view content type (App-owned so it survives view switches).
  const [sidecar, setSidecar] = useState<SidecarDb | null>(null);
  // Sidecar writes do not change the object identity. Notify siblings that read presentation settings.
  const [, bumpPresentation] = useState(0);
  const onPresentationChange = useCallback(() => bumpPresentation(n => n + 1), []);
  const [openEdition, setOpenEdition] = useState<{ editionId: string; sectionId?: string } | null>(null);
  const [referenceArticleId, setReferenceArticleId] = useState('intro-missal-1962');
  // §L.44.6: every selection, also of the same article, brings it into view.
  const [referenceNonce, setReferenceNonce] = useState(0);
  const selectReferenceArticle = useCallback((id: string) => {
    if (!articleById(id)) return;
    setReferenceArticleId(id);
    setReferenceNonce(n => n + 1);
  }, []);
  // §L.44.2: one Ordinary Form comparison dialog for every entry point.
  const [comparisonArticleId, setComparisonArticleId] = useState<string | null>(null);
  const openComparison = useCallback((id: string) => {
    if (articleById(id)) setComparisonArticleId(id);
  }, []);
  // Leaving the view or the day closes the comparison.
  useEffect(() => { setComparisonArticleId(null); }, [view, date]);
  const libraryMedia = useMemo(() => new LibraryMediaStore(), []);
  const libraryStore = useMemo(() => new LibraryStore(sidecar), [sidecar]);
  const libraryInstaller = useMemo(() => {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
    return new EditionInstaller({
      store: libraryStore,
      media: libraryMedia,
      publicKeysByKeyId: parsePublicKeysEnv(env.VITE_BOOKSTORE_PUBLIC_KEYS_JSON),
    });
  }, [libraryStore, libraryMedia]);
  const recordingController = useMemo(
    () => new RecordingController({ store: libraryStore, media: libraryMedia }),
    [libraryStore, libraryMedia],
  );
  const [pendingAccId, setPendingAccId] = useState<string | null>(null);
  const [capture, setCapture] = useState<{ quote: string; quoteAlt?: string; anchor: string | null } | null>(null);
  const [trayOpen, setTrayOpen] = useState(false);
  useBackLayer('more-menu', moreOpen && phone, () => setMoreOpen(false));
  useBackLayer('date-flyout', dayFlyout && railCollapsed, () => setDayFlyout(false));
  useBackLayer('presentation-tray', trayOpen && (view === 'reader' || view === 'office'), () => setTrayOpen(false));
  const [updateReady, setUpdateReady] = useState(false);
  // CL.2 (§H.1): the companion-commanded homily draft key, registered into
  // guideContext's live context (the draft surface owns the ground truth and
  // may re-register through the same merge).
  const [openDraftKey, setOpenDraftKey] = useState<string | null>(null);
  // CL.2: the last §D panel-layout announcement (companion panel state + dock
  // mode), captured structurally for the `visible` snapshot.
  const companionLayoutRef = useRef<Record<string, unknown> | null>(null);

  useEffect(() => {
    const onUpdateReady = () => setUpdateReady(true);
    window.addEventListener(UPDATE_READY_EVENT, onUpdateReady);
    return () => window.removeEventListener(UPDATE_READY_EVENT, onUpdateReady);
  }, []);

  // CL.2: capture §D companion layout announcements (panel state + dock mode)
  // so the `visible` snapshot can report them structurally.
  useEffect(() => {
    if (!COMPANION_ENABLED) return;
    const onLayout = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      companionLayoutRef.current = detail && typeof detail === 'object'
        ? { ...(detail as Record<string, unknown>) }
        : null;
    };
    window.addEventListener(COMPANION_LAYOUT, onLayout);
    return () => window.removeEventListener(COMPANION_LAYOUT, onLayout);
  }, []);

  // CL.2 (§H.1): route COMPANION_ACT. `open` takes the rail's own state-set
  // path; `focus` fires only when the section is live-rendered; `date`
  // re-validates the ISO before committing; document-plane acts are forwarded
  // as dedicated events for CL.5's surfaces (App never writes them itself).
  // Invalid acts change nothing visible and land in Diagnostics.
  useEffect(() => {
    if (!COMPANION_ENABLED) return;
    const reject = (detail: unknown) => debugEvent('companion', 'act.rejected', detail, 'warn');
    const forward = (name: string, kind: string, value: string, reply: string) => {
      window.dispatchEvent(new CustomEvent(name, { detail: { kind, value, reply } }));
      debugEvent('companion', 'act.forward', { event: name, kind, value }, 'info');
    };
    const onAct = (event: Event) => {
      const act = (event as CustomEvent).detail as CompanionActDetail | null;
      if (!act || typeof act !== 'object' || typeof act.kind !== 'string' || typeof act.value !== 'string' || !act.value.trim()) {
        reject({ raw: act ?? null });
        return;
      }
      const value = act.value.trim();
      const reply = typeof act.reply === 'string' ? act.reply : '';
      switch (act.kind) {
        case 'open':
          // The same state-set path the rail buttons use — setView; the
          // history effect records the layer for system-back.
          if (!RAIL_VIEWS.has(value)) { reject({ kind: act.kind, value }); return; }
          setView(value as View);
          debugEvent('companion', 'act.open', { view: value }, 'info');
          return;
        case 'focus':
          // Only when the section exists in the live DOM (attribute compare —
          // no CSS-injection surface); nonce n+1 so the reader re-scrolls.
          if (!value || ![...document.querySelectorAll('[data-section]')].some((el) => el.getAttribute('data-section') === value)) {
            reject({ kind: act.kind, value });
            return;
          }
          setFocus((f) => ({ section: value, nonce: f.nonce + 1 }));
          debugEvent('companion', 'act.focus', { section: value }, 'info');
          return;
        case 'date':
          if (!isRealIsoDate(value)) { reject({ kind: act.kind, value }); return; }
          setDate(value);
          debugEvent('companion', 'act.date', { date: value }, 'info');
          return;
        case 'homily-draft':
          setOpenDraftKey(value);
          forward(COMPANION_DRAFT, act.kind, value, reply);
          return;
        case 'annotate':
          forward(COMPANION_ANNOTATE, act.kind, value, reply);
          return;
        case 'concordance':
        case 'journal':
          forward(COMPANION_SEARCH, act.kind, value, reply);
          return;
        case 'show-path': {
          // Narration lines are split per step by the sender (CL.4); without
          // them the targets still arrive, un-narrated.
          const steps = Array.isArray(act.steps)
            ? act.steps
            : value.split('>').map((part) => ({ target: part.trim(), narration: '' })).filter((s) => s.target);
          window.dispatchEvent(new CustomEvent(COMPANION_SHOWPATH, { detail: { steps } }));
          debugEvent('companion', 'act.forward', { event: COMPANION_SHOWPATH, steps: steps.length }, 'info');
          return;
        }
        default:
          reject({ kind: act.kind, value });
      }
    };
    window.addEventListener(COMPANION_ACT, onAct as EventListener);
    return () => window.removeEventListener(COMPANION_ACT, onAct as EventListener);
  }, []);

  // CL.2 (§H.1): merge the app's live, allowlisted facts into guideContext()'s
  // context JSON. No dependency array on purpose: re-registered on every
  // commit, and the reader's scroll-spy re-renders App as sections cross the
  // viewport, keeping the `visible` snapshot current.
  useEffect(() => {
    if (!COMPANION_ENABLED) return;
    setGuideLiveContext({
      currentView: view,
      currentDate: date,
      focusSection: focus.section,
      openDraftKey,
      visible: visibilitySnapshot(companionLayoutRef.current),
    });
  });

  useEffect(() => {
    const restoreTheme = () => {
      const preference = readThemePreference(sidecar);
      applyTheme(preference.family, preference.mode === 'system' ? systemMode() : preference.mode, preference.glass);
    };
    restoreTheme();
    const systemPreference = typeof matchMedia === 'undefined'
      ? null : matchMedia('(prefers-color-scheme: dark)');
    systemPreference?.addEventListener('change', restoreTheme);
    return () => systemPreference?.removeEventListener('change', restoreTheme);
  }, [sidecar]);

  useEffect(() => {
    loadCorpusBytes()
      .then((bytes) => CorpusDb.open(bytes))
      .then(setDb)
      .catch((e) => { console.error('[Missal:open]', e); setError('unavailable'); });
  }, []);

  useEffect(() => {
    let alive = true;
    SidecarDb.open().then((s) => { if (alive) setSidecar(s); }).catch(() => { if (alive) setSidecar(null); });
    return () => { alive = false; };
  }, []);

  // §L.51.10: once, after the repaired Bible is open, move saved verse
  // references to where their words are now.
  useEffect(() => {
    if (!db || db.getCorpusMeta('bible_numbering') !== 'clementine-1') return;
    if (localStorage.getItem('sanctissimissa.bibleNumbering') === 'clementine-1') return;
    void (async () => {
      relocateAnnotations(db);
      if (!sidecar) return;
      if (relocateAccompanimentAnchors(db, sidecar)) await sidecar.persist();
      localStorage.setItem('sanctissimissa.bibleNumbering', 'clementine-1');
    })().catch((e) => console.error('[Missal:bible-relocation]', e));
  }, [db, sidecar]);

  // Hash-route deep links (#/verse/…, #/day/…, #/section/…, #/s/… — §7.6 BB.3):
  // resolved once on load; shares/widgets/companion all target this layer.
  // #/s/… is the share LANDING (plaque page), which renders instead of the
  // shell until its CTA opens the app at the shared position.
  const [shareLanding, setShareLanding] = useState<SharePayload | null>(null);
  useEffect(() => {
    const link = parseHashRoute(location.hash);
    if (!link) return;
    if (link.view === 'share' && link.share) {
      setShareLanding(link.share);
      return;
    }
    if (link.view === 'bible' && link.verseRef) {
      setBibleFocus({ ref: link.verseRef, nonce: Date.now() });
      setView('bible');
    } else if (link.view === 'bookstore') {
      setView('bookstore');
    } else if (link.view === 'library') {
      setOpenEdition(link.editionId ? { editionId: link.editionId, sectionId: link.sectionId } : null);
      setView('library');
    } else if (link.view === 'reference') {
      selectReferenceArticle(articleById(link.articleId)?.id ?? 'intro-missal-1962');
      setView('reference');
    } else if (link.date) {
      setDate(link.date);
      setView('reader');
    } else if (link.sectionKey) {
      // Route through the same source-day navigation search hits use.
      onOpenKey(link.sectionKey);
    } else if (link.view === 'journal' && link.accId) {
      setPendingAccId(link.accId);
      setView('journal');
      history.replaceState(null, '', location.pathname + location.search);
    }
  }, []);

  // ── Layered back navigation ─────────────────────────────────────────
  // Every screen (view change, meaning panel) becomes a history entry, so
  // the browser/Android system back button unwinds panel → view → map and
  // only exits the app from the opening screen. Windows, menus and drawers
  // that float over a screen close first, through backLayers.ts (§L.46.4).
  const fromPop = useRef(false);
  const navReady = useRef(false);
  const shownScreen = useRef({ view: view as string, panel: false });
  useEffect(() => {
    initBackLayers();
    const onPop = (e: PopStateEvent) => {
      if (handleBackLayerPop(e.state)) return;
      const st = (e.state as { view?: View; panel?: boolean } | null) ?? { view: 'map', panel: false };
      setMissingNote(null); setTargetNote(null);
      // Only a pop that changes the screen may silence the next push: one that
      // changes nothing (Back onto a panel already closed by its own button)
      // would otherwise swallow the reader's next screen from the history.
      fromPop.current = popChangesScreen(st, shownScreen.current);
      setView((st.view as View) ?? 'map');
      if (!st.panel) {
        setAction(null);
        setCapture(null);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const panelOpen = action !== null || capture !== null;
  shownScreen.current = { view, panel: panelOpen };
  useEffect(() => {
    if (!navReady.current) {
      navReady.current = true;
      return;
    }
    if (fromPop.current) {
      fromPop.current = false;
      return;
    }
    pushScreen(view, panelOpen);
  }, [view, panelOpen]);

  const openAction = (a: SelectionAction) => {
    setCapture(null);
    setAction(a);
  };
  const openCapture = (c: { quote: string; quoteAlt?: string; anchor: string | null }) => {
    setAction(null);
    setCapture(c);
  };

  const day: DayInfo | null = useMemo(() => (db ? resolveDay(db, date) : null), [db, date]);

  useEffect(() => {
    document.documentElement.dataset.color = String(day?.color ?? 'green');
  }, [day?.color]);

  function stepDate(offset: number) {
    const next = new Date(date + 'T12:00:00Z');
    next.setUTCDate(next.getUTCDate() + offset);
    setDate(next.toISOString().slice(0, 10));
    setActiveStation(null);
  }

  function onStation(s: Station) {
    setActiveStation(s.id);
    setFocus({ section: s.sectionKey ?? s.id, nonce: Date.now() });
    setView('reader');
  }

  // Reader scroll-spy → strip marker. Stable identity so the reader's
  // IntersectionObserver isn't torn down every render.
  const onVisibleSection = useCallback((anchor: string) => {
    const id = stationForAnchor(anchor);
    if (id) setActiveStation(id);
  }, []);

  function openAnnotation(note: Annotation) {
    const ref = note.nodeKey.match(/^(?:verse|bible):([A-Za-z0-9]+\/\d+(?:\/\d+)?)$/);
    if (ref) {
      setBibleFocus({ ref: ref[1], nonce: Date.now() });
      setView('bible');
    } else if (note.sourceView === 'office' && note.sourceHour) {
      setOfficeHour(note.sourceHour);
      setView('office');
    } else if (note.sourceView === 'reader' && note.sectionAnchor) {
      setFocus({section: null, nonce: Date.now()});
      setView('reader');
    } else if (/^section:.+#.+$/.test(note.nodeKey)) {
      onOpenKey(note.nodeKey);
    } else {
      setMissingNote(note);
      return;
    }
    if (note.sourceDate && isRealIsoDate(note.sourceDate)) setDate(note.sourceDate);
    setTargetNote(note);
  }

  useEffect(() => {
    if (!targetNote) return;
    const note = targetNote;
    let cancel = false;
    let timer = 0;
    function locate() {
      if (cancel) return;
      const sections = Array.from(document.querySelectorAll<HTMLElement>('.main section[data-nodekey]')).filter(el =>
        (el.dataset.nodekey === note.nodeKey || el.dataset.verses?.split(' ').includes(note.nodeKey)) &&
        (!note.sectionAnchor || el.dataset.section === note.sectionAnchor));
      const section = sections.length === 1 ? sections[0] : null;
      if (section?.classList.contains('collapsed')) {
        section.querySelector<HTMLElement>('.head')?.click();
        timer = requestAnimationFrame(locate);
        return;
      }
      const lines = Array.from(section?.querySelectorAll<HTMLElement>('span[data-line]') ?? []).filter(el =>
        !note.range || el.closest(note.range.lang === 'latin' ? '.latin,[lang="la"]' : '.english,[lang="en"]'));
      const marks = lines.flatMap(el => Array.from(el.querySelectorAll<HTMLElement>('mark.ann')));
      const exact = marks.find(el => el.dataset.annotation === note.id && el.textContent?.trim() === note.quote.trim());
      const hits = lines.filter(l => l.textContent?.includes(note.quote));
      let destination: HTMLElement | undefined = exact;
      if (!destination && note.quote && hits.length === 1 && hits[0].textContent?.split(note.quote).length === 2) {
        const el = hits[0];
        destination = marks.find(m => el.contains(m) && m.textContent === note.quote) ?? el;
        if (destination === el) {
          const range = document.createRange();
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let remaining = el.textContent.indexOf(note.quote);
          let end = remaining + note.quote.length;
          for (let child = walker.nextNode(); child; child = walker.nextNode()) {
            const length = child.textContent?.length ?? 0;
            if (remaining >= 0 && remaining < length) range.setStart(child, remaining);
            if (end <= length) { range.setEnd(child, end); break; }
            remaining -= length; end -= length;
          }
          window.getSelection()?.removeAllRanges();
          window.getSelection()?.addRange(range);
        }
      }
      if (destination) {
        destination.tabIndex = -1;
        destination.focus({preventScroll:true});
        destination.scrollIntoView({block:'center',behavior:'instant'});
      } else setMissingNote(note);
      setTargetNote(null);
    }
    timer = requestAnimationFrame(() => { timer = requestAnimationFrame(locate); });
    return () => { cancel = true; cancelAnimationFrame(timer); };
  }, [targetNote]);

  function onOpenKey(nodeKey: string) {
    // Bible verse hit (concordance/vector results now span scripture):
    // open Sacred Scripture at that verse.
    const verse = nodeKey.match(/^verse:([A-Za-z0-9]+\/\d+\/\d+)$/);
    if (verse) {
      setBibleFocus({ ref: verse[1], nonce: Date.now() });
      setView('bible');
      return;
    }
    // "section:Sancti/02-25#Introitus" — open the reader ON THAT SOURCE DAY,
    // not merely at the same-named section of the day already displayed.
    const m = nodeKey.match(/^section:(.+)#(.+)$/);
    if (!m) return;
    const [, path, section] = m;
    const office = path.startsWith('Horas/');
    const p = office ? path.slice(6) : path;
    const sancti = p.match(/^Sancti\/(\d\d)-(\d\d)/);
    const tempora = p.match(/^Tempora\/(.+)$/);
    if (sancti) {
      setDate(`${date.slice(0, 4)}-${sancti[1]}-${sancti[2]}`);
    } else if (tempora) {
      const iso = dateForWeekKey(tempora[1], date);
      if (iso) setDate(iso);
    }
    if (office) {
      // Office reference: open the office view at the hour the section names.
      const hourOf: [RegExp, string][] = [
        [/matutinum|nocturn|invit|lectio\d/i, 'matutinum'],
        [/laudes/i, 'laudes'],
        [/prima/i, 'prima'],
        [/tertia/i, 'tertia'],
        [/sexta/i, 'sexta'],
        [/nona/i, 'nona'],
        [/vesper/i, 'vesperae'],
        [/completorium/i, 'completorium'],
      ];
      setOfficeHour(hourOf.find(([re]) => re.test(section))?.[1] ?? 'laudes');
      setView('office');
      return;
    }
    // Commune/Ordo/psalm references stay on the current day (full corpus
    // browser is the Phase-2 surface). If a feast outranks the referenced
    // tempora on that date, the reader shows the winner — rubrical reality.
    setFocus({ section, nonce: Date.now() });
    const sid = stationForAnchor(section);
    if (sid) setActiveStation(sid);
    setView('reader');
  }

  // The share landing renders INSTEAD of the shell (no corpus needed — the
  // plaque carries its own text). The CTA routes to the shared position and
  // boots the app properly (reload resolves the destination deep link).
  if (shareLanding) {
    return (
      <ShareLanding
        payload={shareLanding}
        onOpenApp={() => {
          const dest = shareLanding.dest || '#/';
          setShareLanding(null);
          if (location.hash === dest) {
            location.reload();
          } else {
            location.hash = dest;
            location.reload();
          }
        }}
      />
    );
  }

  if (error) {
    return (
      <div className="loading">
        <div>
          <p>The Missal could not open just now. Please try opening it again.</p>
          <button type="button" onClick={() => window.location.reload()}>Try again</button>
        </div>
      </div>
    );
  }
  if (!db) {
    if (view === 'about') {
      return (
        <main style={{ height: '100dvh', overflowY: 'auto' }}>
          <button type="button" onClick={backToPreviousScreen}>Back</button>
          <AboutView />
        </main>
      );
    }
    return (
      <SplashScreen
        ready={false}
        onFinish={() => setSplashVisible(false)}
        onOpenAbout={() => {
          setView('about');
          setSplashVisible(false);
        }}
      />
    );
  }

  return (
    <div className="app" data-rail={railCollapsed ? 'icons' : 'full'}>
      <PageRestartNotice />
      {splashVisible && (
        <SplashScreen
          ready={Boolean(db)}
          onFinish={() => setSplashVisible(false)}
          onOpenAbout={() => {
            setView('about');
            setSplashVisible(false);
          }}
        />
      )}
      <nav className="rail">
        <div className="rail-head">
          <img className="rail-mark" src="/icon.png" alt="" aria-hidden="true" />
          <button
            className="rail-toggle"
            onClick={toggleRail}
            aria-expanded={!railCollapsed}
            aria-label={railCollapsed ? 'Open navigation' : 'Hold navigation open'}
            title={railCollapsed ? 'Open navigation' : 'Collapse to icons'}
          >
            {railCollapsed ? '⇥' : '⇤'}
          </button>
          <div className="brand">SanctissiMissa</div>
        </div>
        {NAV.map((n) => (
          <div className="nav-group-item" key={n.id}>
          {n.id === 'map' && <span className="group-title">Worship</span>}
          {n.id === 'bookstore' && <span className="group-title">Library</span>}
          {n.id === 'journal' && <span className="group-title">Study</span>}
          <button
            key={n.id}
            data-guide={`nav-${n.id}`}
            aria-label={n.label}
            title={n.label}
            aria-current={view === n.id ? 'page' : undefined}
            className={`nav${view === n.id ? ' active' : ''}`}
            onClick={() => {
              if (n.id === 'library') setOpenEdition(null);
              setView(n.id);
            }}
          >
            <span className="ico">{n.ico}</span>
            <span className="label">{n.label}</span>
          </button>
          </div>
        ))}
        <div className="spacer" />
        {UTIL_NAV.map((n) => (
          <button
            key={n.id}
            data-guide={`nav-${n.id}`}
            aria-label={n.label}
            title={n.label}
            aria-current={view === n.id ? 'page' : undefined}
            className={`nav${view === n.id ? ' active' : ''}`}
            onClick={() => setView(n.id)}
          >
            <span className="ico">{n.ico}</span>
            <span className="label">{n.label}</span>
          </button>
        ))}
        {railCollapsed ? (
          <button
            className={`day-chip-icon${dayFlyout ? ' open' : ''}`}
            onClick={() => setDayFlyout((o) => !o)}
            title={day ? `${day.feastName ?? day.weekKey} — ${day.date}` : 'Choose a date'}
            aria-label="Choose a date"
            aria-expanded={dayFlyout}
          >
            <span className="swatch" title={`Liturgical color: ${day?.color}`} />
            <span aria-hidden="true">📅</span>
          </button>
        ) : (
          <div className="day-chip">
            <div className="date-row">
              <span className="swatch" title={`Liturgical color: ${day?.color}`} />
              <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
            </div>
            {day && (
              <>
                <div className="feast">{day.feastName ?? day.weekKey}</div>
                <div className="season">{day.season} · {day.weekday} · {day.weekKey}</div>
              </>
            )}
          </div>
        )}
      </nav>

      {phone && <>
        <nav className="phone-nav" aria-label="Primary">
          {PHONE_TABS.map(t => <button key={t.id} type="button" data-guide={'nav-' + t.id}
            aria-current={(t.id === 'more' ? !PHONE_TABS.some(tab => tab.id === view) : view === t.id) ? 'page' : undefined}
            aria-expanded={t.id === 'more' ? moreOpen : undefined}
            onClick={() => t.id === 'more' ? setMoreOpen(true) : navigate(t.id)}>
            <NavIcon id={t.id} />{t.label}
          </button>)}
        </nav>
        <dialog className="more-menu" data-back-layer="more-menu" aria-label="More resources" ref={moreDialog} onClose={() => setMoreOpen(false)}>
          <div className="more-title">More resources<button type="button" onClick={() => setMoreOpen(false)}>Close</button></div>
          {MORE_GROUPS.map(([heading,ids]) => <section key={heading}>
            <h2>{heading}</h2>
            {ids.map(id => <button type="button" key={id} data-guide={'nav-'+id} onClick={() => navigate(id)}>
              {[...NAV,...UTIL_NAV].find(n => n.id === id)?.label}<span aria-hidden="true">›</span>
            </button>)}
          </section>)}
        </dialog>
      </>}

      {railCollapsed && dayFlyout && (
        <div className="day-flyout" data-back-layer="date-flyout" role="dialog" aria-label="Choose a date">
          <div className="date-row">
            <span className="swatch" title={`Liturgical color: ${day?.color}`} />
            <input
              type="date"
              autoFocus
              value={date}
              onChange={(e) => { if (e.target.value) { setDate(e.target.value); setDayFlyout(false); } }}
            />
            <button type="button" aria-label="Previous day" onClick={() => stepDate(-1)}>‹</button>
            <button type="button" aria-label="Next day" onClick={() => stepDate(1)}>›</button>
            <button className="day-flyout-close" onClick={() => setDayFlyout(false)} aria-label="Close">×</button>
          </div>
          {day && (
            <>
              <div className="feast">{day.feastName ?? day.weekKey}</div>
              <div className="season">{day.season} · {day.weekday} · {day.weekKey}</div>
            </>
          )}
        </div>
      )}

      <div className="main">
        <header className="masthead">
          {phone && <button type="button" className="phone-date" aria-label="Choose a date" aria-expanded={dayFlyout}
            onClick={() => setDayFlyout(v => !v)}>{date} ▾</button>}
          <h1>{day?.feastName ?? day?.weekKey ?? '—'}</h1>
          {day?.winner?.rankClass && !/\b(?:semiduplex|duplex|simplex)\b/i.test(day.winner.rankClass) && <span className="rank-badge">{day.winner.rankClass}</span>}
          <span className="sub">
            {day?.date} · {day?.season} · {day?.temporaPath}
            {day && day.commemorations.length > 0 &&
              ` · Comm.: ${day.commemorations.slice(0, 2).map((c) => c.title ?? c.key).join('; ')}`}
          </span>
        </header>

        <ReaderSurfaceScope active={view === "reference"} surface="Mass Reference rail" onReturn={() => setView("map")}>
          <MapStrip
            key={view === "reference" ? "reference" : "missal"}
            db={db}
            day={day}
            solemn={view !== 'reference' && (sidecar?.getSetting('mass.solemn') ?? '0') === '1'}
            view={view}
            onOpenMap={() => setView('map')}
            activeStation={view === 'reference' ? articleById(referenceArticleId)?.stationId ?? null : activeStation}
            officeHour={officeHour}
            onStation={onStation}
            onReference={id => { selectReferenceArticle(id); setView('reference'); }}
            onCompare={openComparison}
            onHour={setOfficeHour}
            bibleBook={readingBook}
            onBibleRef={(ref) => {
              setBibleFocus({ ref, nonce: Date.now() });
              setView('bible');
            }}
            activeOfficePart={activeOfficePart}
            onOfficePart={(anchor) => setOfficeFocus({ anchor, nonce: Date.now() })}
          />
        </ReaderSurfaceScope>

        <PassageContext.Provider value={{ sourceDate:date, sourceHour:view === 'office' ? officeHour : undefined,
          sourceView:view === 'reader' || view === 'office' || view === 'bible' ? view : undefined }}>
        <ReaderSurfaceScope
          key={view === 'reference' ? 'reference-body' : view === 'library' && openEdition ? `library:${openEdition.editionId}` : 'other-body'}
          active={view === 'reference' || (view === 'library' && Boolean(openEdition))}
          surface={view === 'reference' ? 'Mass Reference article' : 'Library reader'}
          returnLabel={view === 'library' ? 'Return to My Library' : 'Return to Holy Mass'}
          onReturn={() => { if (view === 'library') setOpenEdition(null); else setView('map'); }}
        >
        <ResizableInspectorLayout
          sidecar={sidecar}
          main={
            <>
              {view === 'map' && (
                <div className="content map-wrap">
                  <SubwayMap
                    db={db}
                    day={day}
                    solemn={(sidecar?.getSetting('mass.solemn') ?? '0') === '1'}
                    onStation={onStation}
                    onReference={id => { selectReferenceArticle(id); setView('reference'); }}
            onCompare={openComparison}
                  />
                  <section className="journal-invitation" aria-labelledby="journal-invitation-title">
                    <h2 id="journal-invitation-title">Explore and deepen your Living Literary relationship through Exegesis</h2>
                    <p>Which line stayed with you? Link a reflection to its passage and revisit it as new connections emerge.</p>
                    <button type="button" onClick={() => setView('journal')}>Open my journal</button>
                  </section>
                </div>
              )}
              {view === 'reader' && day && (
                <ReaderView
                  db={db}
                  day={day}
                  focusSection={focus.section}
                  focusNonce={focus.nonce}
                  sidecar={sidecar}
                  onAction={openAction}
                  onCapture={openCapture}
                  onVisibleSection={onVisibleSection}
                />
              )}
              {view === 'calendar' && (
                <CalendarView db={db} selected={date} onPick={(iso) => { setDate(iso); setView('reader'); setFocus({ section: null, nonce: 0 }); }} />
              )}
              {view === 'annotations' && (
                <AnnotationIndex db={db} onOpenKey={onOpenKey} onPassage={openAnnotation}
                  onJournal={a => { if (a.sourceDate) setDate(a.sourceDate); openCapture({quote:a.quote,quoteAlt:a.quoteAlt,anchor:a.nodeKey}); }} />
              )}
              {view === 'office' && (
                <OfficeView
                  db={db}
                  day={day}
                  hour={officeHour}
                  onHour={setOfficeHour}
                  sidecar={sidecar}
                  onAction={openAction}
                  onCapture={openCapture}
                  focusPart={officeFocus ?? undefined}
                  onActivePart={setActiveOfficePart}
                />
              )}
              {view === 'bible' && (
                <BibleView
                  db={db}
                  focusRef={bibleFocus.ref}
                  focusNonce={bibleFocus.nonce}
                  onBookChange={setReadingBook}
                  sidecar={sidecar}
                  onAction={openAction}
                  onCapture={openCapture}
                  onOpenKey={onOpenKey}
                />
              )}
              {view === 'journal' && sidecar && (
                <JournalView
                  db={db}
                  sidecar={sidecar}
                  day={day}
                  onOpenKey={onOpenKey}
                  focusAccId={pendingAccId}
                  onFocusConsumed={() => setPendingAccId(null)}
                />
              )}
              {view === 'journal' && !sidecar && (
                <div className="content"><p>Opening your journal…</p></div>
              )}
              {view === 'homily' && sidecar && (
                <HomilyPlanner db={db} sidecar={sidecar} day={day} onOpenKey={(key, iso) => { onOpenKey(key); setDate(iso); }} />
              )}
              {view === 'homily' && !sidecar && (
                <div className="content"><p>Opening your homily planner…</p></div>
              )}
              {view === 'bookstore' && (
                <BookstoreView
                  store={libraryStore}
                  installer={libraryInstaller}
                  onOpenEdition={(editionId) => {
                    setOpenEdition({ editionId });
                    setView('library');
                  }}
                  onOpenLibrary={() => {
                    setOpenEdition(null);
                    setView('library');
                  }}
                />
              )}
              {view === 'library' && openEdition && (
                <LibraryReader
                  key={openEdition.editionId}
                  db={db}
                  sidecar={sidecar}
                  editionId={openEdition.editionId}
                  initialSectionId={openEdition.sectionId}
                  store={libraryStore}
                  media={libraryMedia}
                  installer={libraryInstaller}
                  recordingController={recordingController}
                  onAction={openAction}
                  onCapture={openCapture}
                  onBack={() => setOpenEdition(null)}
                />
              )}
              {view === 'library' && !openEdition && (
                <LibraryView
                  store={libraryStore}
                  installer={libraryInstaller}
                  onOpenEdition={(editionId) => setOpenEdition({ editionId })}
                  onOpenBookstore={() => setView('bookstore')}
                />
              )}
              {view === 'reference' && (
                <MassReferenceView
                  db={db}
                  sidecar={sidecar}
                  selectedArticleId={referenceArticleId}
                  selectionNonce={referenceNonce}
                  comparisonOpen={comparisonArticleId !== null}
                  onCompare={openComparison}
                  onSelectArticle={selectReferenceArticle}
                  onAction={openAction}
                  onCapture={openCapture}
                  onOpenStation={onStation}
                />
              )}
              {view === 'settings' && (
                <SettingsView sidecar={sidecar} corpus={db} onOpenJournal={() => setView('journal')} />
              )}
              {view === 'about' && <AboutView />}
            </>
          }
          inspector={
            action ? (
              <MeaningPanel db={db} action={action} onClose={backToPreviousScreen} onOpenKey={onOpenKey} />
            ) : capture && sidecar ? (
              <JournalSidecar db={db} sidecar={sidecar} capture={capture} day={day} onClose={() => setCapture(null)} onOpenKey={onOpenKey} />
            ) : null
          }
        />
        </ReaderSurfaceScope>
        </PassageContext.Provider>
        {missingNote && <div className="lost-passage" role="alert">
          <p>The original selection could not be located uniquely. Your annotation is saved.</p>
          <blockquote>{missingNote.quote}</blockquote>
          <button type="button" onClick={() => {setMissingNote(null); if (view !== 'annotations') backToPreviousScreen();}}>Return to annotations</button>
        </div>}
      </div>

      {(view === 'reader' || view === 'office') && (
        <TrayPanel sidecar={sidecar} open={trayOpen} onToggle={() => setTrayOpen((o) => !o)} onPresentationChange={onPresentationChange} />
      )}

      <AudioMiniPlayer />

      <OrientationGuide />

      <OrdinaryFormComparisonDialog
        article={articleById(comparisonArticleId)}
        showOpenArticle={view !== 'reference' || referenceArticleId !== comparisonArticleId}
        onOpenArticle={id => { setComparisonArticleId(null); selectReferenceArticle(id); setView('reference'); }}
        onClose={() => setComparisonArticleId(null)}
      />

      {/* Mandatory app chrome: copyright + version bottom-right on every surface. */}
      <footer className="version-tag" title={`Build ${versionInfo.buildNumber} · ${versionInfo.buildDate}`}>
        <span className="version-copyright">Copyright © 2026 Robin L. M. Cheung, MBA. All rights reserved.</span>
        <span className="version-sep" aria-hidden="true"> · </span>
        <span className="version-num">v{versionInfo.version}</span>
      </footer>

      {/* CC16: deferred self-update chip — shown only when a new worker took
          over while unsaved editor work was on screen. */}
      {updateReady && (
        <button className="sam-update-chip" onClick={() => { setUpdateReady(false); applyPendingUpdate(); }}>
          ↻ Update ready — reload
        </button>
      )}

    </div>
  );
}


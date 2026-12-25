/**
 * The ever-present map strip — HelloWord's defining affordance, restored.
 * A compact horizontal subway line pinned under the masthead on every view,
 * so the user always knows where in the Mass (or the Office) they are and can
 * jump anywhere with one tap. Mechanism follows HelloWord's sticky-header map
 * (ordered stations, index-based past/active/future, auto-centering on the
 * active stop); theming is ours — gold Catechumens segment, deep-red Faithful
 * segment, interchange rings in the day's liturgical color, and the blue
 * Office line for the breviary variant (novel: HelloWord had no Office map).
 */

import ScriptureStrip from './ScriptureStrip.tsx';
import { resolveLiturgicalExplanations, stationExplanations, teachingForStation, teachingStripStations } from '../core/liturgy/reEdification.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  MASS_ORDO,
  stationAnchorFor, type Station,
} from '../core/model/massOrdo.ts';
import { principalMassStops, massAccordionStations, massMapScrollDelta, MASS_PRINCIPAL_IDS, type MassPrincipalId } from '../core/model/massMapGroups.ts';
import { readerAnchorsForDay, massTextsBySection, massExplanationEvidence } from '../core/data/liturgicalDay.ts';
import { selectedStationPropers, stationProperCards, type StationProper } from '../core/data/stationPropers.ts';
import { STATION_INFO } from '../core/model/stationLore.ts';
import { articleForStation } from '../core/reference/massReference.ts';
import MapStationButton from './MapStationButton.tsx';
import { stationIncipits, type Incipit } from '../core/data/stationIncipits.ts';
import { buildHour } from '../core/office/engine.ts';
import { officePartsOf } from './OfficeHourMap.tsx';
import type { CorpusDb } from '../core/data/corpusDb.ts';
import type { DayInfo } from '../core/data/types.ts';
import type { Season } from '../core/calendar/computus.ts';
import MapFlyout, { type FlyoutData } from './MapFlyout.tsx';
import { useBackLayer } from './backLayers.ts';
import LiturgicalExplanationControl from './LiturgicalExplanation.tsx';

interface Props {
  db: CorpusDb | null;
  day: DayInfo | null;
  view: string;
  solemn?: boolean;
  /** Station id of the reader's current position (null = no journey yet). */
  activeStation: string | null;
  /** Selected canonical hour when the office view is active. */
  officeHour: string;
  onOpenMap: () => void;
  onStation: (s: Station) => void;
  onReference: (id: string) => void;
  onCompare: (articleId: string) => void;
  onHour: (id: string) => void;
  /** Open book when the scripture view is active (chip highlight). */
  bibleBook?: string | null;
  /** Scripture strip navigation: "Book/chapter" ref (e.g. "Gen/3"). */
  onBibleRef?: (ref: string) => void;
  /** Office parts (strip variant): anchor under the reading band. */
  activeOfficePart?: string | null;
  /** Office parts (strip variant): scroll the office reader to a part. */
  onOfficePart?: (anchor: string) => void;
}

const ordoIndex = (id: string) => MASS_ORDO.findIndex((s) => s.id === id);

export default function MapStrip({ db, day, view, solemn = false, activeStation, officeHour, onOpenMap, onStation, onReference, onCompare, bibleBook, onBibleRef, activeOfficePart, onOfficePart }: Props) {
  const [space, setSpace] = useState(0);
  const [choose, setChoose] = useState(false);
  const picker = useRef<HTMLDialogElement>(null);
  const [flyout, setFlyout] = useState<FlyoutData | null>(null);
  const [expandedMassGroup, setExpandedMassGroup] = useState<MassPrincipalId | null>(null);
  const massRouteRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  const [branchRect, setBranchRect] = useState<DOMRect | null>(null);
  const branchRef = useRef<HTMLDivElement>(null);
  const branchAnchor = useRef<HTMLButtonElement | null>(null);
  const branchTimer = useRef<number | null>(null);
  const suppressFocus = useRef(false);

  const cancelBranchDismiss = () => {
    if (branchTimer.current !== null) window.clearTimeout(branchTimer.current);
    branchTimer.current = null;
  };
  const closeBranch = (restore = false) => {
    cancelBranchDismiss();
    setPinned(false); setExpandedMassGroup(null); setBranchRect(null);
    if (restore && branchAnchor.current) {
      suppressFocus.current = true;
      branchAnchor.current.focus({ preventScroll: true });
      suppressFocus.current = false;
    }
    branchAnchor.current = null;
  };
  const openBranch = (id: MassPrincipalId, el: HTMLButtonElement, pin = false) => {
    cancelBranchDismiss();
    branchAnchor.current = el;
    setBranchRect(el.getBoundingClientRect());
    setExpandedMassGroup(id);
    setPinned(pin);
  };
  const deferClose = () => {
    cancelBranchDismiss();
    if (pinned) return;
    branchTimer.current = window.setTimeout(() => {
      const focused = document.activeElement;
      if (branchRef.current?.contains(focused) ||
          document.querySelector('.mass-context-menu, .gloria-omission-dialog[open]')) return;
      closeBranch();
    }, 230);
  };
  const lastMassExploration = useRef(0);

  const office = view === 'office';
  const scripture = view === 'bible';
  const reference = view === 'reference';
  const stripRef = useRef<HTMLElement>(null);
  const season = (day?.season ?? 'Time after Pentecost') as Season;
  // A strip stop appears exactly when the reader will render its anchor
  // that day (D14: no dead clicks) — the chant switches and Sunday-only
  // stations vary with the day, not just the season.
  const anchors = useMemo(
    () => (!reference && db && day ? readerAnchorsForDay(db, day) : new Set<string>()),
    [db, day, reference],
  );
  const textOf = useMemo(
    () => (!reference && db && day ? massTextsBySection(db, day) : () => null),
    [db, day, reference],
  );
  const explanations = useMemo(() =>
    !office && !scripture && !reference && db && day ? resolveLiturgicalExplanations(day, massExplanationEvidence(db, day, solemn)) : [],
    [office, scripture, reference, db, day, solemn],
  );
  const contextExplanations = explanations.filter(e => e.topic === 'color' || e.topic === 'commemorations');
  const omitted = useMemo(() => new Set(MASS_ORDO.filter(s => teachingForStation(explanations, s.id)).map(s => s.id)), [explanations]);
  const stations = useMemo(
    () => office || scripture ? [] : reference ? MASS_ORDO.filter(s => articleForStation(s.id)) :
      massAccordionStations(teachingStripStations(season, explanations), season, omitted, anchors, textOf),
    [office, scripture, reference, season, anchors, textOf, omitted, explanations],
  );
  const massGroups = useMemo(() => principalMassStops(stations), [stations]);
  useBackLayer('route-picker', choose, () => setChoose(false));
  // With a mouse the branch is a hover card that leaves with the pointer.
  useBackLayer('mass-branch', massGroups.some(g => g.id === expandedMassGroup) && branchRect !== null && !matchMedia('(hover: hover)').matches, () => closeBranch(true));
  const dayPropers = useMemo(() => (db && day && !office && !scripture && !reference
    ? selectedStationPropers(db, day, solemn, anchors)
    : new Map<string, StationProper>()), [db, day, solemn, anchors, office, scripture, reference]);
  const properCardsFor = (s: Station) => reference ? [] : stationProperCards(s, dayPropers, anchors, textOf);
  const readAnchor = (anchor: string) => {
    const station = MASS_ORDO.find(s => s.sectionKey === anchor);
    if (station) { setChoose(false); onStation(station); }
  };


  const incipits = useMemo(
    () => (!reference && db && day ? stationIncipits(db, day) : new Map<string, Incipit>()),
    [db, day, reference],
  );
  useEffect(() => {
    setFlyout(null);
    setChoose(false);
    closeBranch();
    lastMassExploration.current = 0;
    if (massRouteRef.current) massRouteRef.current.scrollLeft = 0;
  }, [day?.date, view, officeHour]);
  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const measure = () => setSpace(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [view]);
  useEffect(() => {
    if (choose) picker.current?.showModal();
  }, [choose]);

  // Index-based journey state. When the active station isn't on the strip
  // (a fold-out branch or detail stop), light the nearest preceding stop.
  let activeIdx = stations.findIndex((s) => s.id === activeStation);
  if (!reference && !office && activeIdx < 0 && activeStation) {
    const target = ordoIndex(activeStation);
    if (target >= 0) {
      stations.forEach((s, i) => {
        if (ordoIndex(s.id) <= target) activeIdx = i;
      });
    }
  }

  if (!reference && (activeIdx < 0 || omitted.has(stations[activeIdx]?.id))) {
    activeIdx = stations.findIndex(s => !omitted.has(s.id));
  }
  const currentMassStation = stations[activeIdx];
  // Scroll only the route viewport, once per changed reading position.
  // A manual sweep along the route must not be reset by unrelated renders.
  useEffect(() => {
    const viewport = massRouteRef.current;
    const marker = viewport?.querySelector<HTMLElement>('[data-mass-current]');
    if (!viewport || !marker || Date.now() - lastMassExploration.current < 900) return;
    const vr = viewport.getBoundingClientRect();
    const mr = marker.getBoundingClientRect();
    viewport.scrollLeft += massMapScrollDelta(vr.left, vr.right, mr.left, mr.right);
  }, [currentMassStation?.id, activeStation, day?.date, view]);

  useEffect(() => () => cancelBranchDismiss(), []);
  useEffect(() => {
    if (!expandedMassGroup) return;
    const outside = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (branchRef.current?.contains(target) || branchAnchor.current?.contains(target) ||
          target.closest('.mass-context-menu, .gloria-omission-dialog, .mass-route-group')) return;
      closeBranch();
    };
    const keyboard = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.mass-context-menu, .gloria-omission-dialog[open]')) {
        e.preventDefault(); closeBranch(true);
      }
    };
    const align = () => {
      const rect = branchAnchor.current?.getBoundingClientRect();
      if (rect) setBranchRect(rect);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', keyboard);
    window.addEventListener('resize', align);
    window.addEventListener('scroll', align, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', keyboard);
      window.removeEventListener('resize', align);
      window.removeEventListener('scroll', align, true);
    };
  }, [expandedMassGroup]);

  const parts = useMemo(() => {
    if (!office || !db || !day) return [];
    try { return officePartsOf(buildHour(db, day, officeHour)); }
    catch { return []; }
  }, [office, db, day, officeHour]);
  if (scripture && db && onBibleRef) return <ScriptureStrip db={db} active={bibleBook} navigate={onBibleRef} />;
  const route = office ? parts.map(p => ({ id: p.anchor, label: p.label, segment: 'office', proper: true }))
    : stations.map(s => ({ id: s.id, label: s.latin, segment: s.line, proper: s.kind === 'proper' || s.kind === 'switch' }));
  const index = office ? Math.max(0, parts.findIndex(p => p.anchor === activeOfficePart)) : activeIdx;
  // Use the measured area after the rail. The entire line stays stationary.
  const teachingWidth = stations.reduce((width, s) => {
    const replacement = teachingForStation(explanations, s.id);
    return width + (replacement ? 64 : 0) + stationExplanations(explanations, s.id).filter(e => e !== replacement).length * 112;
  }, contextExplanations.length * 112);
  if (office && (choose || !route.length || space < route.length * 60 + 32 + teachingWidth)) {
    const label = 'Office';
    const adjacent = (direction: number) => {
      let i = index + direction;
      while (route[i] && omitted.has(route[i].id)) i += direction;
      return i;
    };
    const jump = (i: number) => {
      const stop = route[i];
      if (!stop || omitted.has(stop.id)) return;
      setChoose(false);
      onOfficePart?.(stop.id);
    };
    const arrow = (direction: number) => {
      const i = adjacent(direction);
      return <button type="button" className="route-step" disabled={!route[i]} onClick={() => jump(i)}
        aria-label={direction < 0 ? 'Previous station' : 'Next station'} title={route[i]?.label}>{direction < 0 ? '‹' : '›'}</button>;
    };
    return <nav ref={stripRef} className="mapstrip compact" aria-label={label + ' subway map'}>
      {arrow(-1)}
      <button type="button" className="route-overview" aria-label={label + ' · ' + (route[index]?.label ?? label)}
        onClick={() => setChoose(true)}>
        <span className="route-track" aria-hidden="true">{route.map((r,i) =>
          <span key={r.id} className={['mstation', 'seg-' + r.segment, r.proper ? 'proper' : '', i === index ? 'active' : '', omitted.has(r.id) ? 'omitted' : ''].join(' ')}>
            <span className="mdot" />
          </span>)}</span>
        <span className="route-current" aria-current="step"><small>{label}</small>{route[index]?.label ?? day?.weekKey}</span>
      </button>
      {arrow(1)}
      {choose && <dialog className="route-picker" data-back-layer="route-picker" ref={picker} aria-label={label} onClose={() => setChoose(false)}>
        <div><strong>{label}</strong><button type="button" onClick={() => setChoose(false)}>Close</button></div>
        {route.map((r,i) => {
          const replacement = teachingForStation(explanations, r.id);
          const extra = stationExplanations(explanations, r.id).filter(e => e !== replacement);
          const nav = <button type="button" key={r.id}
            className="route-option" disabled={omitted.has(r.id)} aria-current={i===index ? 'step' : undefined}
            onClick={() => jump(i)}>{r.label}</button>;
          if (!replacement && !extra.length) return nav;
          return <div key={r.id} className="liturgical-explanation-list">
            {replacement ? <LiturgicalExplanationControl explanation={replacement} variant="picker" className="route-option" onReadAnchor={readAnchor} /> : nav}
            {extra.map(e => <LiturgicalExplanationControl key={e.topic + e.anchor} explanation={e} variant="picker" />)}
          </div>;
        })}
        {contextExplanations.length > 0 && <div className="liturgical-explanation-list">
          {contextExplanations.map(e => <LiturgicalExplanationControl key={e.topic} explanation={e} variant="picker" />)}
        </div>}
      </dialog>}
    </nav>;
  }

  if (office) {
    const activeIdx = index;
    return (
      <nav ref={stripRef} className="mapstrip office" aria-label="Parts of this hour" onMouseLeave={() => setFlyout(null)}>
        {parts.map((p, i) => (
          <button
            key={p.anchor}
            className={`mstation seg-office proper${i === activeIdx ? ' active' : ''}`}
            onClick={() => onOfficePart?.(p.anchor)}
            aria-current={i === activeIdx ? 'step' : undefined}
            title={p.label}
          >
            <span className="mdot" />
            <span className="mlabel">{p.label}</span>
          </button>
        ))}
        {flyout && <MapFlyout {...flyout} />}
      </nav>
    );
  }

  const referenceFor = (s: Station) => {
    const article = articleForStation(s.id);
    return article ? () => { closeBranch(); onReference(article.id); } : undefined;
  };
  const compareFor = (s: Station) => {
    const article = articleForStation(s.id);
    return article ? () => { closeBranch(); onCompare(article.id); } : undefined;
  };
  const readFor = (anchor: string) => {
    const destination = stations.find(s => !omitted.has(s.id) && s.sectionKey === anchor && stationAnchorFor(s, anchors, textOf) !== null);
    return destination ? () => { closeBranch(); onStation(destination); } : undefined;
  };
  const renderMassStation = (s: Station, label = s.latin, inBranch = false, principalCurrent = false, branchAvailable = false) => {
    const i = stations.indexOf(s);
    const replacement = teachingForStation(explanations, s.id);
    const extra = stationExplanations(explanations, s.id).filter(e => e !== replacement);
    const isProper = s.kind === 'proper' || s.kind === 'switch';
    const isCurrent = principalCurrent || i === activeIdx;
    const state = activeIdx < 0 ? '' : isCurrent ? ' active' : i < activeIdx ? ' past' : ' future';
    const navigation = replacement
      ? <LiturgicalExplanationControl key={s.id} explanation={replacement} variant={inBranch ? 'map' : 'strip'} className={inBranch ? '' : `mstation seg-${s.line} conditional omitted`} onReadAnchor={readFor(replacement.anchor)} onReference={referenceFor(s)} onCompare={compareFor(s)} />
      : (
        <MapStationButton key={s.id} station={s} referenceMode={reference} active={!omitted.has(s.id)} incipit={incipits.get(s.id) ?? null} suppressTip={branchAvailable || inBranch && properCardsFor(s).length > 0}
          onStation={st => { closeBranch(); onStation(st); }} onReference={id => { closeBranch(); onReference(id); }} onCompare={id => { closeBranch(); onCompare(id); }}
          className={`mstation seg-${s.line}${isProper ? ' proper' : ''}${s.kind === 'conditional' ? ' conditional' : ''}${state}`}
          aria-label={`${label} — ${s.english}`}
          aria-current={isCurrent ? 'step' : undefined}
          data-mass-current={!inBranch && isCurrent ? '' : undefined}
        >
          <span className="mdot" />
          <span className="mlabel">{label}</span>
        </MapStationButton>
      );
    if (!inBranch || !extra.length) return navigation;
    return <div key={s.id} className="liturgical-strip-pair">
      {navigation}
      {extra.map(e => <LiturgicalExplanationControl key={e.topic + e.anchor} explanation={e} variant={inBranch ? 'map' : 'strip'} className={inBranch ? '' : 'liturgical-strip-context'} onReadAnchor={readFor(e.anchor)} onReference={referenceFor(s)} onCompare={compareFor(s)} />)}
    </div>;
  };
  const group = massGroups.find(g => g.id === expandedMassGroup);
  const right = group ? MASS_PRINCIPAL_IDS.indexOf(group.id) % 2 === 1 : false;
  const branchExtras = (s: Station) => stationExplanations(explanations, s.id).filter(e => e !== teachingForStation(explanations, s.id));
  const hasBranch = (g: typeof massGroups[number]) => g.children.length > 0 || properCardsFor(g.station).length > 0 || branchExtras(g.station).length > 0;
  const cardsSeen = new Set<string>();
  const renderProperCards = (s: Station) => properCardsFor(s).filter(p => {
    if (cardsSeen.has(p.anchor)) return false;
    cardsSeen.add(p.anchor); return true;
  }).map(p => (
    <article className="mass-proper-card" key={p.anchor}>
      <button type="button" className="mass-proper-title" onClick={() => { closeBranch(); onStation({ ...s, sectionKey: p.anchor }); }}>{p.title} <span aria-hidden="true">›</span></button>
      {p.latin && <div lang="la" className="mass-proper-la">{p.latin}</div>}
      {p.english && <div lang="en" className="mass-proper-en">{p.english}</div>}
    </article>
  ));
  const sideRoom = branchRect ? window.innerWidth - branchRect.right - 8 : 0;
  const horizontal = right && window.innerWidth >= 640;
  const width = Math.min(horizontal ? Math.max(360, Math.min(720, sideRoom)) : 320, window.innerWidth - 16);
  const left = branchRect ? Math.max(8, Math.min(horizontal ? branchRect.right - 24 : branchRect.left, window.innerWidth - width - 8)) : 8;
  const top = branchRect ? Math.max(8, Math.min(branchRect.bottom, window.innerHeight - 140)) : 8;
  const branch = group && branchRect && createPortal(
    <div id="mass-station-details" data-back-layer="mass-branch" ref={branchRef} className={`mass-hover-branch seg-${group.station.line} ${horizontal ? 'branch-right' : 'branch-down'}${reference ? ' mass-reference-rail' : ''}`}
      style={{ left, top, width, maxHeight: window.innerHeight - top - 8 }}
      role="group" aria-label={`${group.label}: ${group.station.english}`}
      onPointerEnter={cancelBranchDismiss} onPointerLeave={deferClose}
      onFocusCapture={cancelBranchDismiss}
      onKeyDown={e => {
        if (e.key !== 'Tab' || !branchRef.current?.contains(e.target as Node)) return;
        const items = Array.from(branchRef.current.querySelectorAll<HTMLButtonElement>('button'));
        if (e.shiftKey && e.target === items[0]) {
          e.preventDefault(); closeBranch(true);
        } else if (!e.shiftKey && e.target === items[items.length - 1]) {
          const routeControls = Array.from(massRouteRef.current?.querySelectorAll<HTMLButtonElement>('.mass-route-group > button.mstation, .mass-route-line > button') ?? []);
          const index = routeControls.indexOf(branchAnchor.current!);
          const next = routeControls[index + 1] ?? stripRef.current?.querySelector<HTMLButtonElement>('.mass-full-map');
          closeBranch();
          if (next) { e.preventDefault(); requestAnimationFrame(() => next.focus()); }
        }
      }}
      onBlurCapture={e => {
        const next = e.relatedTarget as HTMLElement | null;
        if (next && (branchRef.current?.contains(next) || branchAnchor.current?.contains(next) || next.closest('.mass-context-menu, .gloria-omission-dialog'))) return;
        deferClose();
      }}>
      <header><strong>{group.label}</strong><span>{STATION_INFO[group.station.id]?.about ?? group.station.english}</span></header>
      <div className="mass-hover-stations">
        {renderProperCards(group.station)}
        {branchExtras(group.station).map(e => <LiturgicalExplanationControl key={e.topic + e.anchor} explanation={e} variant="map" onReadAnchor={readFor(e.anchor)} onReference={referenceFor(group.station)} onCompare={compareFor(group.station)} />)}
        {group.children.map(s => <div className="mass-subordinate" key={s.id}>{renderMassStation(s, s.latin, true)}
          {!omitted.has(s.id) && renderProperCards(s)}
        </div>)}
      </div>
    </div>, document.body);

  const recordMassExploration = () => { lastMassExploration.current = Date.now(); };
  return (
    <nav ref={stripRef} className={`mapstrip mass-accordion${reference ? " mass-reference-rail" : ""}`} aria-label={reference ? "Mass Reference route" : "The Mass, one line — you are here"} onMouseLeave={() => setFlyout(null)}>
      {reference && <span className="mass-reference-tag">Mass Reference</span>}
      <div
        ref={massRouteRef}
        className="mass-route-viewport"
        tabIndex={0}
        role="group"
        aria-label="Mass route — scroll horizontally for more signposts"
        onPointerDown={recordMassExploration}
        onPointerMove={e => { if (e.buttons) recordMassExploration(); }}
        onTouchMove={recordMassExploration}
        onWheel={recordMassExploration}
        onScroll={() => setFlyout(null)}
      >
        <div className="mass-route-line">
          {massGroups.map(group => {
            const principal = group.station;
            const isCurrent = principal.id === currentMassStation?.id || group.children.some(s => s.id === currentMassStation?.id);
            const isExpanded = expandedMassGroup === group.id;
            const expandable = hasBranch(group);
            const mainButton = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('button.mstation');
            const openFrom = (el: HTMLElement, pin = false) => {
              const anchor = mainButton(el);
              if (anchor) openBranch(group.id, anchor, pin);
            };
            return <div key={group.id} className={`mass-route-group seg-${principal.line}`}
              onPointerEnter={e => {
                if (e.pointerType === 'touch' || e.buttons) return;
                if (expandable) { if (isExpanded) cancelBranchDismiss(); else openFrom(e.currentTarget); }
                else closeBranch();
              }}
              onPointerLeave={deferClose}
              onFocusCapture={e => {
                if (!e.currentTarget.contains(e.target as Node) || suppressFocus.current || !expandable) return;
                if ((e.target as HTMLElement).matches(':focus-visible') && !isExpanded) openFrom(e.currentTarget);
              }}
              onBlurCapture={e => {
                const next = e.relatedTarget as Node | null;
                if (!e.currentTarget.contains(next) && !branchRef.current?.contains(next)) deferClose();
              }}
              onKeyDown={e => {
                if (expandable && (e.key === 'ArrowDown' || e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey && isExpanded && (e.target as HTMLElement).classList.contains('mass-branch-chevron')))) {
                  e.preventDefault();
                  if (!isExpanded) openFrom(e.currentTarget);
                  requestAnimationFrame(() => (branchRef.current?.querySelector<HTMLElement>('button[aria-current="step"]') ?? branchRef.current?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true }));
                }
              }}
            >
              {renderMassStation(principal, group.label, false, isCurrent, expandable)}
              {expandable && <button type="button" className="mass-branch-chevron" aria-label={`Details for ${group.label}`}
                aria-expanded={isExpanded} onClick={e => {
                  e.stopPropagation();
                  if (isExpanded && pinned) closeBranch(); else openFrom(e.currentTarget.parentElement!, true);
                }} aria-controls={isExpanded ? 'mass-station-details' : undefined}>
                <span aria-hidden="true">{isExpanded ? '▴' : '▾'}</span>
              </button>}
            </div>;
          })}
          {contextExplanations.map(e => <LiturgicalExplanationControl key={e.topic} explanation={e} variant="strip" className="liturgical-strip-context" onReadAnchor={readFor(e.anchor)} />)}
        </div>
      </div>
      {branch}
      {view !== 'map' && !reference && <button type="button" className="mass-full-map" onClick={onOpenMap}>Full map</button>}
      {flyout && <MapFlyout {...flyout} />}
    </nav>
  );
}

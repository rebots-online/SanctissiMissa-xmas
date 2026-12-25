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
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  MASS_ORDO,
  type Station,
} from '../core/model/massOrdo.ts';
import { groupMassMapStations, massAccordionStations, massMapScrollDelta, toggleMassMapGroup, type MassMapGroupId } from '../core/model/massMapGroups.ts';
import { readerAnchorsForDay, massTextsBySection, massExplanationEvidence } from '../core/data/liturgicalDay.ts';
import { STATION_INFO } from '../core/model/stationLore.ts';
import { stationIncipits, type Incipit } from '../core/data/stationIncipits.ts';
import { buildHour } from '../core/office/engine.ts';
import { officePartsOf } from './OfficeHourMap.tsx';
import type { CorpusDb } from '../core/data/corpusDb.ts';
import type { DayInfo } from '../core/data/types.ts';
import type { Season } from '../core/calendar/computus.ts';
import MapFlyout, { type FlyoutData } from './MapFlyout.tsx';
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

export default function MapStrip({ db, day, view, solemn = false, activeStation, officeHour, onOpenMap, onStation, bibleBook, onBibleRef, activeOfficePart, onOfficePart }: Props) {
  const [space, setSpace] = useState(0);
  const [choose, setChoose] = useState(false);
  const picker = useRef<HTMLDialogElement>(null);
  const [flyout, setFlyout] = useState<FlyoutData | null>(null);
  const [expandedMassGroup, setExpandedMassGroup] = useState<MassMapGroupId | null>(null);
  const massRouteRef = useRef<HTMLDivElement>(null);
  const pendingMassGroup = useRef<MassMapGroupId | null>(null);
  const lastMassExploration = useRef(0);

  const office = view === 'office';
  const scripture = view === 'bible';
  const stripRef = useRef<HTMLElement>(null);
  const season = (day?.season ?? 'Time after Pentecost') as Season;
  // A strip stop appears exactly when the reader will render its anchor
  // that day (D14: no dead clicks) — the chant switches and Sunday-only
  // stations vary with the day, not just the season.
  const anchors = useMemo(
    () => (db && day ? readerAnchorsForDay(db, day) : new Set<string>()),
    [db, day],
  );
  const textOf = useMemo(
    () => (db && day ? massTextsBySection(db, day) : () => null),
    [db, day],
  );
  const explanations = useMemo(() =>
    !office && !scripture && db && day ? resolveLiturgicalExplanations(day, massExplanationEvidence(db, day, solemn)) : [],
    [office, scripture, db, day, solemn],
  );
  const contextExplanations = explanations.filter(e => e.topic === 'color' || e.topic === 'commemorations');
  const omitted = useMemo(() => new Set(MASS_ORDO.filter(s => teachingForStation(explanations, s.id)).map(s => s.id)), [explanations]);
  const stations = useMemo(
    () => office || scripture ? [] :
      massAccordionStations(teachingStripStations(season, explanations), season, omitted, anchors, textOf),
    [office, scripture, season, anchors, textOf, omitted, explanations],
  );
  const massGroups = useMemo(() => groupMassMapStations(stations), [stations]);
  const readAnchor = (anchor: string) => {
    const station = MASS_ORDO.find(s => s.sectionKey === anchor);
    if (station) { setChoose(false); onStation(station); }
  };


  const incipits = useMemo(
    () => (db && day ? stationIncipits(db, day) : new Map<string, Incipit>()),
    [db, day],
  );
  useEffect(() => {
    setFlyout(null);
    setChoose(false);
    setExpandedMassGroup(null);
    pendingMassGroup.current = null;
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

  const flyoutAt = (el: HTMLElement): { x: number; y: number } => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2 - 160, y: r.bottom + 8 };
  };

  const showStation = (s: Station, el: HTMLElement) =>
    setFlyout({
      title: s.latin,
      subtitle: s.english + (s.note ? ` — ${s.note}` : ''),
      incipit: incipits.get(s.id) ?? null,
      about: STATION_INFO[s.id]?.about ?? null,
      ...flyoutAt(el),
    });

  // Index-based journey state. When the active station isn't on the strip
  // (a fold-out branch or detail stop), light the nearest preceding stop.
  let activeIdx = stations.findIndex((s) => s.id === activeStation);
  if (!office && activeIdx < 0 && activeStation) {
    const target = ordoIndex(activeStation);
    if (target >= 0) {
      stations.forEach((s, i) => {
        if (ordoIndex(s.id) <= target) activeIdx = i;
      });
    }
  }

  if (activeIdx < 0 || omitted.has(stations[activeIdx]?.id)) {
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

  // Expanding a group farther along the line can collapse an earlier group
  // and shift the selected signpost. Keep the explicitly selected signpost
  // in view; never re-expand it merely because the reader moved.
  useLayoutEffect(() => {
    const selected = pendingMassGroup.current;
    pendingMassGroup.current = null;
    const viewport = massRouteRef.current;
    const signpost = selected && viewport?.querySelector<HTMLElement>(`[data-mass-signpost="${selected}"]`);
    if (!viewport || !signpost) return;
    const vr = viewport.getBoundingClientRect();
    const sr = signpost.getBoundingClientRect();
    viewport.scrollLeft += massMapScrollDelta(vr.left, vr.right, sr.left, sr.right);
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
      {choose && <dialog className="route-picker" ref={picker} aria-label={label} onClose={() => setChoose(false)}>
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

  const renderMassStation = (s: Station, label = s.latin) => {
    const i = stations.indexOf(s);
    const replacement = teachingForStation(explanations, s.id);
    const extra = stationExplanations(explanations, s.id).filter(e => e !== replacement);
    const isProper = s.kind === 'proper' || s.kind === 'switch';
    const state =
      activeIdx < 0 ? '' : i < activeIdx ? ' past' : i === activeIdx ? ' active' : ' future';
    const navigation = replacement
      ? <LiturgicalExplanationControl key={s.id} explanation={replacement} variant="strip" className={`mstation seg-${s.line} conditional omitted`} onReadAnchor={readAnchor} />
      : (
        <button
          type="button"
          key={s.id} disabled={omitted.has(s.id)}
          className={`mstation seg-${s.line}${isProper ? ' proper' : ''}${s.kind === 'conditional' ? ' conditional' : ''}${state}`}
          onClick={() => onStation(s)}
          onMouseEnter={(e) => showStation(s, e.currentTarget)}
          onFocus={(e) => showStation(s, e.currentTarget)}
          onBlur={() => setFlyout(null)}
          aria-label={`${label} — ${s.english}`}
          aria-current={i === activeIdx ? 'step' : undefined}
          data-mass-current={i === activeIdx ? '' : undefined}
        >
          <span className="mdot" />
          <span className="mlabel">{label}</span>
        </button>
      );
    if (!extra.length) return navigation;
    return <div key={s.id} className="liturgical-strip-pair">
      {navigation}
      {extra.map(e => <LiturgicalExplanationControl key={e.topic + e.anchor} explanation={e} variant="strip" className="liturgical-strip-context" />)}
    </div>;
  };

  const recordMassExploration = () => { lastMassExploration.current = Date.now(); };
  return (
    <nav ref={stripRef} className="mapstrip mass-accordion" aria-label="The Mass, one line — you are here" onMouseLeave={() => setFlyout(null)}>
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
            const isCurrent = group.stations.some(s => s.id === currentMassStation?.id);
            const isExpanded = expandedMassGroup === group.id;
            const activeLabel = isCurrent ? currentMassStation?.latin : undefined;
            return <div key={group.id} className={`mass-route-group seg-${group.line}`}>
              {group.id === 'canon' ? renderMassStation(group.stations[0], group.label) : <>
                <button
                  type="button"
                  className={`mstation mass-group-signpost seg-${group.line}${isCurrent ? ' mass-group-current' : ''}${isCurrent && !isExpanded ? ' active' : ''}`}
                  data-mass-signpost={group.id}
                  data-mass-current={isCurrent && !isExpanded ? '' : undefined}
                  aria-current={isCurrent && !isExpanded ? 'step' : undefined}
                  aria-expanded={isExpanded}
                  aria-label={activeLabel ? `${group.label} — current stop: ${activeLabel}` : group.label}
                  onClick={() => {
                    pendingMassGroup.current = group.id;
                    setExpandedMassGroup(open => toggleMassMapGroup(open, group.id));
                    setFlyout(null);
                  }}
                >
                  <span className="mdot" />
                  <span className="mlabel">{group.label} <span aria-hidden="true">{isExpanded ? '▾' : '▸'}</span></span>
                  {activeLabel && !isExpanded && activeLabel !== group.label && <span className="mass-current-station">{activeLabel}</span>}
                </button>
                {isExpanded && group.stations.map(s => renderMassStation(s))}
              </>}
            </div>;
          })}
          {contextExplanations.map(e => <LiturgicalExplanationControl key={e.topic} explanation={e} variant="strip" className="liturgical-strip-context" />)}
        </div>
      </div>
      {view !== 'map' && <button type="button" className="mass-full-map" onClick={onOpenMap}>Full map</button>}
      {flyout && <MapFlyout {...flyout} />}
    </nav>
  );
}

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

import { gloriaOmit, credoOmit, massSpecialsContextFromDay } from '../core/liturgy/massSpecials.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MASS_ORDO,
  stripStations,
  stationAnchorFor,
  type Station,
} from '../core/model/massOrdo.ts';
import { readerAnchorsForDay, massTextsBySection } from '../core/data/liturgicalDay.ts';
import { STATION_INFO } from '../core/model/stationLore.ts';
import { stationIncipits, type Incipit } from '../core/data/stationIncipits.ts';
import { buildHour } from '../core/office/engine.ts';
import { officePartsOf } from './OfficeHourMap.tsx';
import type { CorpusDb } from '../core/data/corpusDb.ts';
import type { DayInfo } from '../core/data/types.ts';
import type { Season } from '../core/calendar/computus.ts';
import MapFlyout, { type FlyoutData } from './MapFlyout.tsx';

interface Props {
  db: CorpusDb | null;
  day: DayInfo | null;
  view: string;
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

export default function MapStrip({ db, day, view, activeStation, officeHour, onOpenMap, onStation, bibleBook, onBibleRef, activeOfficePart, onOfficePart }: Props) {
  const [space, setSpace] = useState(0);
  const [choose, setChoose] = useState(false);
  const [chapterBook, setChapterBook] = useState<string | null>(null);
  const picker = useRef<HTMLDialogElement>(null);
  const [flyout, setFlyout] = useState<FlyoutData | null>(null);

  const office = view === 'office';
  /** Scripture view (decision 23): the strip IS the canonical books across,
   *  each opening its chapters — the Books→Chapters projection of the map.
   *  The chapters band must escape the strip's overflow clip, so open state
   *  carries the strip's viewport rect (fixed pinning, MapFlyout-style). */
  const scripture = view === 'bible';
  const [openBook, setOpenBook] = useState<{ key: string; left: number; top: number; width: number } | null>(null);
  const stripRef = useRef<HTMLElement>(null);
  const books = useMemo(() => (db && scripture ? db.getBooks() : []), [db, scripture]);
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
  const omitted = useMemo(() => {
    const rules = day && massSpecialsContextFromDay(day);
    return new Set([rules && gloriaOmit(rules) ? 'gloria' : '', rules && credoOmit(rules) ? 'credo' : '']);
  }, [day]);
  const stations = useMemo(
    () =>
      office || scripture
        ? []
        : stripStations(season).filter((s) => omitted.has(s.id) || stationAnchorFor(s, anchors, textOf) !== null),
    [office, scripture, season, anchors, textOf, omitted],
  );

  const incipits = useMemo(
    () => (db && day ? stationIncipits(db, day) : new Map<string, Incipit>()),
    [db, day],
  );
  useEffect(() => {
    setFlyout(null);
    setOpenBook(null);
    setChoose(false);
    setChapterBook(null);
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
  const parts = useMemo(() => {
    if (!office || !db || !day) return [];
    try { return officePartsOf(buildHour(db, day, officeHour)); }
    catch { return []; }
  }, [office, db, day, officeHour]);
  const route = scripture ? books.map(b => ({ id: b.key, label: b.title, segment: b.testament === 'NT' ? 'faithful' : 'catechumens', proper: false }))
    : office ? parts.map(p => ({ id: p.anchor, label: p.label, segment: 'office', proper: true }))
    : stations.map(s => ({ id: s.id, label: s.latin, segment: s.line, proper: s.kind === 'proper' || s.kind === 'switch' }));
  const index = scripture ? Math.max(0, books.findIndex(b => b.key === bibleBook))
    : office ? Math.max(0, parts.findIndex(p => p.anchor === activeOfficePart)) : activeIdx;
  // Use the measured area after the rail. The entire line stays stationary.
  if (choose || !route.length || space < route.length * 60 + 32) {
    const label = scripture ? 'Scripture' : office ? 'Office' : 'Holy Mass';
    const adjacent = (direction: number) => {
      let i = index + direction;
      while (route[i] && omitted.has(route[i].id)) i += direction;
      return i;
    };
    const jump = (i: number) => {
      const stop = route[i];
      if (!stop || omitted.has(stop.id)) return;
      setChoose(false);
      if (scripture) onBibleRef?.(stop.id + '/1');
      else if (office) onOfficePart?.(stop.id);
      else onStation(stations[i]);
    };
    const arrow = (direction: number) => {
      const i = adjacent(direction);
      return <button type="button" className="route-step" disabled={!route[i]} onClick={() => jump(i)}
        aria-label={direction < 0 ? 'Previous station' : 'Next station'} title={route[i]?.label}>{direction < 0 ? '‹' : '›'}</button>;
    };
    const book = books.find(b => b.key === chapterBook);
    return <nav ref={stripRef} className="mapstrip compact" aria-label={label + ' subway map'}>
      {arrow(-1)}
      <button type="button" className="route-overview" aria-label={label + ' · ' + (route[index]?.label ?? label)}
        onClick={() => {
          if (!office && !scripture && view !== 'map') onOpenMap();
          else { setChapterBook(null); setChoose(true); }
        }}>
        <span className="route-track" aria-hidden="true">{route.map((r,i) =>
          <span key={r.id} className={['mstation', 'seg-' + r.segment, r.proper ? 'proper' : '', i === index ? 'active' : '', omitted.has(r.id) ? 'omitted' : ''].join(' ')}>
            <span className="mdot" />
          </span>)}</span>
        <span className="route-current" aria-current="step"><small>{label}</small>{route[index]?.label ?? day?.weekKey}</span>
      </button>
      {arrow(1)}
      {choose && <dialog className="route-picker" ref={picker} aria-label={label} onClose={() => setChoose(false)}>
        <div><strong>{book?.title ?? label}</strong><button type="button" onClick={() => setChoose(false)}>Close</button></div>
        {book ? <><button type="button" onClick={() => setChapterBook(null)}>All books</button>
          {Array.from({ length: book.chapters }, (_, i) => <button type="button" key={i} onClick={() => {
            onBibleRef?.(book.key + '/' + (i+1)); setChoose(false);
          }}>{i+1}</button>)}</> : route.map((r,i) => <button type="button" key={r.id}
            className="route-option" disabled={omitted.has(r.id)} aria-current={i===index ? 'step' : undefined}
            onClick={() => scripture ? setChapterBook(r.id) : jump(i)}>{r.label}</button>)}
      </dialog>}
    </nav>;
  }

  // ── Scripture: the canonical books across; the chapter menu opens ON the
  // stop itself on mouseover (operator directive 2026-08-16 — no native
  // selects, no separate click-then-menu dance; click still toggles for
  // touch). The band pins fixed under the strip — the strip's own
  // overflow-y: hidden would otherwise clip it out of existence. ──
  if (scripture && onBibleRef) {
    const openMeta = books.find((b) => b.key === openBook?.key) ?? null;
    const pinChapters = (key: string) => {
      const r = stripRef.current?.getBoundingClientRect();
      if (r) setOpenBook({ key, left: r.left, top: r.bottom, width: r.width });
    };
    return (
      <nav ref={stripRef} className="mapstrip scripture" aria-label="The canonical books" onMouseLeave={() => { setFlyout(null); setOpenBook(null); }}>
        {books.map((b) => (
          <button
            key={b.key}
            className={`mstation book${b.key === openBook?.key ? ' open' : ''}${b.key === bibleBook ? ' active' : ''}${b.testament === 'NT' ? ' seg-faithful' : ''}`}
            onClick={() => (openBook?.key === b.key ? setOpenBook(null) : pinChapters(b.key))}
            onMouseEnter={() => pinChapters(b.key)}
            onFocus={() => pinChapters(b.key)}
            aria-expanded={openBook?.key === b.key}
            title={`${b.title} — ${b.chapters} capitula`}
          >
            <span className="mdot" />
            <span className="mlabel">{b.key}</span>
          </button>
        ))}
        {openMeta && openBook && (
          <div
            className="book-chapters"
            role="menu"
            aria-label={`${openMeta.title} — chapters`}
            style={{ left: openBook.left, top: openBook.top, width: openBook.width }}
            onMouseLeave={() => setOpenBook(null)}
          >
            <button
              role="menuitem"
              onClick={() => {
                setOpenBook(null);
                onBibleRef(openMeta.key);
              }}
            >
              〈{openMeta.title}〉
            </button>
            {Array.from({ length: openMeta.chapters }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                role="menuitem"
                onClick={() => {
                  setOpenBook(null);
                  onBibleRef(`${openMeta.key}/${n}`);
                }}
              >
                {n}
              </button>
            ))}
          </div>
        )}
        {flyout && <MapFlyout {...flyout} />}
      </nav>
    );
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

  return (
    <nav ref={stripRef} className="mapstrip" aria-label="The Mass, one line — you are here" onMouseLeave={() => setFlyout(null)}>
      {stations.map((s, i) => {
        const isProper = s.kind === 'proper' || s.kind === 'switch';
        const state =
          activeIdx < 0 ? '' : i < activeIdx ? ' past' : i === activeIdx ? ' active' : ' future';
        return (
          <button
            key={s.id} disabled={omitted.has(s.id)}
            className={`mstation seg-${s.line}${isProper ? ' proper' : ''}${s.kind === 'conditional' ? ' conditional' : ''}${state}`}
            onClick={() => onStation(s)}
            onMouseEnter={(e) => showStation(s, e.currentTarget)}
            onFocus={(e) => showStation(s, e.currentTarget)}
            onBlur={() => setFlyout(null)}
            aria-label={`${s.latin} — ${s.english}`}
            aria-current={i === activeIdx ? 'step' : undefined}
          >
            <span className="mdot" />
            <span className="mlabel">{s.latin}</span>
          </button>
        );
      })}
      {flyout && <MapFlyout {...flyout} />}
    </nav>
  );
}

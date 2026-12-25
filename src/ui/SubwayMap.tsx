/**
 * The whole Mass as a vertical metro line (Montreal-style single-column
 * representation — nothing is ever cut off; the page scrolls, the line
 * doesn't snake). Two trunk segments — ① Catechumens (gold) and
 * ② Faithful (deep red) — one below the other; the Ember-Day lessons, the
 * seasonal chant alternatives and the Lenten Super populum are indented
 * fold-out branches, and detail stations (Asperges, Orate fratres, Pater
 * noster…) fold away behind the skeleton/full toggle so the simple spine
 * of the Mass always stays legible. Proper stations render as interchange
 * rings in the day's liturgical color; clicking any station opens the
 * reader at that section.
 */

import { useCallback, useMemo, useState } from 'react';
import { resolveLiturgicalExplanations, stationExplanations, teachingForStation, type LiturgicalExplanation } from '../core/liturgy/reEdification.ts';
import { MASS_ORDO, trunkOf, branchOf, stationActive, stationAnchorFor, type Station } from '../core/model/massOrdo.ts';
import { readerAnchorsForDay, massTextsBySection, massExplanationEvidence } from '../core/data/liturgicalDay.ts';
import { selectedStationPropers, stationProperCards, type StationProper } from '../core/data/stationPropers.ts';
import { articleForStation } from '../core/reference/massReference.ts';
import { stationIncipits, type Incipit } from '../core/data/stationIncipits.ts';
import type { CorpusDb } from '../core/data/corpusDb.ts';
import type { DayInfo } from '../core/data/types.ts';
import MapStationButton from './MapStationButton.tsx';
import LiturgicalExplanationControl from './LiturgicalExplanation.tsx';

interface Props {
  db: CorpusDb | null;
  day: DayInfo | null;
  onStation: (station: Station) => void;
  onReference: (id: string) => void; onCompare: (articleId: string) => void;
  solemn?: boolean;

}

const ACCENTS: Record<string, string> = {
  purple: '#5d3a80', red: '#9c2733', green: '#3f7a52',
  white: '#c9a227', black: '#2c2925', rose: '#d193a3',
};

function Dot({ s, accent }: { s: Station; accent: string }) {
  const isProper = s.kind === 'proper' || s.kind === 'switch';
  return (
    <svg className="vdot" viewBox="0 0 34 34" aria-hidden="true">
      {s.kind === 'conditional' && (
        <circle cx={17} cy={17} r={14.5} fill="none" stroke="var(--ink-soft)" strokeWidth={1.2} strokeDasharray="3 3" />
      )}
      {isProper ? (
        <>
          {/* Y.1 — the day's stations breathe: layered low-opacity halo + */}
          {/* expanding ring behind the dot (subtle is the contract). */}
          <circle className="vdot-pulse-halo" cx={17} cy={17} r={13} fill={accent} />
          <circle className="vdot-pulse-ring" cx={17} cy={17} r={12} fill="none" stroke={accent} strokeWidth={2} />
          <circle cx={17} cy={17} r={10.5} fill="var(--card)" stroke={accent} strokeWidth={4} />
          <circle cx={17} cy={17} r={4.5} fill={accent} />
        </>
      ) : (
        <circle cx={17} cy={17} r={8.5} fill="var(--card)" stroke="var(--ink-soft)" strokeWidth={3} />
      )}
    </svg>
  );
}

function StationRow({
  s, accent, active, onStation, onReference, onCompare, incipits, propersFor, small,
}: {
  s: Station; accent: string; active: boolean; onStation: (s: Station) => void; onReference: (id: string) => void; onCompare: (articleId: string) => void; incipits: Map<string, Incipit>; propersFor: (s: Station) => StationProper[]; small?: boolean;
}) {
  return (
    <MapStationButton station={s} active={active} incipit={incipits.get(s.id) ?? null} propers={active ? propersFor(s) : undefined} onStation={onStation} onReference={onReference} onCompare={onCompare}
      className={`vstation${active ? '' : ' inactive'}${small ? ' small' : ''}`}
      data-sid={s.id}
    >
      <Dot s={s} accent={accent} />
      <span className="vlabels">
        <span className="vlatin">{s.latin}</span>
        <span className="veng">{s.english}</span>
      </span>
      {s.note && <span className="vnote">{s.note}</span>}
    </MapStationButton>
  );
}

function TeachingStationRow({ s, accent, active, onStation, onReference, onCompare, incipits, propersFor, tappable, explanations, small }: {
  s: Station; accent: string; active: boolean; onStation: (s: Station) => void; onReference: (id: string) => void; onCompare: (articleId: string) => void; incipits: Map<string, Incipit>; propersFor: (s: Station) => StationProper[]; tappable: (s: Station) => boolean; explanations: readonly LiturgicalExplanation[]; small?: boolean;
}) {
  const replacement = teachingForStation(explanations, s.id);
  const extra = stationExplanations(explanations, s.id).filter(e => e !== replacement);
  const article = articleForStation(s.id);
  const reference = article ? () => onReference(article.id) : undefined;
  const compare = article ? () => onCompare(article.id) : undefined;
  const readFor = (e: LiturgicalExplanation) => {
    const destination = MASS_ORDO.find(st => st.sectionKey === e.anchor && tappable(st));
    return destination ? () => onStation(destination) : undefined;
  };
  return <>
    {replacement ? (
      <LiturgicalExplanationControl explanation={replacement} variant="map" className="vstation"
        onReadAnchor={readFor(replacement)} onReference={reference} onCompare={compare} />
    ) : <StationRow s={s} accent={accent} active={active} onStation={onStation} onReference={onReference} onCompare={onCompare} incipits={incipits} propersFor={propersFor} small={small} />}
    {extra.length > 0 && <div className="liturgical-explanation-list liturgical-explanation-adjacent">
      {extra.map(e => <LiturgicalExplanationControl key={e.topic + e.anchor} explanation={e} variant="map" onReadAnchor={readFor(e)} onReference={reference} onCompare={compare} />)}
    </div>}
  </>;
}

/** Indented fold-out branch (Ember insert, chant alternatives, spur). */
function Branch({
  title, color, stations, accent, season, tappable, onStation, onReference, onCompare, incipits, propersFor, defaultOpen, explanations,
}: {
  title: string; color: string; stations: Station[]; accent: string;
  season: string; tappable: (s: Station) => boolean; onStation: (s: Station) => void; onReference: (id: string) => void; onCompare: (articleId: string) => void; incipits: Map<string, Incipit>; propersFor: (s: Station) => StationProper[]; defaultOpen: boolean; explanations: readonly LiturgicalExplanation[];
}) {
  const [open, setOpen] = useState(defaultOpen);
  const anyActive = stations.some((s) => tappable(s));
  return (
    <div className={`vbranch${anyActive ? '' : ' inactive'}`} style={{ ['--branch-color' as never]: color }}>
      <button className="vbranch-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="chev">{open ? '▾' : '▸'}</span> {title}
        {!anyActive && <span className="vnote">not travelled in {season}</span>}
      </button>
      {open && (
        <div className="vbranch-body">
          {stations.map((s) => (
            <TeachingStationRow key={s.id} s={s} accent={accent} active={tappable(s)} onStation={onStation} onReference={onReference} onCompare={onCompare} incipits={incipits} propersFor={propersFor} tappable={tappable} explanations={explanations} small />
          ))}
          <div className="vreturn">└─ return</div>
        </div>
      )}
    </div>
  );
}

export default function SubwayMap({ db, day, onStation, onReference, onCompare, solemn = false }: Props) {
  const accent = ACCENTS[String(day?.color ?? 'green')] ?? '#3f7a52';
  const season = day?.season ?? 'Time after Pentecost';
  const [full, setFull] = useState(false);
  const explanations = useMemo(() => db && day ? resolveLiturgicalExplanations(day, massExplanationEvidence(db, day, solemn)) : [], [db, day, solemn]);

  // A stop is tappable exactly when the reader will render its anchor that
  // day (D14: no dead clicks) — same set the reader builds its entries by.
  const anchors = useMemo(
    () => (db && day ? readerAnchorsForDay(db, day) : new Set<string>()),
    [db, day],
  );
  const textOf = useMemo(
    () => (db && day ? massTextsBySection(db, day) : () => null),
    [db, day],
  );
  const tappable = useCallback(
    (s: Station) => {
      if (!day || !stationActive(s, season as never)) return false;
      if (teachingForStation(explanations, s.id)) return false;
      return stationAnchorFor(s, anchors, textOf) !== null;
    },
    [day, season, anchors, textOf, explanations],
  );

  const incipits = useMemo(
    () => (db && day ? stationIncipits(db, day) : new Map<string, Incipit>()),
    [db, day],
  );

  const dayPropers = useMemo(() => db && day ? selectedStationPropers(db, day, solemn, anchors) : new Map<string, StationProper>(), [db, day, solemn, anchors]);
  const propersFor = useCallback((s: Station) => stationProperCards(s, dayPropers, anchors, textOf), [dayPropers, anchors, textOf]);

  const filterDetail = (s: Station) => full || !s.detail || stationExplanations(explanations, s.id).length > 0;
  const cat = trunkOf('catechumens').filter(filterDetail);
  const asperges = branchOf('spur').find((s) => s.id === 'asperges');
  const fai = trunkOf('faithful').filter(filterDetail);
  const ember = branchOf('ember');
  const chants = branchOf('chant');
  const superPopulum = branchOf('spur').find((s) => s.id === 'super-populum');

  const emberActive = ['Advent', 'Lent', 'Time after Pentecost'].includes(season);

  const renderTrunk = (stations: Station[], lineColor: string, injectAfter: Record<string, React.ReactNode>) => (
    <div className="vtrunk" style={{ ['--line-color' as never]: lineColor }}>
      {stations.map((s) => (
        <div key={s.id}>
          <TeachingStationRow s={s} accent={accent} active={tappable(s)} onStation={onStation} onReference={onReference} onCompare={onCompare} incipits={incipits} propersFor={propersFor} tappable={tappable} explanations={explanations} />
          {injectAfter[s.id]}
        </div>
      ))}
    </div>
  );

  const toolbar = (
    <div className="vmap-toolbar">
      <span className="vmap-hint">the whole Mass, one line, top to bottom</span>
      <button className="vmap-toggle" onClick={() => setFull(!full)}>
        {full ? '⊖ fold to skeleton' : '⊕ unfold full detail'}
      </button>
    </div>
  );

  return (
    <div className="vmap">
      {toolbar}
      <div className="liturgical-explanation-list">
        {explanations.filter(e => e.topic === 'color' || e.topic === 'commemorations').map(e =>
          <LiturgicalExplanationControl key={e.topic} explanation={e}
            onReadAnchor={MASS_ORDO.some(st => st.sectionKey === e.anchor && tappable(st)) ? () => { const st = MASS_ORDO.find(st => st.sectionKey === e.anchor && tappable(st)); if (st) onStation(st); } : undefined} />
        )}
      </div>

      <div className="vline-header" style={{ color: 'var(--line-catechumens)' }}>
        ① Missa Catechumenorum <span>Mass of the Catechumens</span>
      </div>

      {full && asperges && (
        <div className="vtrunk" style={{ ['--line-color' as never]: 'var(--line-catechumens)' }}>
          <StationRow s={asperges} accent={accent} active={tappable(asperges)} onStation={onStation} onReference={onReference} onCompare={onCompare} incipits={incipits} propersFor={propersFor} />
        </div>
      )}

      {renderTrunk(cat, 'var(--line-catechumens)', {
        oratio: (
          <Branch
            key={`ember-${season}-${full}`}
            title="Quatuor Tempora — the Ember-Day lessons"
            color="var(--line-catechumens)"
            stations={ember}
            accent={accent}
            season={season}
            tappable={tappable}
            onStation={onStation}
            onReference={onReference}
            onCompare={onCompare}
            incipits={incipits} propersFor={propersFor}
            explanations={explanations}
            defaultOpen={emberActive && full}
          />
        ),
        lectio: (
          <Branch
            key={`chant-${season}`}
            title="Seasonal chant — Gradual · Alleluia · Tract · Paschal Alleluia"
            color="var(--line-catechumens)"
            stations={chants}
            accent={accent}
            season={season}
            tappable={tappable}
            onStation={onStation}
            onReference={onReference}
            onCompare={onCompare}
            incipits={incipits} propersFor={propersFor}
            explanations={explanations}
            defaultOpen
          />
        ),
      })}

      <div className="vline-header" style={{ color: 'var(--line-faithful)' }}>
        ② Missa Fidelium <span>Mass of the Faithful</span>
      </div>

      {renderTrunk(fai, 'var(--line-faithful)', {
        postcommunio: superPopulum ? (
          <Branch
            key={`sp-${season}`}
            title="Oratio super populum — Lenten ferias"
            color="var(--line-faithful)"
            stations={[superPopulum]}
            accent={accent}
            season={season}
            tappable={tappable}
            onStation={onStation}
            onReference={onReference}
            onCompare={onCompare}
            incipits={incipits} propersFor={propersFor}
            explanations={explanations}
            defaultOpen={season === 'Lent'}
          />
        ) : null,
      })}

      <div className="vlegend">
        <span><svg viewBox="0 0 34 34" className="vdot"><circle cx={17} cy={17} r={10.5} fill="var(--card)" stroke={accent} strokeWidth={4} /><circle cx={17} cy={17} r={4.5} fill={accent} /></svg> Proper of the day — in the day's color ({String(day?.color ?? '')})</span>
        <span><svg viewBox="0 0 34 34" className="vdot"><circle cx={17} cy={17} r={8.5} fill="var(--card)" stroke="var(--ink-soft)" strokeWidth={3} /></svg> Ordinary (invariable)</span>
        <span><svg viewBox="0 0 34 34" className="vdot"><circle cx={17} cy={17} r={14.5} fill="none" stroke="var(--ink-soft)" strokeWidth={1.2} strokeDasharray="3 3" /><circle cx={17} cy={17} r={8.5} fill="var(--card)" stroke="var(--ink-soft)" strokeWidth={3} /></svg> Conditional by rubric</span>
        <span className="faded">Faded = not travelled in {season}</span>
      </div>
    </div>
  );
}


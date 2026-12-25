import type { Season } from '../calendar/computus.ts';
import { MASS_ORDO, stationActive, stationAnchorFor, type LineId, type Station } from './massOrdo.ts';

interface MassMapGroupDefinition {
  id: string;
  label: string;
  line: LineId;
  stationIds: readonly string[];
}

/** Ordered signposts for the folded Mass strip; not another eligibility rule. */
export const MASS_MAP_GROUPS = [
  { id: 'incipit', label: 'Incipit', line: 'catechumens', stationIds: ['asperges', 'iudica', 'confiteor'] },
  { id: 'introitus', label: 'Introitus', line: 'catechumens', stationIds: ['introitus', 'kyrie', 'gloria', 'oratio'] },
  { id: 'lectio', label: 'Lectio', line: 'catechumens', stationIds: ['lectio-l1', 'graduale-l1', 'oratio-l1', 'lectio', 'graduale', 'alleluia', 'tractus', 'graduale-p', 'evangelium', 'credo'] },
  { id: 'offertorium', label: 'Offertorium', line: 'faithful', stationIds: ['offertorium', 'lavabo', 'orate-fratres', 'secreta'] },
  { id: 'praefatio', label: 'Præfatio', line: 'faithful', stationIds: ['praefatio', 'sanctus'] },
  { id: 'canon', label: 'Canon Missæ', line: 'faithful', stationIds: ['canon'] },
  { id: 'communio', label: 'Communio', line: 'faithful', stationIds: ['pater-noster', 'agnus-dei', 'communio', 'postcommunio', 'super-populum'] },
  { id: 'conclusio', label: 'Conclusio', line: 'faithful', stationIds: ['ite', 'ultimum-evangelium'] },
] as const satisfies readonly MassMapGroupDefinition[];

export type MassMapGroupId = (typeof MASS_MAP_GROUPS)[number]['id'];
export interface MassMapGroup {
  id: MassMapGroupId;
  label: string;
  line: LineId;
  stations: Station[];
}

/**
 * Re-open existing folded detail and Ember/spur stations when their day has
 * a real anchor. The skeleton/teaching route remains the authoritative
 * source for switches and teaching-only omissions. All navigation is gated
 * by the same stationAnchorFor predicate used by the reader.
 */
export function massAccordionStations(
  teachingRoute: readonly Station[],
  season: Season,
  omitted: ReadonlySet<string>,
  anchors: Set<string>,
  textOf?: (section: string) => string | null | undefined,
): Station[] {
  const taught = new Set(teachingRoute.map(s => s.id));
  return MASS_ORDO.filter(s =>
    (taught.has(s.id) || ((s.detail || s.branch === 'ember' || s.branch === 'spur') && stationActive(s, season)))
    && (omitted.has(s.id) || stationAnchorFor(s, anchors, textOf) !== null),
  );
}

/** Project only provided stations, preserving their order and identities. */
export function groupMassMapStations(stations: readonly Station[]): MassMapGroup[] {
  return MASS_MAP_GROUPS.flatMap(g => {
    const ids: readonly string[] = g.stationIds;
    const members = stations.filter(s => ids.includes(s.id));
    return members.length ? [{ id: g.id, label: g.label, line: g.line, stations: members }] : [];
  });
}

/** Only an explicit interaction changes the single expanded group. */
export function toggleMassMapGroup(open: MassMapGroupId | null, selected: MassMapGroupId): MassMapGroupId | null {
  if (selected === 'canon') return open;
  return open === selected ? null : selected;
}

/** Compute only the horizontal route scroll delta (no page scroll). */
export function massMapScrollDelta(viewLeft: number, viewRight: number, stopLeft: number, stopRight: number): number {
  if (stopRight > viewRight) return stopRight - viewRight;
  if (stopLeft < viewLeft) return stopLeft - viewLeft;
  return 0;
}

/** §L.29.1 — principal stops never disappear inside an accordion group. */
export const MASS_PRINCIPAL_IDS = [
  'iudica', 'introitus', 'kyrie', 'gloria', 'oratio', 'lectio',
  'evangelium', 'credo', 'offertorium', 'secreta', 'praefatio', 'sanctus',
  'canon', 'pater-noster', 'agnus-dei', 'communio', 'postcommunio',
  'ite', 'ultimum-evangelium',
] as const;
export type MassPrincipalId = typeof MASS_PRINCIPAL_IDS[number];

const SUBORDINATES: Partial<Record<MassPrincipalId, readonly string[]>> = {
  iudica: ['asperges', 'confiteor'],
  oratio: ['lectio-l1', 'graduale-l1', 'oratio-l1'],
  lectio: ['graduale', 'alleluia', 'tractus', 'graduale-p'],
  offertorium: ['lavabo', 'orate-fratres'],
  postcommunio: ['super-populum'],
};

export interface MassPrincipalStop {
  id: MassPrincipalId;
  label: string;
  station: Station;
  children: Station[];
}

export function principalMassStops(stations: readonly Station[]): MassPrincipalStop[] {
  return MASS_PRINCIPAL_IDS.flatMap(id => {
    const station = stations.find(s => s.id === id);
    if (!station) return [];
    const childIds = SUBORDINATES[id] ?? [];
    return [{ id, label: id === 'iudica' ? 'Incipit' : station.latin,
      station, children: stations.filter(s => childIds.includes(s.id)) }];
  });
}

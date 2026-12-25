import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MASS_ORDO, stationAnchorFor, stripStations, type Station } from '../src/core/model/massOrdo.ts';
import { MASS_MAP_GROUPS, MASS_PRINCIPAL_IDS, principalMassStops, groupMassMapStations, massAccordionStations, massMapScrollDelta, toggleMassMapGroup } from '../src/core/model/massMapGroups.ts';
import { resolveLiturgicalExplanations, teachingForStation, teachingStripStations } from '../src/core/liturgy/reEdification.ts';
import type { DayInfo } from '../src/core/data/types.ts';

const ids = (stations: readonly Station[]) => stations.map(s => s.id);
const ordinaryAnchors = [
  'ordo:Incipit', 'Introitus', 'ordo:Kyrie', 'Oratio', 'Lectio', 'Graduale', 'Alleluia',
  'Evangelium', 'ordo:Credo', 'Offertorium', 'ordo:Offertorium', 'ordo:Incensatio 2', 'Secreta',
  'ordo:Præfatio', 'ordo:Canon', 'ordo:Preparatio Communionis', 'Communio',
  'Postcommunio', 'ordo:Conclusio',
];

describe('Mass route accordion', () => {
  it('has the eight exact Latin signposts; every MASS_ORDO station belongs exactly once', () => {
    assert.deepEqual(MASS_MAP_GROUPS.map(g => g.label),
      ['Incipit', 'Introitus', 'Lectio', 'Offertorium', 'Præfatio', 'Canon Missæ', 'Communio', 'Conclusio']);
    const grouped = MASS_MAP_GROUPS.flatMap(g => [...g.stationIds]);
    assert.deepEqual(grouped, ids(MASS_ORDO));
    assert.equal(new Set(grouped).size, MASS_ORDO.length);
    assert.deepEqual(MASS_MAP_GROUPS.map(g => g.line),
      ['catechumens', 'catechumens', 'catechumens', 'faithful', 'faithful', 'faithful', 'faithful', 'faithful']);
  });

  it('only groups supplied station objects in order; empty groups do not manufacture stops', () => {
    const subset = MASS_ORDO.filter(s => ['iudica', 'confiteor', 'evangelium', 'canon'].includes(s.id));
    const groups = groupMassMapStations(subset);
    assert.deepEqual(groups.map(g => g.id), ['incipit', 'lectio', 'canon']);
    assert.deepEqual(groups.flatMap(g => g.stations), subset);
    assert.strictEqual(groups[0].stations[0], subset[0]);
    assert.deepEqual(groupMassMapStations([]), []);
  });

  it('opens real detail stations for the ordinary weekday but not unanchored branches', () => {
    const anchors = new Set(ordinaryAnchors);
    const stations = massAccordionStations(stripStations('Time after Pentecost'), 'Time after Pentecost', new Set(), anchors);
    for (const id of ['orate-fratres', 'pater-noster', 'agnus-dei', 'ite', 'canon']) assert.ok(ids(stations).includes(id), id);
    for (const id of ['asperges', 'lectio-l1', 'graduale-l1', 'oratio-l1', 'super-populum', 'tractus', 'graduale-p']) assert.ok(!ids(stations).includes(id), id);
    assert.ok(stations.every(s => !!stationAnchorFor(s, anchors)));
    assert.equal(new Set(ids(stations)).size, stations.length);
    assert.equal(groupMassMapStations(stations).length, 8);
  });

  it('honors actual Sunday, Ember and seasonal anchors without duplicating switches', () => {
    const emberAnchors = new Set([...ordinaryAnchors, 'prayers:Asperges me', 'LectioL1', 'GradualeL1', 'OratioL1']);
    const ember = massAccordionStations(stripStations('Advent'), 'Advent', new Set(), emberAnchors);
    assert.deepEqual(ids(ember).filter(x => ['lectio-l1', 'graduale-l1', 'oratio-l1'].includes(x)), ['lectio-l1', 'graduale-l1', 'oratio-l1']);
    assert.ok(ids(ember).includes('asperges'));
    const paschal = massAccordionStations(stripStations('Paschaltide'), 'Paschaltide', new Set(),
      new Set([...ordinaryAnchors, 'GradualeP']));
    assert.ok(ids(paschal).includes('graduale-p'));
    assert.ok(!ids(paschal).includes('graduale'));
    const lent = massAccordionStations(stripStations('Lent'), 'Lent', new Set(),
      new Set([...ordinaryAnchors, 'Tractus', 'Super populum']));
    assert.ok(ids(lent).includes('tractus'));
    assert.ok(ids(lent).includes('super-populum'));
    assert.ok(!ids(lent).includes('alleluia'));
    assert.ok(!ids(ember).includes('super-populum'));
  });

  it('keeps Advent Gloria and Credo teaching even when those navigation anchors are not available', () => {
    const temporal = { key: 'Tempora/Adv3-1', title: 'Feria', rankNum: 1, rankClass: 'Feria', color: 'violet' };
    const day: DayInfo = {
      date: '2026-12-14', weekday: 'Monday', weekKey: 'Adv3-1', season: 'Advent',
      color: 'violet', temporaPath: temporal.key, winner: temporal, feastName: temporal.title, rank: 1, commemorations: [],
    };
    const evidenceAnchors = new Set(ordinaryAnchors);
    const explanations = resolveLiturgicalExplanations(day, { anchors: evidenceAnchors, textOf: () => undefined, rule: 'no Gloria; no Credo' });
    const omitted = new Set(MASS_ORDO.filter(s => teachingForStation(explanations, s.id)).map(s => s.id));
    assert.ok(omitted.has('gloria'));
    assert.ok(omitted.has('credo'));
    const navAnchors = new Set(ordinaryAnchors.filter(a => a !== 'ordo:Kyrie' && a !== 'ordo:Credo'));
    const stations = massAccordionStations(teachingStripStations(day.season, explanations), day.season, omitted, navAnchors);
    assert.ok(ids(stations).includes('gloria'));
    assert.ok(ids(stations).includes('credo'));
    assert.ok(!ids(stations).includes('kyrie'));
    assert.equal(groupMassMapStations(stations).find(g => g.id === 'introitus')?.stations.find(s => s.id === 'gloria')?.id, 'gloria');
    assert.equal(groupMassMapStations(stations).find(g => g.id === 'lectio')?.stations.find(s => s.id === 'credo')?.id, 'credo');
    assert.ok(stations.every(s => omitted.has(s.id) || stationAnchorFor(s, navAnchors) !== null));
  });

  it('keeps every principal station on the rail, with its own details underneath (L.29.1)', () => {
    const stops = principalMassStops(MASS_ORDO);
    assert.deepEqual(stops.map(s => s.id), [...MASS_PRINCIPAL_IDS]);
    assert.ok(stops.find(s => s.id === 'offertorium')?.children.some(s => s.id === 'orate-fratres'));
    const all = stops.flatMap(s => [s.station.id, ...s.children.map(c => c.id)]);
    assert.equal(new Set(all).size, all.length, 'no station appears twice');
    assert.deepEqual(new Set(all), new Set(ids(MASS_ORDO)));
  });

  it('toggles only the explicitly selected group; Canon is direct and cannot accordion', () => {
    assert.equal(toggleMassMapGroup(null, 'incipit'), 'incipit');
    assert.equal(toggleMassMapGroup('incipit', 'incipit'), null);
    assert.equal(toggleMassMapGroup('incipit', 'lectio'), 'lectio');
    assert.equal(toggleMassMapGroup('lectio', 'canon'), 'lectio');
    assert.equal(toggleMassMapGroup(null, 'canon'), null);
  });

  it('computes bounded horizontal marker-follow deltas, never page movement', () => {
    assert.equal(massMapScrollDelta(10, 310, 55, 155), 0);
    assert.equal(massMapScrollDelta(10, 310, 330, 410), 100);
    assert.equal(massMapScrollDelta(10, 310, -70, 15), -80);
    assert.equal(massMapScrollDelta(10, 310, 285, 345), 35);
  });

  it('wires Mass-only responsive signposts, manual toggle, teaching and actual click paths', () => {
    const ui = readFileSync(new URL('../src/ui/MapStrip.tsx', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    assert.match(ui, /if \(office && \(choose/);
    assert.match(ui, /if \(scripture && db && onBibleRef\) return <ScriptureStrip/);
    assert.match(ui, /useState<MassPrincipalId \| null>\(null\)/);
    assert.match(ui, /setExpandedMassGroup\(null\)/);
    assert.match(ui, /aria-expanded=\{isExpanded\}/);
    assert.match(ui, /principalMassStops\(/);
    // Principal stations stay on the rail; only a stop's own details open, from hover, focus or its chevron.
    assert.match(ui, /className=\"mass-branch-chevron\"/);
    assert.match(ui, /if \(isExpanded && pinned\) closeBranch\(\); else openFrom/);
    assert.equal(ui.match(/setExpandedMassGroup\(/g)?.length, 2, 'no automatic expand on reader scroll');
    assert.match(ui, /data-mass-current=\{!inBranch && isCurrent/);
    assert.match(ui, /replacement\s*\?\s*<LiturgicalExplanationControl/);
    assert.match(ui, /closeBranch\(\); onStation\(destination\)/);
    assert.match(ui, /className="mass-full-map" onClick=\{onOpenMap\}/);
    assert.match(ui, /viewport\.scrollLeft \+= massMapScrollDelta/);
    assert.match(ui, /lastMassExploration\.current < 900/);
    assert.match(css, /\.mass-accordion \.mass-route-viewport \{[^}]*overflow-x: auto/);
    assert.match(css, /\.mass-accordion \.mass-route-group::before \{[^}]*left: 0; right: 0/);
    assert.match(css, /\.main \.mapstrip\.mass-accordion \.mass-route-group button\.mstation \{[^}]*min-height: 48px/);
    assert.match(css, /\.mass-route-group \.mstation \.mlabel \{[^}]*font-size: 12px/);
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectedMassRule } from '../src/core/data/liturgicalDay.ts';
import type { CorpusDb } from '../src/core/data/corpusDb.ts';
import type { DayInfo } from '../src/core/data/types.ts';
import {
  resolveLiturgicalExplanations, teachingForStation, stationExplanations, teachingStripStations,
  type LiturgicalEvidence, type LiturgicalTopic,
} from '../src/core/liturgy/reEdification.ts';
import { credoOmit, gloriaOmit, massSpecialsContextFromDay, introiboOmit, lastGospelOmit, gloriaMarkerLocation } from '../src/core/liturgy/massSpecials.ts';

const temporal = { key: 'Tempora/Pent05-1', title: 'Feria', rankNum: 1, rankClass: 'Feria', color: 'green' };
const day = (overrides: Partial<DayInfo> = {}): DayInfo => ({
  date: '2026-07-06', weekday: 'Monday', weekKey: 'Pent05-1', season: 'Time after Pentecost',
  color: 'green', temporaPath: temporal.key, winner: temporal, feastName: temporal.title, rank: 1, commemorations: [],
  ...overrides,
});
const anchors = ['ordo:Incipit', 'Introitus', 'ordo:Kyrie', 'Oratio', 'ordo:Credo', 'ordo:Offertorium', 'ordo:Conclusio'];
const evidence = (options: Partial<LiturgicalEvidence> = {}): LiturgicalEvidence => ({
  anchors: new Set(anchors), textOf: () => undefined, ...options,
});
const topics = (d: DayInfo, e: LiturgicalEvidence = evidence()) => resolveLiturgicalExplanations(d, e);
const find = (t: LiturgicalTopic, d: DayInfo, e: LiturgicalEvidence = evidence()) => topics(d, e).find(x => x.topic === t);

describe('Mass re-edification, positive evidence and actual rubric', () => {
  it('shares both omission decisions with the Mass specials predicate', () => {
    const sunday = day({ weekday: 'Sunday', rank: 5 });
    const advent = day({ weekday: 'Sunday', weekKey: 'Adv2-0', season: 'Advent' });
    const feast = day({ winner: { ...temporal, key: 'Sancti/12-08', rankNum: 6 }, rank: 6 });
    const requiem = day({ feastName: 'Requiem', winner: { ...temporal, key: 'Commune/C9' } });
    for (const d of [day(), sunday, advent, feast, requiem]) {
      for (const rule of ['', 'no Gloria; no Credo', 'Gloria; Credo', 'no Credo', 'no Gloria', 'Gloria Patri']) {
        const result = topics(d, evidence({ rule }));
        const ctx = massSpecialsContextFromDay(d, { rule });
        assert.equal(!!result.find(x => x.topic === 'gloria'), gloriaOmit(ctx));
        assert.equal(!!result.find(x => x.topic === 'credo'), credoOmit(ctx));
        for (const t of ['gloria', 'credo']) assert.equal(!!teachingForStation(result, t), result.some(x => x.topic === t));
      }
    }
  });
  it('reads the actual selected Rule, not the displaced or delegated Sunday Rule', () => {
    const reads: [string, string][] = [];
    const db = { getSection: (path: string, section: string) => {
      reads.push([path, section]);
      return { latin: 'no Gloria; no Credo', english: 'Gloria' };
    }, hasFile: () => false, includesOf: () => [] } as unknown as CorpusDb;
    const festal = day({ winner: { ...temporal, key: 'Sancti/07-06' } });
    assert.equal(selectedMassRule(db, festal), 'no Gloria; no Credo');
    assert.deepEqual(reads, [['Sancti/07-06', 'Rule']]);
    const delegated = day({ winner: { ...temporal, key: 'Tempora/Pent05-0' } });
    assert.equal(selectedMassRule(db, delegated), '');
    assert.equal(reads.length, 1);
    assert.equal(selectedMassRule(db, day({ weekday: 'Sunday', winner: { ...temporal, key: 'Tempora/Pent05-0' } })), 'no Gloria; no Credo');
    assert.equal(reads.length, 2);
  });
  it('Gloria Patri directives do not determine the Greater Doxology', () => {
    const sunday = day({ weekday: 'Sunday' });
    const lent = day({ weekday: 'Sunday', season: 'Lent', weekKey: 'Quad2-0' });
    assert.equal(find('gloria', sunday, evidence({ rule: 'no Gloria Patri' })), undefined);
    assert.equal(find('gloria', lent, evidence({ rule: 'Gloria Patri' }))?.state, 'omitted');
  });
  it('never treats absent anchors as a known omission', () => {
    const result = topics(day({ feastName: 'Requiem' }), evidence({ anchors: new Set(), rule: 'no Ultima Evangelium' }));
    assert.deepEqual(result.map(x => x.topic), ['color']);
  });
  it('Iudica follows Introibo for temporal Passiontide and Requiem, not a feast', () => {
    const passion = day({ weekKey: 'Quad5-0', season: 'Lent' });
    const feast = day({ ...passion, winner: { ...temporal, key: 'Sancti/03-25' } });
    const dead = day({ feastName: 'Requiem' });
    for (const d of [day(), passion, feast, dead]) {
      assert.equal(!!find('iudica', d), introiboOmit(massSpecialsContextFromDay(d)));
    }
    assert.equal(teachingForStation(topics(passion), 'iudica')?.state, 'omitted');
    assert.equal(teachingForStation(topics(passion), 'confiteor'), undefined);
  });
  it('asserts Alleluia substitution only from real rendered Tract and no selected Alleluia', () => {
    const lent = day({ season: 'Lent', weekKey: 'Quad2-0' });
    const tract = evidence({ anchors: new Set([...anchors, 'Tractus']), textOf: a => a === 'Tractus' ? 'Qui habitat in adiutorio Altissimi' : null });
    const result = topics(lent, tract);
    assert.equal(find('alleluia', lent, tract)?.anchor, 'Tractus');
    assert.equal(teachingForStation(result, 'alleluia')?.state, 'substituted');
    assert.equal(teachingForStation(result, 'tractus'), undefined);
    const strip = teachingStripStations(lent.season, result);
    assert.equal(strip.filter(s => s.id === 'alleluia').length, 1);
    assert.ok(strip.findIndex(s => s.id === 'alleluia') < strip.findIndex(s => s.id === 'tractus'));
    assert.equal(find('alleluia', lent), undefined);
    assert.equal(find('alleluia', lent, { ...tract, textOf: () => '  !Tractus' }), undefined);
    assert.equal(find('alleluia', lent, { ...tract, anchors: new Set([...tract.anchors, 'GradualeP']) }), undefined);
    assert.equal(find('alleluia', lent, {
      ...tract, anchors: new Set([...tract.anchors, 'Graduale']),
      textOf: a => a === 'Graduale' ? 'Allelúia, allelúia' : tract.textOf(a),
    }), undefined);
  });
  it('Gloria Patri only uses actual Introit and Lavabo evidence', () => {
    const raw = (a: string) => a === 'Introitus' || a === 'ordo:Offertorium' ? 'Glória Patri, et Fílio' : undefined;
    const result = topics(day(), evidence({ textOf: raw }));
    assert.deepEqual(result.filter(x => x.topic === 'gloria-patri').map(x => x.anchor), ['Introitus', 'ordo:Offertorium']);
    assert.equal(stationExplanations(result, 'introitus').find(x => x.topic === 'gloria-patri')?.state, 'context');
    assert.equal(teachingForStation(result, 'introitus'), undefined);
    assert.equal(find('gloria-patri', day(), evidence({ rawTextOf: raw })), undefined);
    const passion = day({ season: 'Lent', weekKey: 'Quad5-0' });
    assert.equal(find('gloria-patri', passion, evidence({ rawTextOf: raw }))?.state, 'omitted');
    assert.equal(find('gloria-patri', passion), undefined);
    assert.equal(find('gloria-patri', day(), evidence({ textOf: () => '! Gloria Patri' })), undefined);
  });
  it('dismissal substitution requires actual Requiescant and not ordinary Ite', () => {
    const dead = day({ feastName: 'Mass for the Dead — Requiem' });
    const e = evidence({ textOf: a => a === 'ordo:Conclusio' ? 'Requiescant in pace. Amen.' : undefined });
    const result = topics(dead, e);
    assert.equal(find('ite', dead, e)?.state, 'substituted');
    assert.equal(teachingForStation(result, 'ite'), undefined);
    assert.equal(find('ite', day(), e), undefined);
    assert.equal(find('ite', dead), undefined);
    assert.equal(find('ite', dead, { ...e, textOf: () => 'Ite, missa est. Requiescant in pace.' }), undefined);
  });
  it('Last Gospel uses the explicit directive, not Requiem alone', () => {
    const dead = day({ feastName: 'Requiem' });
    const rule = 'no Ultima Evangelium';
    assert.equal(find('ultimum-evangelium', dead), undefined);
    assert.equal(find('ultimum-evangelium', dead, evidence({ rule }))?.state, 'omitted');
    assert.equal(lastGospelOmit(massSpecialsContextFromDay(dead, { rule })), true);
  });
  it('commemorations and color reflect selected metadata, not inferred causes', () => {
    const d = day({ commemorations: [{ ...temporal, key: 'Sancti/07-06', title: 'St. Example' }], color: 'white', feastName: 'Feast of Our Lord' });
    assert.match(find('commemorations', d)!.message, /St\. Example/);
    assert.match(find('color', d)!.message, /White.*Feast of Our Lord/);
    assert.equal(find('commemorations', day()), undefined);
    assert.equal(find('color', day({ color: 'unknown' })), undefined);
    assert.equal(teachingForStation(topics(d), 'oratio'), undefined);
    assert.equal(teachingForStation(topics(d), 'introitus'), undefined);
  });
  it('all nine topics are represented by evidence, with content and reference', () => {
    const d = day({ feastName: 'Requiem', commemorations: [temporal] });
    const e = evidence({
      anchors: new Set([...anchors, 'Tractus']), rule: 'no Ultima Evangelium',
      textOf: a => (new Map([['Tractus', 'Absolve, Domine'], ['ordo:Conclusio', 'Requiescant in pace'], ['Introitus', 'Gloria Patri']])).get(a),
    });
    const result = topics(d, e);
    assert.equal(new Set(result.map(r => r.topic)).size, 9);
    assert.ok(result.every(r => r.message && r.rule && r.significance && r.reference.includes('1962 Roman Missal')));
  });
  it('one exact Gloria teaching marker independent of language ordering', () => {
    assert.deepEqual(gloriaMarkerLocation('Kyrie\n! Gloria\n! Gloria\n', '! Gloria\n'), { lang: 'latin', line: 1 });
    assert.deepEqual(gloriaMarkerLocation('! Gloria Patri', 'Kyrie\n! Gloria'), { lang: 'english', line: 1 });
    assert.equal(gloriaMarkerLocation('Gloria in excelsis Deo', '! Gloria Patri'), null);
  });
  it('source wiring uses one registry, native dialog focus and non-nested controls', () => {
    const read = (name: string) => readFileSync(new URL('../src/ui/' + name, import.meta.url), 'utf8');
    for (const p of ['SubwayMap.tsx', 'MapStrip.tsx', 'ReaderView.tsx']) {
      assert.match(read(p), /resolveLiturgicalExplanations\(day, massExplanationEvidence/);
    }
    assert.match(read('GloriaOmission.tsx'), /LiturgicalExplanationControl/);
    const control = read('LiturgicalExplanation.tsx');
    for (const token of ['showModal()', 'aria-haspopup="dialog"', 'onCancel=', 'stopPropagation()', 'focus({ preventScroll: true })']) assert.ok(control.includes(token), token);
    assert.doesNotMatch(control, /<textarea|<input|chatbot/i);
    assert.match(read('MapStrip.tsx'), /while \(route\[i\] && omitted\.has/);
    assert.match(read('BilingualText.tsx'), /gloriaMarkerLocation/);
    assert.match(read('SectionReader.tsx'), /suppressGloriaMarker=\{gloriaMarkerLocation/);
  });
});

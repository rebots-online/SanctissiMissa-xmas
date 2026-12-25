/** §L.29.1. Selected-day proper texts for the rail and vertical map, with
 * exactly the reader's seasonal/anchor and Mass specials decisions. */
import type { CorpusDb } from './corpusDb.ts';
import type { DayInfo } from './types.ts';
import { massTextsForDay, selectedMassRule } from './liturgicalDay.ts';
import { applyMassSpecialsBilingual, classifyBangLine, massSpecialsContextFromDay } from '../liturgy/massSpecials.ts';
import { stripInitialMarks } from '../text/initialMark.ts';
import { READER_ORDER, stationAnchorFor, type Station } from '../model/massOrdo.ts';

export interface StationProper {
  anchor: string;
  title: string;
  latin: string;
  english: string;
}

function displayText(value: string): string {
  return stripInitialMarks(value).split('\n').map(line => {
    const kind = classifyBangLine(line.trimStart());
    if (kind === 'suppress') return '';
    if (kind === 'verse-ref') return '(' + line.trimStart().slice(1).trim() + ')';
    if (kind === 'rubric-text') return line.trimStart().slice(1).trim();
    return line;
  }).join('\n').trim();
}

export function selectedStationPropers(db: CorpusDb, day: DayInfo, solemn: boolean, anchors: ReadonlySet<string>): Map<string, StationProper> {
  const result = new Map<string, StationProper>();
  const ctx = massSpecialsContextFromDay(day, { solemn, rule: selectedMassRule(db, day) });
  const properSlots = new Set(READER_ORDER.filter(slot => slot.kind === 'proper').map(slot => slot.section));
  for (const row of massTextsForDay(db, day).texts) {
    if (!anchors.has(row.section) || !properSlots.has(row.section)) continue;
    const filtered = applyMassSpecialsBilingual(row.latin, row.english, ctx);
    const latin = displayText(filtered.latin), english = displayText(filtered.english);
    if (!latin && !english) continue;
    const title = row.section === 'GradualeP' && day.season !== 'Paschaltide' ? 'Alleluia' : row.section;
    result.set(row.section, { anchor: row.section, title, latin, english });
  }
  return result;
}

const NUMBERED = new Set(['Oratio', 'Lectio', 'Secreta', 'Postcommunio']);

export function stationProperCards(station: Station, propers: ReadonlyMap<string, StationProper>, anchors: Set<string>,
  textOf: (anchor: string) => string | null | undefined): StationProper[] {
  if (!station.sectionKey) return [];
  const anchor = stationAnchorFor(station, anchors, textOf);
  const base = anchor && propers.get(anchor);
  const out = base ? [base] : [];
  if (NUMBERED.has(station.sectionKey)) {
    for (const i of [2, 3]) {
      const extra = propers.get(station.sectionKey + ' ' + i);
      if (extra) out.push(extra);
    }
  }
  return out;
}

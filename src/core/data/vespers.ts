/**
 * vespers — whose Vespers are said on an evening, and what is commemorated
 * there (Codex Rubricarum 1960 §§ 103–114). Port of the `Rubrics 1960` branch
 * of Divinum Officium's horascommon.pl `concurrence`.
 *
 * Only a Sunday, a feast of the I class, and a II-class feast of the Lord that
 * falls on a Sunday have first Vespers, on the evening before.
 */

import type { DayFileMeta } from '../calendar/precedence.ts';
import type { CorpusDb } from './corpusDb.ts';
import type { DayInfo } from './types.ts';
import { resolveDay } from './liturgicalDay.ts';
import { dayFileMeta } from './sourceResolver.ts';

/** 1 = first Vespers, of the next day; 3 = second Vespers, of the day itself. */
export type VespersOf = 1 | 3;

export interface Evening {
  /** The day whose office is said. */
  day: DayInfo;
  of: VespersOf;
  /** Offices commemorated, each with the day and the Vespers it is taken from. */
  commemorations: { office: DayFileMeta; day: DayInfo; of: VespersOf }[];
}

const NOTHING: DayFileMeta = { key: '', title: null, rankClass: null, rankNum: 0, color: null };
/** The ranks of the greater weekdays, commemorated at Vespers whatever the feast. */
const PRIVILEGED = [1.15, 2.1, 2.99, 3.9];
const SOLEMN_NAME = /Dominica|feria|in.*octava/i;

/**
 * What the source's Office files say of their Vespers, by their own names. The
 * corpus holds the Mass file's [Rule] and, for three offices, another rubric's
 * rank in that place.
 */
const OF_THE_LORD = /^(?:Sancti\/(?:01-06|01-13|02-02|07-01|08-06|09-14|10-DU|11-09|11-18)|Tempora\/(?:Epi1-0|Nat2-0|Pent02-5))(?:r|-quadp)?$/;
const NO_FIRST_VESPERS = /^(?:Sancti\/(?:01-07|06-30|11-02|11-03sec)|Tempora\/(?:Pasc0-1|Pasc5-3|Pasc6-1|Pasc7-1))$/;
const NO_SECOND_VESPERS = /^(?:Sancti\/(?:01-03|01-11|01-12)|Tempora\/(?:Pasc0-6|Pasc6-3|Pasc7-6|Pent03-4))$/;
const NO_COMMEMORATION = /^(?:Sancti\/(?:01-01|01-13|11-02|11-03sec|12-25)|Tempora\/(?:Epi1-0|Pasc0-[012]|Pasc5-4|Pasc7-[12]|Pent01-[04]|Quad6-[456]))$/;
const RANK_1960: Record<string, number> = { 'Sancti/12-25': 7, 'Sancti/10-DU': 6.5, 'Sancti/10-DUr': 6.5, 'Tempora/Pasc1-0': 6, 'Sancti/03-25': 6, 'Sancti/12-08': 6.01, 'Sancti/12-27': 5.4 };
/** A feast on whose evening only these are still commemorated from the day before. */
const KEPT_BESIDE_FIRST_CLASS = /Adv|Quad|Passio|Epi|Corp|Nat|Cord|Asc|Dominica/i;

const inOffice = (m: DayFileMeta | null): DayFileMeta =>
  (m ? { ...m, rankNum: RANK_1960[m.key] ?? m.rankNum, festumDomini: OF_THE_LORD.test(m.key) } : NOTHING);

const nameOf = (m: DayFileMeta): string => m.title ?? '';
const rankLine = (m: DayFileMeta): string => `${m.title ?? ''};;${m.rankClass ?? ''}`;
const ofSeason = (m: DayFileMeta): boolean => m.key.startsWith('Tempora/');
const isSunday = (m: DayFileMeta): boolean => /(?<!De )Dominica|Trinitatis/i.test(nameOf(m));

function lacksFirstVespers(today: DayFileMeta, next: DayFileMeta, saturday: boolean, weekKey: string): boolean {
  const line = rankLine(next);
  return NO_FIRST_VESPERS.test(next.key)
    || next.rankNum < (/Dominica/i.test(nameOf(next)) || (next.festumDomini && saturday) ? 5 : 6)
    || (/Feria|Sabbato|Vigilia|Quatt?uor/i.test(line) && !/in Vigilia Epi|in octava|infra octavam|Dominica/i.test(line))
    || (/^Pasc[07]/.test(weekKey) && !/Dominica/i.test(line))
    || today.key.startsWith('Sancti/01-01')
    || /Dominica Resurrectionis|Patrocinii S. Joseph/i.test(line)
    || (/octav/i.test(line) && !/dominica|cum Octava/i.test(line) && next.rankNum < 6);
}

export function resolveEvening(db: CorpusDb, day: DayInfo): Evening {
  let next = resolveDay(db, new Date(Date.parse(`${day.date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10));
  const saturday = day.weekday === 'Saturday';
  // Christmas Eve on a Sunday: the evening before is the fourth Sunday's of Advent.
  if (next.winner?.key === 'Sancti/12-24s') next = { ...next, winner: dayFileMeta(db, 'Tempora/Adv4-0', next.date) };
  const theirs = inOffice(next.winner);
  let ours = inOffice(day.winner);
  // Beside an office of the season, a saint below the I class is commemorated at Lauds alone.
  let kept = day.commemorations.filter((c) => c.key.includes('#') || ofSeason(c) || !/^(?:Tempora|Commune)\//.test(ours.key) || c.rankNum >= 6);
  // On the evening before a Sunday nothing remains of the weekday.
  if (isSunday(theirs) && !/Dominica Resurrectionis/i.test(nameOf(theirs))) {
    if (ofSeason(ours)) ours = NOTHING;
    kept = kept.filter((c) => !ofSeason(c));
  }

  const { rankNum: r } = ours;
  const { rankNum: n } = theirs;
  const sunday = /Dominica/i.test(nameOf(theirs));
  const greatest = kept[0]?.rankNum ?? 0;
  type Outcome = { of: VespersOf; other?: boolean; kept?: DayFileMeta[] };
  const ourVespers = (other = false): Outcome => ({ of: 3, other, kept });
  const outcome = ((): Outcome => {
    if (lacksFirstVespers(ours, theirs, saturday, day.weekKey)) return ourVespers();
    // All Souls' Day on a Saturday ends before Vespers, which are the Sunday's.
    if (ours.key === 'Sancti/11-02' && saturday) return { of: 1, kept: [] };
    if ((ofSeason(ours) || !ours.key) && ofSeason(theirs)) {
      if (n < r && !NO_SECOND_VESPERS.test(ours.key)) return ourVespers();
      const stay = n < 7 && n !== 6.5 && n !== 6 && greatest > 2 && !NO_COMMEMORATION.test(theirs.key);
      return { of: 1, kept: stay ? kept : [] };
    }
    // A I-class feast on the day before a I-class Sunday keeps its evening.
    if (r >= 6 && n > r && !ofSeason(ours) && ofSeason(theirs) && sunday) return ourVespers(true);
    if ((r >= (saturday ? 7 : 6) && n < 6)
      || (r >= 6 && n < r && ours.festumDomini && theirs.festumDomini)
      || (sunday && !next.weekKey.startsWith('Nat1') && n <= 5 && r >= 5 && ours.festumDomini)
      || (ours.key.startsWith('Tempora/Pent02-5') && theirs.key.startsWith('Sancti/07-01'))) return ourVespers();
    const ourSunday = /Dominica/i.test(nameOf(ours));
    if ((r < 2 && !(r === 1.15 && ofSeason(ours)))
      || ((sunday || theirs.festumDomini) && (r < (n >= 6 ? 6 : 5) || ourSunday || ours.festumDomini))
      || (n >= 6 && !PRIVILEGED.includes(r) && r < 4.2 && !SOLEMN_NAME.test(nameOf(theirs)))
      || /^Sancti\/(?:12-25|01-01)/.test(theirs.key)
      || (n >= 5 && r !== 1.15 && r !== 2.1 && r < 2.99 && !SOLEMN_NAME.test(nameOf(theirs)))) {
      const stay = PRIVILEGED.includes(greatest) && !/^Sancti\/(?:12-25|01-01)/.test(theirs.key);
      return { of: 1, kept: stay ? kept : [] };
    }
    return r >= n ? ourVespers(true) : { of: 1, other: true, kept };
  })();

  const said = outcome.of === 1 ? theirs : ours;
  const lowest = outcome.of === 3
    ? (SOLEMN_NAME.test(nameOf(ours)) ? 2 : r >= 6 ? 4.2 : r >= 5 ? 2.1 : 2)
    : SOLEMN_NAME.test(nameOf(theirs)) ? 2 : n >= 6 ? 4.2 : n >= 5 ? 2.99 : 2;
  const remaining = (outcome.kept ?? []).filter((c) => {
    // St Peter beside St Paul on 30 June; the others are said at Lauds only.
    if (c.key.includes('#')) return outcome.of === 3 && ours.key === 'Sancti/06-30';
    if (ofSeason(c) && ((c.rankNum < 2 && c.rankNum !== 1.15) || /Rogatio|Quatt?uor.*Sept/i.test(nameOf(c)))) return false;
    return (c.rankNum >= lowest || PRIVILEGED.includes(c.rankNum)) && !NO_SECOND_VESPERS.test(c.key);
  });
  const commemorations: Evening['commemorations'] = [];
  if (outcome.other) {
    commemorations.push(outcome.of === 1 ? { office: ours, day, of: 3 } : { office: theirs, day: next, of: 1 });
  }
  commemorations.push(...remaining.map((office) => ({ office, day, of: 3 as const })));
  if (outcome.of === 1) {
    for (const c of next.commemorations) {
      if (isSunday(c)) commemorations.push({ office: c, day: next, of: 1 });
    }
  }
  return {
    day: outcome.of === 1 ? next : day,
    of: outcome.of,
    commemorations: commemorations.filter(({ office, of }) => office.key !== '' && said.rankNum < 7
      && (!NO_COMMEMORATION.test(said.key) || (outcome.of === 3 && of === 1))
      && !(of === 3 && said.rankNum >= 6 && office.rankNum < 6 && !KEPT_BESIDE_FIRST_CLASS.test(`${office.key} ${nameOf(office)}`))),
  };
}

/**
 * The fifth psalm of Vespers said with the antiphons of a feast, where it is
 * not the Sunday's: [at both Vespers, at second Vespers]. From the same Office
 * files; the Commons have theirs in the corpus.
 */
const FIFTH_PSALM: Record<string, readonly [string | null, string | null]> = {
  'Sancti/01-02': [null, '115'],
  'Sancti/01-04': [null, '115'],
  'Sancti/01-06': ['116', '113'],
  'Sancti/01-21': ['116', '147'],
  'Sancti/02-05': ['116', '147'],
  'Sancti/02-22': ['116', '131'],
  'Sancti/03-19': ['116', null],
  'Sancti/03-24': ['137', '116'],
  'Sancti/04-25': ['138', null],
  'Sancti/05-01': ['116', null],
  'Sancti/05-03': ['116', null],
  'Sancti/05-08': ['116', '137'],
  'Sancti/06-24': ['116', null],
  'Sancti/06-29': ['116', '138'],
  'Sancti/06-30': ['116', '138'],
  'Sancti/07-01': ['116', '147'],
  'Sancti/08-06': ['116', null],
  'Sancti/08-10': ['116', '115'],
  'Sancti/08-29': ['116', '115'],
  'Sancti/09-14': ['116', null],
  'Sancti/09-29': ['116', '137'],
  'Sancti/10-02': ['116', '137'],
  'Sancti/10-24': ['116', '137'],
  'Sancti/10-DU': ['116', null],
  'Sancti/11-01': ['116', '115'],
  'Sancti/11-11': [null, '131'],
  'Sancti/11-30': ['116', '138'],
  'Tempora/Nat2-0': ['115', null],
  'Tempora/Pasc2-3': ['116', null],
  'Tempora/Pasc5-4': ['116', null],
  'Tempora/Pasc7-0': ['116', '113'],
  'Tempora/Pent01-0': ['116', '113'],
};

/** The fifth psalm the office, or the Common its antiphons come from, asks for; null when it asks for none. */
export function fifthPsalm(db: CorpusDb, office: string, antiphonFile: string, of: VespersOf): string | null {
  const own = FIFTH_PSALM[office.replace(/r$/, '')];
  const rule = antiphonFile.startsWith('Commune/') ? db.getSection(antiphonFile, 'Rule')?.latin ?? '' : '';
  const common = (name: string) => rule.match(new RegExp(`Psalm5 ${name}=(\\d+)`, 'i'))?.[1] ?? null;
  return (of === 3 ? own?.[1] ?? common('Vespera3') : null) ?? own?.[0] ?? common('Vespera');
}

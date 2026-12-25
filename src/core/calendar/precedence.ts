/**
 * 1960 rubrical occurrence — which office "wins" a given day.
 * Port of the `Rubrics 1960` branch of Divinum Officium's
 * horascommon.pl winner selection (see the "Sort out occurrence between the
 * sanctoral and temporal cycles" block):
 *
 *  - sanctoral rank ≤ 1.1 is only ever a commemoration;
 *  - higher numeric rank wins;
 *  - on Sundays a sanctoral office that does NOT outrank the Sunday can still
 *    win only when the Sunday is II class (rank ≤ 5) AND the feast is
 *    I class (rank ≥ 6) or a II-class feast of the Lord (rank ≥ 5 with
 *    "Festum Domini" in its Rule); the Immaculate Conception beats Advent II
 *    by exception (RG 15);
 *  - a "dies infra Octavam Epiphaniæ" (5.6) never outranks the Holy Family
 *    Sunday (Epi1-0).
 */

import type { Season } from './computus.ts';

export interface DayFileMeta {
  key: string; // corpus path, e.g. "Sancti/02-25"
  title: string | null;
  rankClass: string | null;
  rankNum: number;
  color: string | null;
  /** [Rule] contains "Festum Domini" — feast of the Lord (beats II-cl Sundays). */
  festumDomini?: boolean;
}

/** Is the temporal office a Sunday office? (rank name or title carries Dominica) */
function isDominica(tempora: DayFileMeta | null): boolean {
  if (!tempora) return false;
  return /Dominica/i.test(tempora.title ?? '') || /Dominica/i.test(tempora.rankClass ?? '');
}

export function resolveWinner(
  _dayOfWeek: number,
  _season: Season,
  tempora: DayFileMeta | null,
  sancti: DayFileMeta[],
  weekKey = '',
): DayFileMeta | null {
  const top = sancti[0] ?? null;
  let srank = top?.rankNum ?? 0;
  const trank = tempora?.rankNum ?? 0;

  // Days within the (suppressed) octave of the Epiphany never outrank the
  // Sunday office of the Holy Family.
  if (weekKey === 'Epi1-0' && srank === 5.6) srank = 2.9;

  // No sanctoral candidate, or one reduced to a commemoration by Cum nostra.
  if (!top || srank <= 1.1) return tempora ?? null;

  // Main case: numeric outranking.
  if (srank > trank) return top;

  if (isDominica(tempora) && !weekKey.startsWith('Nat1')) {
    // 1960: II-class Sundays yield only to I-class feasts and II-class
    // feasts of the Lord.
    if (trank <= 5 && (srank >= 6 || (srank >= 5 && top.festumDomini))) return top;
    if (/Conceptione Immaculata/i.test(top.title ?? '')) return top;
    return tempora;
  }

  return tempora ?? top;
}

/** What the day's reckoning needs to know beside the two offices. */
export interface OccurrenceContext {
  weekKey: string;
  /** 0 = Sunday. */
  dayOfWeek: number;
  /** [Rule] of the office of the day. */
  winnerRule?: string;
  /** A commemoration the office of the day carries in its own file. */
  own?: DayFileMeta | null;
}

/**
 * The offices commemorated at the day's Mass and at Lauds, in the order they
 * are said (Codex Rubricarum 1960 §§ 106–114), as Divinum Officium reckons them
 * (horascommon.pl "Sort out occurrence", climit1960; propers.pl setcc,
 * getcommemoratio):
 *  - an ordinary weekday is never commemorated;
 *  - beside a feast: the Sunday or a privileged weekday; otherwise the other
 *    saints of the date;
 *  - on a Sunday: only a feast of the I or II class; on a I-class Sunday only
 *    one of the I class;
 *  - on a I-class day of the season: only a feast of the I class;
 *  - St Peter and St Paul are commemorated on each other's feasts, and the Seven
 *    Sorrows on the Friday before Palm Sunday, from the office's own file;
 *  - on days of the I and II class, and on the greater weekdays, one at most;
 *    on the others three.
 */
export function resolveCommemorations(
  winner: DayFileMeta | null,
  tempora: DayFileMeta | null,
  sancti: DayFileMeta[],
  { weekKey, dayOfWeek, winnerRule = '', own = null }: OccurrenceContext,
): DayFileMeta[] {
  if (!winner || winner.rankNum >= 7 || /no (?:sunday )?commemoratio|omit [^\n]*commemoratio|tempora none/i.test(winnerRule)) return [];
  const rank = winner.rankNum;
  const sunday = dayOfWeek === 0;
  const ofSeason = !sancti.some((s) => s.key === winner.key);
  // "Die Decima Januarii" is an ordinary weekday, though its file is among the saints.
  const others = sancti.filter((s) => s.key !== winner.key && !/^Die .*Januarii/i.test(s.title ?? ''));
  const found: DayFileMeta[] = [];
  if (ofSeason) {
    for (const s of others) {
      if (rank >= 6 && s.rankNum < 6) continue;
      if (sunday ? s.rankNum < 5 : s.rankNum <= 1) continue;
      if (sunday && /vigil/i.test(`${s.title} ${s.rankClass}`)) continue;
      found.push(s);
    }
  } else {
    const season = tempora && !(/Feria/i.test(tempora.rankClass ?? '') && tempora.rankNum < 2) ? tempora : null;
    const seasonDropped = !season || winner.key === 'Sancti/01-01'
      || season.rankNum < (rank >= 5 ? 2.1 : 1.5)
      || (/Sangu/i.test(winner.title ?? '') && /Cor[dp]/i.test(season.title ?? ''))
      || (isDominica(season) && !weekKey.startsWith('Nat1') && season.rankNum <= 5 && rank >= 5 && !!winner.festumDomini);
    if (!seasonDropped) found.push(season);
    if (rank < 6) found.push(...others);
  }
  const most = rank >= 5 || (/Feria/i.test(winner.rankClass ?? '') && rank >= 4) ? 1 : 3;
  // St Peter and St Paul are never parted: that commemoration comes first and is not counted.
  if (!own) return found.slice(0, most);
  return ofSeason ? [...found.slice(0, most), own] : [own, ...found.slice(0, most)];
}

/** Nominal rank of a Sunday, for display fallbacks. */
export function sundayRank(dayOfWeek: number, season: Season): number {
  if (dayOfWeek !== 0) return 0;
  return (['Advent', 'Lent', 'Paschaltide'] as Season[]).includes(season) ? 8 : 5;
}

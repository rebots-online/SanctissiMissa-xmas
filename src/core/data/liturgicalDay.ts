/**
 * Day resolution — computed on demand from the perpetual calendar and the
 * corpus graph; never pre-generated (cache only what's used).
 *
 * Follows Divinum Officium's Rubrics-1960 reckoning:
 *  1. week key (= Tempora file stem) from the computus;
 *  2. sanctoral candidates from the resolved `kalendar` table (the
 *     Tabulae/Kalendaria chain), not from filename guessing;
 *  3. year-specific transfers (`kalendar_transfer`: Sunday-letter file +
 *     Easter-code file, Easter rows overriding) applied to both cycles;
 *  4. the 1960 occurrence rules (`resolveWinner`) pick the office.
 */

import { parseISODate, getWeekKey, getSeason, seasonColor, transferKeys, isLeapYear } from '../calendar/computus.ts';
import { scrubMacros } from '../text/scrubMacros.ts';
import { MASS_PROPER_MARKERS } from '../liturgy/massRubricTranslations.ts';
import { MASS_ORDO, chantRenders } from '../model/massOrdo.ts';
import { resolveWinner, resolveCommemorations, type DayFileMeta } from '../calendar/precedence.ts';
import type { CorpusDb } from './corpusDb.ts';
import {
  communeOfFiles, dayFileMeta, massFileForDay, officeFiles, ownCommemoration, resolveMassTexts, saturdayOfOurLady, sectionFrom, temporal1960,
} from './sourceResolver.ts';
import type { DayInfo, SectionText } from './types.ts';
import type { LiturgicalEvidence } from '../liturgy/reEdification.ts';
import { applyMassSpecialsBilingual, massSpecialsContextFromDay } from '../liturgy/massSpecials.ts';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const dayCache = new Map<string, DayInfo>();

/** Jan 1 – Feb 23 (+ Feb 29) region regexes from Directorium::load_transfer_file. */
const JANFEB_RE = /^(?:01|02-[01]|02-2[0123]|02-29)/;

/**
 * The year's transfer map (mmdd → target), per Directorium::load_transfers:
 * Sunday-letter file first, Easter-code file overriding; leap years take
 * Jan/Feb from the shifted next-code files.
 */
function yearTransfers(db: CorpusDb, year: number): Map<string, string> {
  const { easterCode, letter } = transferKeys(year);
  const leap = isLeapYear(year);
  const map = new Map<string, string>();
  const apply = (source: string, filter: 0 | 1 | 2) => {
    for (const row of db.getTransfers(source)) {
      const inJanFeb = JANFEB_RE.test(row.mmdd) || JANFEB_RE.test(row.target);
      if (filter === 1 && inJanFeb) continue; // Feb 24 – Dec only
      if (filter === 2 && !JANFEB_RE.test(row.mmdd)) continue; // Jan + Feb only
      map.set(row.mmdd, row.target);
    }
  };
  apply(letter, leap ? 1 : 0);
  apply(easterCode, leap ? 1 : 0);
  if (leap) {
    const letters = 'abcdefg';
    const li = letters.indexOf(letter);
    apply(letters[(li + 1) % 7], 2);
    let next = Number(easterCode) + 1;
    if (next === 332) next = 401;
    apply(String(next), 2);
  }
  return map;
}

/**
 * The day's Mass propers, resolved as Divinum Officium's engine does
 * (sourceResolver.ts). Every row keeps its real sourcePath, so a borrowed
 * text is labelled honestly.
 */
export function massTextsForDay(db: CorpusDb, day: DayInfo): { texts: SectionText[]; sourcePath: string } {
  const sourcePath = massFileForDay(db, day);
  return { texts: scrubMass(resolveMassTexts(db, day, sourcePath)), sourcePath };
}

/** DO `!Citation` markers render parenthetically on the Mass path too (D10). */
const massDirectionMarkers = new Set(MASS_PROPER_MARKERS.filter(r => r.kind === 'rubric' || r.kind === 'rubric-continuation').map(r => r.latin.trim()));
massDirectionMarkers.add('!Here all kneel and pause for a few moments.');
function scrubMass(texts: SectionText[]): SectionText[] {
  return texts.map((t) => ({
    ...t,
    latin: t.latin != null ? scrubMacros(t.latin, line => massDirectionMarkers.has(line)) : t.latin,
    english: t.english != null ? scrubMacros(t.english, line => massDirectionMarkers.has(line)) : t.english,
  }));
}

/**
 * The anchors the Mass reader will actually render for this day — the
 * subway map's clickability contract: a stop is tappable exactly when its
 * anchor is in this set. Mirrors ReaderView's entry building: the day's
 * Mass sections, the invariable Ordo/Missae, the Ordo/Prayers stations
 * (the sprinkling rite is a Sunday station), and the seasonal chant
 * switches filtered to the day's season.
 */
export function readerAnchorsForDay(db: CorpusDb, day: DayInfo): Set<string> {
  const texts = massTextsForDay(db, day).texts;
  const anchors = new Set<string>(texts.map((s) => s.section));
  for (const [sec, t] of db.getOrdoTexts()) if (t.latin || t.english) anchors.add(`ordo:${sec}`);
  for (const [sec, t] of db.getPrayersTexts()) if (t.latin || t.english) anchors.add(`prayers:${sec}`);
  if (day.weekday !== 'Sunday') anchors.delete('prayers:Asperges me');
  for (const st of MASS_ORDO) {
    if (st.branch === 'chant' && st.sectionKey && !chantRenders(st.sectionKey, day.season as never, anchors)) {
      anchors.delete(st.sectionKey);
    }
  }
  return anchors;
}

/** Section text lookup for the day's Mass, paired with readerAnchorsForDay
 *  for fallback `requires` gating (e.g. the Graduale carrying an alleluia
 *  verse or not). */
export function massTextsBySection(db: CorpusDb, day: DayInfo): (section: string) => string | null {
  const by = new Map(massTextsForDay(db, day).texts.map((s) => [s.section, s.latin ?? s.english ?? '']));
  return (section: string) => by.get(section) ?? null;
}

/** Explicit Rule from the selected day's own formulary. A ferial fallback
 * uses the Sunday's texts, not its affirmative Gloria/Creed directives. */
export function selectedMassRule(db: CorpusDb, day: DayInfo): string {
  const path = day.winner?.key ?? day.temporaPath;
  if (!/^(Sunday|Dominica)$/i.test(day.weekday) && /^Tempora\/.+-0$/.test(path) && (!day.winner || /Feria/i.test(day.winner.rankClass ?? ''))) return '';
  const files = officeFiles(db, massFileForDay(db, day), day.date);
  const ruleOf = (chain: readonly string[]): string => {
    // The Mass's own direction comes before the Office's.
    const rule = sectionFrom(db, chain.filter((file) => !file.startsWith('Horas/')), 'Rule') ?? sectionFrom(db, chain, 'Rule');
    return rule?.latin ?? rule?.english ?? '';
  };
  const own = ruleOf(files);
  const unsaid = ['Gloria', 'Credo'].filter((word) => !new RegExp(word, 'i').test(own));
  if (!unsaid.length) return own;
  // Where the day says nothing of the Gloria or Creed, the Mass it is taken
  // from (`ex`, never `vide`) decides.
  const taken = /^ex\s/.test(sectionFrom(db, files, 'Rank')?.latin?.split('\n')[0].split(';;')[3]?.trim() ?? '');
  const communePath = taken && communeOfFiles(db, files, day.weekKey.startsWith('Pasc'));
  const common = communePath ? ruleOf(officeFiles(db, communePath, day.date)) : '';
  const lent = unsaid.flatMap((word) => common.match(new RegExp(`(?:no )?${word}`, 'i')) ?? []);
  return [own, ...lent].filter(Boolean).join('\n');
}

/** Positive evidence for liturgical teaching, shared by both maps and the
 * reader: actual renderable sections and the same specials filter. */
export function massExplanationEvidence(db: CorpusDb, day: DayInfo, solemn = false): LiturgicalEvidence {
  const anchors = readerAnchorsForDay(db, day);
  const rule = selectedMassRule(db, day);
  const ctx = massSpecialsContextFromDay(day, { rule, solemn });
  const raw = new Map<string, SectionText>();
  for (const row of massTextsForDay(db, day).texts) raw.set(row.section, row);
  for (const [name, row] of db.getOrdoTexts()) raw.set('ordo:' + name, row);
  const rendered = new Map<string, string>();
  const combined = (row: { latin: string | null; english: string | null }) => [row.latin, row.english].filter(Boolean).join('\n');
  for (const [anchor, row] of raw) {
    if (anchors.has(anchor)) rendered.set(anchor, combined(applyMassSpecialsBilingual(row.latin, row.english, ctx, row.nodeKey)));
  }
  return {
    anchors, rule, solemn,
    textOf: anchor => rendered.get(anchor),
    rawTextOf: anchor => { const row = raw.get(anchor); return row ? combined(row) : null; },
  };
}

export function resolveDay(db: CorpusDb, iso: string): DayInfo {
  const cached = dayCache.get(iso);
  if (cached) return cached;

  const date = parseISODate(iso);
  const year = date.getUTCFullYear();
  const dow = date.getUTCDay();
  const weekKey = getWeekKey(date);
  const season = getSeason(weekKey);
  // In a leap year the added day is 24 February: it has no saint of its own
  // (numbered 29), and the feasts from the 24th move one day later.
  const month = date.getUTCMonth() + 1;
  let calendarDay = date.getUTCDate();
  if (month === 2 && isLeapYear(year) && calendarDay >= 24) calendarDay = calendarDay === 24 ? 29 : calendarDay - 1;
  const mmdd = `${String(month).padStart(2, '0')}-${String(calendarDay).padStart(2, '0')}`;

  let temporaPath = temporal1960(`Tempora/${weekKey}`);
  const transfers = yearTransfers(db, year);

  // Sanctoral candidates for the date: transfer target if present, else the
  // kalendar entry; first file is the celebration, the rest commemorations.
  let sanctiFiles: string[] = [];
  const transferTarget = transfers.get(mmdd);
  if (transferTarget !== undefined) {
    for (const tok of transferTarget.split('~').map((t) => t.trim()).filter(Boolean)) {
      if (/^X+$/i.test(tok)) continue;
      if (tok.startsWith('Tempora/')) temporaPath = tok;
      else if (tok.includes('/')) sanctiFiles.push(tok.replace(/^\.\.\//, ''));
      else sanctiFiles.push(`Sancti/${tok}`);
    }
    // The Sunday in the Christmas octave displaces the feast of the date, which stays commemorated.
    if (weekKey === 'Nat1-0' && !sanctiFiles.length) sanctiFiles = db.getKalendar(mmdd).map((k) => `Sancti/${k.file}`);
  } else {
    sanctiFiles = db.getKalendar(mmdd).map((k) => `Sancti/${k.file}`);
  }

  // Drop feasts transferred AWAY to another date this year (Directorium::transfered).
  sanctiFiles = sanctiFiles.filter((f) => {
    const stem = f.replace(/^Sancti\//, '');
    for (const [k, v] of transfers) {
      if (k === mmdd || !v || /v\s*$/i.test(v)) continue;
      if (/Tempora/i.test(v) && !/Epi1-0/i.test(v)) continue;
      if (!v.startsWith(k) && v.includes(stem)) return false;
    }
    return true;
  });

  let tempora = dayFileMeta(db, temporaPath, iso);
  // Ferias without their own Tempora file take the week's Sunday office
  // (missa "de Dominica praecedenti").
  if (!tempora && /-[1-6]$/.test(weekKey)) {
    const sunday = `Tempora/${weekKey.replace(/-[1-6]$/, '-0')}`;
    const meta = dayFileMeta(db, sunday, iso);
    if (meta) {
      temporaPath = sunday;
      tempora = { ...meta, rankNum: 1, rankClass: 'Feria' }; // feria of the week
    }
  }

  // Kalendar order is authoritative: the first entry is the celebration
  // candidate, the rest are commemorations.
  const sancti = sanctiFiles
    .map((f) => dayFileMeta(db, f, iso))
    .filter((m): m is DayFileMeta => !!m && m.rankNum > 0);

  let winner = resolveWinner(dow, season, tempora, sancti, weekKey);
  // A Saturday with nothing above a commemoration is Our Lady's.
  if (dow === 6 && (tempora?.rankNum ?? 0) < 1.4 && (sancti[0]?.rankNum ?? 0) < 1.4) {
    const key = saturdayOfOurLady(weekKey, iso);
    winner = { ...(dayFileMeta(db, 'Commune/C10', iso) ?? { title: null, rankClass: null, color: null }), key, rankNum: 1.3 };
  }
  const feastName = winner?.title ?? null;
  const rank = winner?.rankNum ?? 0.5;
  const winnerRule = winner ? sectionFrom(db, officeFiles(db, winner.key, iso), 'Rule')?.latin ?? '' : '';

  const info: DayInfo = {
    date: iso,
    weekday: WEEKDAYS[dow],
    weekKey,
    season,
    color: winner?.color ?? seasonColor(weekKey, feastName, !!winner && !winner.key.startsWith('Tempora/')),
    temporaPath,
    winner,
    feastName,
    rank,
    commemorations: resolveCommemorations(winner, tempora, sancti, {
      weekKey, dayOfWeek: dow, winnerRule, own: winner && ownCommemoration(db, winner.key),
    }),
  };
  dayCache.set(iso, info);
  return info;
}


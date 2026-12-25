/**
 * sourceResolver — reads a day's texts the way Divinum Officium's engine does
 * (Rubrics 1960), by following the source's own pointers. It never writes or
 * guesses a text: every line returned is a stored corpus row, and a proper the
 * source does not have stays absent.
 *
 * Pointers followed, in the engine's order:
 *   file      the file's own section; else the file it is built on
 *             (`@Path` before the first section, sourcePointers.json `parents`)
 *   season    the September Ember days (`Tempora/093-…`) over the ferial file
 *   commune   the fourth field of [Rank]: `ex|vide` a Common, a saint's file
 *             or another day of the season; the Eastertide Common in Eastertide
 *   Sunday    for a ferial Mass, the week's Sunday
 *
 * Ports: DivinumOfficium/SetupString.pl (setupstring, officestring),
 * DivinumOfficium/Date.pm (monthday), horas/horascommon.pl (extract_common,
 * precedence), missa/propers.pl (getitem, oratio, replaceNdot).
 */

import type { DayFileMeta } from '../calendar/precedence.ts';
import { getAdvent1, parseISODate } from '../calendar/computus.ts';
import { MASS_SECTION_ORDER } from '../model/massOrdo.ts';
import type { CorpusDb } from './corpusDb.ts';
import pointers from './sourcePointers.json' with { type: 'json' };
import type { DayInfo, SectionText } from './types.ts';

const PARENTS: Record<string, string> = pointers.parents;
const TEMPORAL_1960: Record<string, string> = pointers.temporal1960;
const OFFICE_SUNDAY = new Set<string>(pointers.officeSunday);
const OFFICE_COMMON: Record<string, string> = pointers.officeCommon;
const OFFICE_NO_COLLECT = new Set<string>(pointers.officeNoCollect);

/** The temporal file the 1960 rubrics use in place of `path`. */
export const temporal1960 = (path: string): string => TEMPORAL_1960[path] ?? path;

/** A file followed by the files it is built on. */
export function fileChain(path: string): string[] {
  const chain: string[] = [];
  for (let p: string | undefined = path; p && !chain.includes(p); p = PARENTS[p]) chain.push(p);
  return chain;
}

/** A stored cell with text in it; the importer's "textus deest" marks are not text. */
const cell = (text: string | null | undefined): string | null =>
  text && text.trim() && !/^!\[.*\(textus deest\)\]$/.test(text.trim()) ? text : null;

/**
 * The source's own conditions, settled for the 1960 rubrics (a closed set: the
 * ones that occur in the Mass texts and the prayers of the Office):
 *  - from "(deinde dicuntur…)" to "(sed rubrica 196 … omittuntur)" is not said;
 *  - "(sed communi Summorum Pontificum)": the form after it replaces the one before;
 *  - "(sed post Septuagesimam dicitur)": the closing words change in that season;
 *  - "(Allelúja.)" in brackets is said in Eastertide and at no other time;
 *  - `~` only joins two lines of the source's file.
 */
function settled(text: string | null, day: DayInfo): string | null {
  if (!text || !/[(~]/.test(text)) return text;
  const penitential = day.weekKey.startsWith('Quad');
  const paschal = day.weekKey.startsWith('Pasc');
  return text
    .replace(/[ \t]*\((allel[uú][ijy]a[^)\n]*)\)/gi, (_, alleluia: string) => (paschal ? ` ${alleluia}` : ''))
    .replace(/(?:^_\n)?^\(deinde dicuntur[^)]*\)\n[\s\S]*?^\(sed rubrica 196[^)]*omittuntur\)\n/gm, '')
    .replace(/^[^\n]*\n\(sed communi Summorum Pontificum\)\n/gm, '')
    .replace(/(p(?:ace|eace), allel[uú][ij]a\.)\s*\(sed post Septuagesimam dicitur\)\s*(p(?:ace|eace)\.)/gi,
      (_, usual: string, lent: string) => (penitential ? lent : usual))
    .replace(/[ \t]*~[ \t]*/g, ' ').replace(/ +$/gm, '');
}

/** `Sub unica conclusione`: two prayers said under one ending keep only the last. */
const oneConclusion = (text: string | null): string | null =>
  text?.replace(/^r\. .*\nR\. Amen\.?\s*\n(?:_\s*\n)?(?=[\s\S]*^r\. )/gm, '') ?? null;

const sectionAt = (db: CorpusDb, key: string): SectionText | null => {
  const at = key.indexOf('#');
  return db.getSection(key.slice('section:'.length, at), key.slice(at + 1));
};

/** The words of a text: no rubric lines, conclusions, conditions or Alleluias. */
const words = (text: string): string => text.split('\n')
  .filter((line) => !/^\s*(?:!|_|r\. |R\. Amen|v\. Or[ée]mus|\((?:sed|deinde))/.test(line)).join(' ')
  .normalize('NFD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/æ|œ/g, 'e').replace(/ae|oe/g, 'e').replace(/j/g, 'i')
  .replace(/\(?allelu[iy]a[^a-z]*/g, '').replace(/[^a-z]/g, '');

/** The lines of a text a pointer names: `@File:Section:4-7`. */
function pointedLines(text: string | null, directive: string): string | null {
  const range = directive.match(/^@[^:]*:[^:]*:(\d+)(?:-(\d+))?$/);
  if (!text || !range) return text;
  return text.split('\n').slice(Number(range[1]) - 1, Number(range[2] ?? range[1])).join('\n');
}

/**
 * The English of the sections a Latin text refers to, only when their Latin
 * is, word for word, the whole of it. Anything less stays without English.
 * `settle` leaves out what the source's conditions leave out in these rubrics.
 */
function englishByReference(
  db: CorpusDb, nodeKey: string, latin: string, depth: number, settle?: (text: string) => string,
): string | null {
  const whole = words(latin);
  const parts: { at: number; latin: string; english: string }[] = [];
  for (const { key, directive } of db.includesOf(nodeKey)) {
    const target = key === nodeKey ? null : sectionAt(db, key);
    if (!target?.latin) continue;
    const full = settle ? cell(target.english) ?? (depth > 6 ? null : englishByReference(db, key, settle(target.latin), depth + 1, settle))
      : followed(db, target, depth + 1).english;
    const english = pointedLines(full, directive);
    const text = pointedLines(target.latin, directive);
    const said = text ? words(settle ? settle(text) : text) : '';
    if (!english || !said) continue;
    // The source prints this prayer twice under two conditions; it is one.
    if (said === whole || whole === said + said) {
      const alleluia = /allel[uú][ij]a\W*$/i;
      return alleluia.test(target.latin) && !alleluia.test(latin)
        ? english.replace(/[,.;:]?\s*\(?\s*allel[uú][ijy]a.*$/is, '.') : english;
    }
    const at = whole.indexOf(said);
    if (at >= 0 && !parts.some((p) => p.latin === said)) parts.push({ at, latin: said, english });
  }
  parts.sort((x, y) => x.at - y.at || y.latin.length - x.latin.length);
  return parts.length > 1 && parts.map((p) => p.latin).join('') === whole
    ? parts.map((p) => p.english.trim()).join('\n') : null;
}

const THANKS = /\nR\. Deo gr[áa]tias\.?\s*$/;

/**
 * The English of a section as it is said today, from the texts its Latin
 * points at. "Deo gratias" after a chapter is a pointer of its own, to the
 * common prayers.
 */
export function referredEnglish(db: CorpusDb, nodeKey: string, latin: string, settle: (text: string) => string): string | null {
  const thanks = THANKS.test(latin);
  const english = englishByReference(db, nodeKey, latin.replace(THANKS, ''), 0, (text) => settle(text).replace(THANKS, ''));
  if (!english || !thanks || /\nR\. /.test(english)) return english;
  const answer = db.getSection('Psalterium/Common/Prayers', 'Deo gratias')?.english;
  return answer ? `${english.trimEnd()}\n${answer.trim()}` : null;
}

/**
 * A section whose Latin is wholly another section (`@Path`).
 *  - The file it names may itself be built on another file; the importer then
 *    stored a Common's text instead. The reference is followed again.
 *  - Where the English file does not repeat the reference, the engine reads
 *    the same reference in English.
 */
function followed(db: CorpusDb, row: SectionText, depth = 0): SectionText {
  const latin = cell(row.latin);
  const english = cell(row.english);
  if (!latin || depth > 6) return { ...row, latin, english };
  const same = db.includesOf(row.nodeKey)
    .map((ref) => ({ ...ref, row: sectionAt(db, ref.key) }))
    .filter((ref) => ref.row && ref.row.latin === row.latin && ref.key !== row.nodeKey);
  const direct = same[0];
  const named = direct?.directive.match(/^@([A-Za-z]+\/[\w-]+)(?::([^:]+))?$/);
  if (named && !direct.key.startsWith(`section:${named[1]}#`) && PARENTS[named[1]]) {
    const right = sectionFrom(db, fileChain(named[1]), named[2] ?? row.section, depth + 1);
    if (right?.latin && right.latin !== latin) return { ...right, english: right.english ?? english };
  }
  if (english) return { ...row, latin, english };
  return { ...row, latin, english: englishByReference(db, row.nodeKey, latin, depth) };
}

/**
 * The first file of a chain that has this section. Each language is looked up
 * by itself, as the engine does: a file that has only the English still takes
 * its Latin from the next file. The row is the Latin's.
 */
export function sectionFrom(
  db: CorpusDb, files: readonly string[], section: string, depth = 0,
): SectionText | null {
  let englishOnly: SectionText | null = null;
  for (const file of files) {
    const stored = db.getSection(file, section);
    if (!stored) continue;
    const row = followed(db, stored, depth);
    if (row.latin) return row.english || !englishOnly ? row : { ...row, english: englishOnly.english };
    if (row.english) englishOnly ??= row;
  }
  return englishOnly;
}

/** Day of the liturgical month from August to Advent, e.g. "093-3" (1960). */
export function monthDay(iso: string): string | null {
  const date = parseISODate(iso);
  const year = date.getUTCFullYear();
  const advent = getAdvent1(year);
  if (date.getUTCMonth() < 6 || date >= advent) return null;
  const DAY = 86_400_000;
  let month = 0;
  let first = date;
  for (let m = 8; m <= 12; m++) {
    const start = new Date(Date.UTC(year, m - 1, 1));
    const sunday = new Date(start.getTime() + ((7 - start.getUTCDay()) % 7) * DAY);
    if (date < sunday) break;
    month = m;
    first = sunday;
  }
  if (!month) return null;
  let week = Math.floor((date.getTime() - first.getTime()) / DAY / 7);
  if (month === 10 && week >= 2 && first.getUTCDate() >= 4) week++;
  if (month === 11) {
    week = 4 - Math.floor(((advent.getTime() - date.getTime()) / DAY - 1) / 7);
    if (week === 1) week = 0;
  }
  return `${String(month).padStart(2, '0')}${week + 1}-${date.getUTCDay()}`;
}

/** Files read for one office file on a date, the most specific first. */
export function officeFiles(db: CorpusDb, path: string, iso: string): string[] {
  // An office with no Mass file of its own (Our Lady of Mount Carmel on a
  // Saturday) is read from its Office file.
  const chain = fileChain(!db.hasFile(path) && db.hasFile(`Horas/${path}`) ? `Horas/${path}` : path);
  const temporal = path.match(/^((?:Horas\/)?Tempora\/)(?:Pent|Epi)/);
  if (!temporal || /Tempora\/Pent0[1-5]/.test(path)) return chain;
  const md = monthDay(iso);
  return md ? [...fileChain(temporal[1] + md), ...chain] : chain;
}

/** A file's rank, title and rule, taken from the files it is built on. */
export function dayFileMeta(db: CorpusDb, path: string, iso: string): DayFileMeta | null {
  const own = db.asDayMeta(db.getFileNode(path) ?? db.getFileNode(`Horas/${path}`));
  if (!own) return null;
  const files = officeFiles(db, path, iso);
  const metas = files.map((file) => db.asDayMeta(db.getFileNode(file))).filter((m): m is DayFileMeta => m !== null);
  const ranked = metas.find((m) => m.rankNum > 0) ?? own;
  const rule = sectionFrom(db, files, 'Rule')?.latin ?? '';
  const title = [own, ...metas].find((m) => m.title && !db.hasFile(m.title))?.title ?? own.title;
  let rankNum = ranked.rankNum;
  // Weekdays of Advent from 17 December are of the II class.
  if (/^Tempora\/Adv[34]-[1-6]$/.test(path) && Number(iso.slice(8)) > 16 && rankNum === 2.1) rankNum = 4.9;
  // Weekdays of Lent are of the III class and outrank its feasts.
  if (/^Tempora\/Quad[1-5]-[1-6]$/.test(path) && rankNum === 2.1) rankNum = 3.9;
  return {
    key: path,
    // The September Ember days are named by the month's file; a file without a
    // name of its own ("Sancti/05-11r") by the one it is built on.
    title: metas.find((m) => /Quatt?uor Temporum/i.test(m.title ?? ''))?.title
      ?? (own.rankNum > 0 && own.title && !db.hasFile(own.title) ? own.title : title),
    rankClass: ranked.rankClass,
    rankNum,
    color: own.color ?? metas.find((m) => m.color)?.color ?? null,
    festumDomini: /Festum Domini/i.test(rule),
  };
}

/**
 * Offices that carry a commemoration in their own file: St Peter beside St Paul
 * and St Paul beside St Peter, and the Seven Sorrows on the Friday before Palm Sunday.
 */
const OWN_COMMEMORATION: Record<string, string> = {
  'Sancti/01-25r': 'Sancti/01-25#Commemoratio4',
  'Sancti/06-30': 'Sancti/01-25#Commemoratio4',
  'Sancti/02-22': 'Sancti/02-22#Commemoratio4',
  'Tempora/Quad5-5Feria': 'Tempora/Quad5-5Feria#Commemoratio Oratio',
};

/** The commemoration an office carries itself; its key is `file#section`. */
export function ownCommemoration(db: CorpusDb, office: string): DayFileMeta | null {
  const key = OWN_COMMEMORATION[office];
  if (!key) return null;
  const [file, section] = key.split('#');
  const name = db.getSection(file, section)?.latin?.match(/^!Commemoratio (.+)/)?.[1];
  return name ? { key, title: name.trim(), rankClass: null, rankNum: 1.1, color: null } : null;
}

/** `ex|vide X` in the fourth field of [Rank] → the file it names. */
export function communeOfFiles(db: CorpusDb, files: readonly string[], paschal: boolean): string | null {
  const field = sectionFrom(db, files, 'Rank')?.latin?.split('\n')[0].split(';;')[3]?.trim() ?? '';
  const common = field.match(/^(?:ex|vide)\s*(?:Commune\/)?(C[0-9]+[a-z]*-*[123]*)/i);
  if (common) {
    const path = `Commune/${common[1]}`;
    return paschal && db.hasFile(`${path}p`) ? `${path}p` : db.hasFile(path) ? path : null;
  }
  const other = field.match(/^(?:ex|vide)\s*(\S+)$/i)?.[1];
  if (!other) return null;
  const path = other.includes('/') ? other : `Tempora/${other}`;
  // An Office file borrows from the Office file of the day it names.
  if (files[0]?.startsWith('Horas/') && db.hasFile(`Horas/${path}`)) return `Horas/${path}`;
  return db.hasFile(path) ? path : null;
}

/** Our Lady on Saturday: the Common for the season (precedence, `$C10`). */
export function saturdayOfOurLady(weekKey: string, iso: string): string {
  const [, month, day] = iso.split('-').map(Number);
  if (weekKey.startsWith('Adv')) return 'Commune/C10a';
  if (month === 1 || (month === 2 && day === 1)) return 'Commune/C10b';
  if (/Epi|Quad/.test(weekKey)) return 'Commune/C10c';
  if (weekKey.startsWith('Pasc')) return 'Commune/C10Pasc';
  return 'Commune/C10';
}

/** The file whose Mass is said: the first, where a day has several. */
export function massFileForDay(db: CorpusDb, day: DayInfo): string {
  const office = day.winner?.key ?? day.temporaPath;
  return db.hasFile(`${office}m1`) ? `${office}m1` : office;
}

/** The Sunday a weekday takes its prayers from. */
const prayerSunday = (week: string): string =>
  (/^(?:Epi1|Nat)/.test(week) ? 'Tempora/Epi1-0a' : `Tempora/${week}-0`);

/**
 * The collect of an office, by the same pointers as the Mass collect. An
 * office may carry one collect for Lauds (`Oratio 2`) and another for Vespers
 * (`Oratio 3`, `Oratio 1` on the eve); an hour's own collect goes first.
 */
export function officeCollect(db: CorpusDb, day: DayInfo, path: string, hour: 1 | 2 | 3 = 2): SectionText | null {
  const [file, section] = path.split('#');
  if (section) {
    // A commemoration written in the office's own file, under its heading.
    const text = db.getSection(file, section);
    const prayer = (side: string | null | undefined) => side?.replace(/^!.*\n/, '') ?? null;
    return text && { ...text, section: 'Oratio', latin: prayer(text.latin), english: prayer(text.english) };
  }
  const plane = db.hasFile(`Horas/${path}`) ? `Horas/${path}` : path;
  const own = officeFiles(db, plane, day.date);
  const paschal = day.weekKey.startsWith('Pasc');
  const week = day.weekKey.replace(/-\d$/, '');
  const weekday = parseISODate(day.date).getUTCDay() > 0;
  const rule = sectionFrom(db, own, 'Rule')?.latin ?? '';
  const names = sectionFrom(db, own, 'Name');
  const papal = rule.match(/OPapa(e)?([CMD])=(.*?);/i);
  const named = OFFICE_COMMON[path];
  const commune = (named && paschal && db.hasFile(`${named}p`) ? `${named}p` : named) ?? communeOfFiles(db, own, paschal) ?? communeOfFiles(db, officeFiles(db, path, day.date), paschal);
  const common = commune ? officeFiles(db, commune, day.date) : [];
  const ofSunday = OFFICE_SUNDAY.has((own[0] ?? '').replace(/^Horas\//, '')) || (weekday && isEpiphanyWeek(day, path));
  const first = (files: readonly string[], sections: string[]) => {
    for (const section of sections) {
      const row = sectionFrom(db, files, section);
      if (row) return row;
    }
    return null;
  };
  const other = 4 - hour;
  // Files the corpus gave the Mass collect although the Office has none.
  const collectFiles = own.filter((file) => !OFFICE_NO_COLLECT.has(file.replace(/^Horas\//, '')));
  // The last days of Holy Week end every hour with the prayer of Matins.
  const triduum = /^Tempora\/Quad6-[456]/.test(path) ? sectionFrom(db, own, 'Oratio Matutinum') : null;
  const row = (papal ? sectionFrom(db, fileChain('Commune/C4b'), papal[1] ? 'Oratio91' : 'Oratio') : null)
    ?? (ofSunday ? collectOfSunday(db, prayerSunday(week)) : null)
    ?? (weekday ? sectionFrom(db, own, 'OratioW') : null)
    ?? triduum
    ?? sectionFrom(db, own, `Oratio ${hour}`)
    ?? sectionFrom(db, collectFiles, 'Oratio')
    ?? first(common, [`Oratio ${hour}`, `Oratio ${other}`, 'Oratio'])
    ?? first(own, ['Oratio 3', 'Oratio 2', 'Oratio 1'])
    ?? (path.startsWith('Tempora/') ? collectOfSunday(db, prayerSunday(week)) : null)
    ?? sectionFrom(db, officeFiles(db, path, day.date), 'Oratio');
  if (!row) return null;
  return {
    ...row,
    section: 'Oratio',
    latin: settled(withName(row.latin, names?.latin, 'Oratio'), day),
    english: settled(withName(row.english, names?.english ?? names?.latin, 'Oratio'), day),
  };
}

/**
 * The antiphon and the verse said before the prayer of a commemoration, by the
 * same pointers: its own for the hour, its own for the other hour, its Common's.
 * What it lacks is null: the caller then takes the season's verse.
 */
export function commemorationVerses(db: CorpusDb, day: DayInfo, path: string, hour: 1 | 2 | 3): { antiphon: SectionText | null; versum: SectionText | null } {
  // A feast commemorated within a weekday's file (the Seven Sorrows) has a file of its own.
  const file = path.replace(/Feria#.*$/, '');
  const own = officeFiles(db, db.hasFile(`Horas/${file}`) ? `Horas/${file}` : file, day.date);
  const paschal = day.weekKey.startsWith('Pasc');
  const lender = (files: readonly string[]) => {
    const file = communeOfFiles(db, files, paschal);
    return file ? officeFiles(db, file, day.date) : [];
  };
  const common = lender(own);
  const further = common.length ? lender(common) : [];
  const names = sectionFrom(db, own, 'Name');
  const other = 4 - hour;
  // A text for one season or one use stands under a name of its own, and may
  // only point at the file that holds it.
  const uses = [...(paschal ? [' (tempore paschali)'] : []), ' (nisi rubrica monastica)', ''];
  const first = (rows: [readonly string[], string][]) => {
    for (const [files, section] of rows) {
      for (const use of uses) {
        const row = files.map((path) => db.getSection(path, section + use)).find((found) => found?.latin);
        // An antiphon lent by the Common of Apostles or Martyrs gives way in Eastertide to that of their paschal Common.
        const lent = paschal && files === own && section.startsWith('Ant') && row?.latin && LENT_BY.some((path) => db.getSection(path, section)?.latin === row.latin);
        if (lent) continue;
        const pointer = row?.latin?.match(/^!\[(.+) — (.+) \(textus deest\)\]$/);
        const text = pointer ? sectionFrom(db, officeFiles(db, pointer[2], day.date), pointer[1]) : row;
        if (text?.latin) return text;
      }
    }
    return null;
  };
  // At second Vespers a Pope who was a Confessor has an antiphon of his own.
  const pope = hour === 3 && /OPapae?C=/i.test(sectionFrom(db, own, 'Rule')?.latin ?? '');
  const row = (pope ? sectionFrom(db, ['Commune/C4'], 'Ant 3 summi Pontificis') : null)
    ?? (/^Tempora\/Epi[2-6]-0/.test(path) && !sectionFrom(db, own, `Ant ${hour}`)
      ? sectionFrom(db, ['Psalterium/Special/Major Special'], 'Feria Ant 3')
      : first([[own, `Ant ${hour}`], [own, `Ant ${other}`], [common, `Ant ${hour}`], [further, `Ant ${hour}`]]));
  const line = (text: string | null, name: string | null | undefined) =>
    withName(text?.replace(/\s*~\n/g, ' ').split('\n')[0].split(';;')[0].replace(/\s*\*\s*/, ' ').trim() || null, name, 'Ant');
  return {
    antiphon: row && { ...row, latin: line(row.latin, names?.latin), english: line(row.english, names?.english ?? names?.latin) },
    versum: first([own, common, further].flatMap((files): [readonly string[], string][] => [[files, `Versum ${hour}`], [files, `Versum ${other}`]])),
  };
}

const LENT_BY = ['Commune/C1', 'Commune/C2', 'Commune/C3'];

/** After its Sunday, the Epiphany week takes its prayers from that Sunday. */
const isEpiphanyWeek = (day: DayInfo, path: string): boolean =>
  /^Epi1-[1-6]$/.test(day.weekKey) && /^Sancti\/01-(?:0\d|1[0-2])(?!cc)/.test(path);

const collectOfSunday = (db: CorpusDb, sunday: string): SectionText | null =>
  sectionFrom(db, fileChain(`Horas/${sunday}`), 'Oratio') ?? sectionFrom(db, fileChain(sunday), 'Oratio');

/** Lauds and Vespers collects the corpus also filed under the Mass. */
const OFFICE_ONLY = new Set(['Oratio 2', 'Oratio 3']);
const CHANTS = new Set(['Graduale', 'GradualeP', 'Tractus', 'Alleluia']);
const PRAYERS = new Set(['Oratio', 'Secreta', 'Postcommunio']);
const PROPERS = new Set(['Introitus', 'Lectio', 'Evangelium', 'Offertorium', 'Communio', ...PRAYERS]);

/** `N.` in a Common's prayer → the saint's name in the case the prayer needs. */
export function withName(text: string | null, names: string | null | undefined, section: string): string | null {
  if (!text || !names || !/N\./.test(text)) return text;
  const lines = names.split('\n').map((l) => l.trim()).filter(Boolean);
  const cased = lines.find((l) => l.startsWith(`${section}=`));
  const name = (cased ?? lines[0] ?? '').replace(/^.*?=/, '');
  if (!name) return text;
  return /N\. .*? N\./.test(text) ? text.replace(/N\. .*? N\./g, name) : text.replace(/N\./g, name);
}

/** The day's Mass propers in reading order, each with the file it came from. */
export function resolveMassTexts(db: CorpusDb, day: DayInfo, massFile = massFileForDay(db, day)): SectionText[] {
  const paschal = day.weekKey.startsWith('Pasc');
  const penitential = day.weekKey.startsWith('Quad');
  const own = officeFiles(db, massFile, day.date);
  const weekday = parseISODate(day.date).getUTCDay();
  const epiphanyWeek = isEpiphanyWeek(day, massFile);
  const communePath = epiphanyWeek ? 'Tempora/Epi1-0a' : communeOfFiles(db, own, paschal);
  const commune = communePath ? officeFiles(db, communePath, day.date) : [];
  const week = day.weekKey.replace(/-\d$/, '');
  const ferial = massFile.startsWith('Tempora/');
  const sundayOf = (prayer: boolean) => fileChain(
    !prayer && /^(?:Epi1|Nat)/.test(week) ? 'Tempora/Epi1-0a'
      : !prayer && week === 'Pent01' ? 'Tempora/Pent01-0a' : `Tempora/${week}-0`);
  const rule = sectionFrom(db, own, 'Rule')?.latin ?? '';
  const names = sectionFrom(db, own, 'Name');
  const papal = rule.match(/OPapa(e)?([CMD])=(.*?);/i);

  // The chants are one item to the engine: the season's own form where the file
  // has it (a [Tractus] holds the Gradual and the Tract, a [GradualeP] the two
  // Alleluias), else its [Graduale]. Two forms, or two Masses, are never mixed.
  const chantOf = (files: readonly string[], lastResort = false): SectionText | null => {
    const forms = [
      ...(paschal ? ['GradualeP'] : []), ...(penitential ? ['Tractus'] : []),
      ...(lastResort && weekday > 0 ? ['GradualeF'] : []), 'Graduale',
    ];
    for (const form of forms) {
      const row = sectionFrom(db, files, form);
      if (row?.latin) return row.section === 'GradualeF' ? { ...row, section: 'Graduale' } : row;
    }
    return null;
  };
  const chant = chantOf(own) ?? chantOf(commune) ?? (ferial ? chantOf(sundayOf(false), true) : null);

  const find = (section: string): SectionText | null => {
    if (CHANTS.has(section)) return chant?.section === section ? chant : null;
    if (!PROPERS.has(section)) {
      // Second collects, Ember lessons and the like belong to the Mass itself
      // or to its Common, never to another day it borrows from.
      return sectionFrom(db, own, section)
        ?? (communePath?.startsWith('Commune/') ? sectionFrom(db, commune, section) : null);
    }
    const prayer = PRAYERS.has(section);
    if (prayer && papal) {
      const row = sectionFrom(db, fileChain('Commune/C4b'), papal[1] && section === 'Oratio' ? 'Oratio91' : section);
      if (row) return { ...row, section };
    }
    const weekdayOwn = prayer && weekday > 0 ? sectionFrom(db, own, `${section}W`) : null;
    if (weekdayOwn) return { ...weekdayOwn, section };
    const mine = sectionFrom(db, own, section);
    if (mine?.latin) return mine;
    if (prayer && /Oratio Dominica/i.test(rule)) {
      const row = sectionFrom(db, fileChain(prayerSunday(week)), section);
      if (row) return row;
    }
    const borrowed = sectionFrom(db, [...commune, ...(ferial ? sundayOf(prayer) : [])], section);
    if (!mine || !borrowed) return borrowed ?? mine;
    return { ...borrowed, english: borrowed.english ?? mine.english };
  };

  const ownFiles = new Set(own);
  const out: SectionText[] = [];
  // Good Friday and Holy Saturday have their own service, written out whole
  // (`Full text`); no other day's Mass may stand in for it.
  const wholeRite = /^Full text/im.test(rule);
  for (const section of MASS_SECTION_ORDER) {
    if (OFFICE_ONLY.has(section)) continue;
    const row = wholeRite ? null : find(section);
    if (!row) continue;
    const named = PRAYERS.has(section);
    const single = named && /Sub unica conc/i.test(rule) ? oneConclusion : (text: string | null) => text;
    out.push({
      ...row,
      latin: single(settled(named ? withName(row.latin, names?.latin, section) : row.latin, day)),
      english: single(settled(named ? withName(row.english, names?.english ?? names?.latin, section) : row.english, day)),
      fromCommune: !ownFiles.has(row.sourcePath) && row.sourcePath.startsWith('Commune/'),
    });
  }
  return out;
}

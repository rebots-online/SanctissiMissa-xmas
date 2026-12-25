/**
 * OfficeEngine — runtime construction of the Divine Office
 * (DOCS/ARCHITECTURE.md §7.5; CHECKLIST stanza O-B).
 *
 * `buildHour` walks the hour's Ordinarium skeleton (office_skeleton, the
 * verbatim horas/Ordinarium/<Hour>.txt script), resolves its conditional
 * lines against the day's full rubric context (the same DO SetupString
 * semantics used at ingest, now with season/weekday/hour known), expands
 * `$`/`&` prayer macros and `&psalm(n)` from the corpus graph, and expands
 * each `#Heading` item from:
 *   1. the winner's office propers  (Horas/<winner-key>)
 *   2. its CROSS_REF'd Commune
 *   3. the day file of the week     (Horas/Tempora/<weekKey>)
 *   4. the Psalterium Specials      (seasonal → Sunday/ferial defaults)
 *   5. the psalter schema           (office_psalm_schema + Psalmorum texts)
 *
 * Every entry is a real corpus row; nothing is fabricated. Elements DO
 * renders through deeper machinery (per-lesson benedictions, doxology
 * switching, preces feriales beyond the skeleton's own conditionals) are
 * carried as rubric markers rather than invented.
 */

import type { CorpusDb } from '../data/corpusDb.ts';
import type { DayInfo } from '../data/types.ts';
import type { SectionText } from '../data/types.ts';
import { parseISODate } from '../calendar/computus.ts';
import { fifthPsalm, resolveEvening, type Evening } from '../data/vespers.ts';
import { commemorationVerses, communeOfFiles, officeCollect, officeFiles, referredEnglish, sectionFrom } from '../data/sourceResolver.ts';
import { Matins } from './matins.ts';
import { scrubMacros } from '../text/scrubMacros.ts';
import { bracketedAlleluias, responsoryInEastertide, versicleInEastertide, withAlleluia, type Language } from '../text/paschalAlleluia.ts';
import {
  applyConditionals,
  withoutOtherOrders,
  RUBRICS_1960,
  type ConditionContext,
} from '../liturgy/conditionals.ts';

export interface OfficeEntry {
  /** Display heading, e.g. "Psalmus 62", "Capitulum", "Ad Benedictus". */
  title: string;
  latin: string | null;
  english: string | null;
  /** Corpus provenance, e.g. "Horas/Sancti/07-01#Ant Laudes". */
  source: string;
  /** True when the row is a rubric/heading rather than prayed text. */
  rubric?: boolean;
}

export interface OfficeOpts {
  rubricSet: '1960';
}

const HOUR_FILE: Record<string, string> = {
  matutinum: 'Matutinum',
  laudes: 'Laudes',
  prima: 'Prima',
  tertia: 'Minor',
  sexta: 'Minor',
  nona: 'Minor',
  vesperae: 'Vespera',
  completorium: 'Completorium',
};

const HOUR_NAME: Record<string, string> = {
  matutinum: 'Matutinum',
  laudes: 'Laudes',
  prima: 'Prima',
  tertia: 'Tertia',
  sexta: 'Sexta',
  nona: 'Nona',
  vesperae: 'Vespera',
  completorium: 'Completorium',
};

/** Season token used by the Psalterium Special section names. */
function seasonToken(weekKey: string): string | null {
  if (weekKey.startsWith('Adv')) return 'Adv';
  if (weekKey.startsWith('Nat')) return 'Nat';
  if (weekKey.startsWith('Quadp')) return 'Quadp';
  if (/^Quad[56]/.test(weekKey)) return 'Quad5'; // Passiontide + Holy Week
  if (weekKey.startsWith('Quad')) return 'Quad';
  if (/^Pasc[67]/.test(weekKey)) return 'Asc'; // Ascensiontide
  if (weekKey.startsWith('Pasc')) return 'Pasch';
  if (weekKey.startsWith('PentEpi')) return 'Pent';
  if (weekKey.startsWith('Pent')) return 'Pent';
  if (weekKey.startsWith('Epi')) return 'Epi';
  return null;
}

/** Port of get_tempus_id, reduced to the 1960 rubric set. */
function tempusId(weekKey: string, date: Date, hour: string): string {
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const dow = date.getUTCDay();
  const vesp = /Vespera|Completorium/i.test(hour);

  if (weekKey.startsWith('Adv')) return 'Adventus';
  if (weekKey.startsWith('Nat')) {
    return month === 1 && (day >= 6 || (day === 5 && vesp)) ? 'Epiphaniæ' : 'Nativitatis';
  }
  if (weekKey.startsWith('PentEpi')) return month >= 10 ? 'post Pentecosten in hieme' : 'post Pentecosten';
  if (weekKey.startsWith('Epi')) {
    if (month === 1 && day <= 13) return 'Epiphaniæ';
    if (month === 1 || month === 2) return 'post Epiphaniam';
    return 'post Pentecosten in hieme';
  }
  const quadp = weekKey.match(/^Quadp(\d)/);
  if (quadp && (Number(quadp[1]) < 3 || dow < 3)) return 'Septuagesimæ';
  const quad = weekKey.match(/^Quad(\d)/);
  if (quad && Number(quad[1]) < 5) return 'Quadragesimæ';
  if (weekKey.startsWith('Quad')) return 'Passionis';
  if (/^Pasc0/.test(weekKey)) return 'Octava Paschæ';
  const pasc = weekKey.match(/^Pasc(\d)/);
  if (pasc) {
    const n = Number(pasc[1]);
    if (n < 5 || (n === 5 && dow <= 3)) return 'post Octavam Paschæ';
    if (/^Pasc6-(5|6)/.test(weekKey)) return 'post Octavam Ascensionis';
    if (n < 7) return 'Octava Ascensionis';
    return 'Octava Pentecostes';
  }
  if (/^Pent01/.test(weekKey) && dow === 4) return 'Corpus Christi post Pentecosten';
  if (/^Pent02/.test(weekKey) && dow === 5) return 'SSmi Cordis post Pentecosten';
  if (weekKey.startsWith('Pent')) return month >= 10 ? 'post Pentecosten in hieme' : 'post Pentecosten';
  return 'post Pentecosten';
}

/** Port of get_dayname_for_condition (the cases decidable from DayInfo). */
function dieValue(day: DayInfo, date: Date): string {
  const month = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  const w = day.winner?.key ?? '';
  if (month === 1 && d === 6) return 'Epiphaniæ';
  if (month === 1 && d === 13) return 'Baptismatis Domini';
  if (/Quad6-4/.test(day.weekKey)) return 'in Cœna Domini';
  if (/Quad6-5/.test(day.weekKey)) return 'in Parasceve';
  if (/Quad6-6/.test(day.weekKey)) return 'Sabbato Sancto';
  if (/Quad6-[456]/.test(day.weekKey)) return 'Tridui Sacri';
  if (/12-25/.test(w)) return 'Nativitatis';
  if (month === 11 && d === 2) return 'Omnium Defunctorum';
  if (month === 12 && d === 28) return 'Nat28';
  if (month === 12 && d === 29) return 'Nat29';
  if (month === 8 && d === 6) return 'transfigurationis';
  return '';
}

const CANTICLE_PSALM: Record<string, string> = {
  // DO Psalterium numbering (db-verified): 231 = Canticum Zachariæ.
  Benedictus: '231',
  Magnificat: '232',
  'Nunc dimittis': '233',
};

/** The 1962 books have no octaves of Corpus Christi and the Sacred Heart: the Sundays after them are read from these files. */
const WITHOUT_OCTAVE: Record<string, string> = {
  'Horas/Tempora/Pent02-0': 'Horas/Tempora/Pent02-0r',
  'Horas/Tempora/Pent03-0': 'Horas/Tempora/Pent03-0o',
};

/** Feasts whose Prime says the verse of Christmas or of the Epiphany, whatever the season (the source's "Doxology"). */
const VERSE_OF_CHRISTMAS = /^(?:Commune\/C1[012]|Tempora\/Nat2-0|Sancti\/(?:01-00|02-02|02-11|03-25|05-31|07-02|07-16|08-05|08-15|08-22|09-08|09-12|09-24|10-07|10-11|11-21|12-08|12-11|12-13|12-15|12-25))/;
const VERSE_OF_EPIPHANY = /^Sancti\/(?:01-0[6-9]|01-1[0-3]|08-06)/;

/** What the offices of these days leave out, and the verse said instead of the chapter. */
const TRIDUUM = /^Quad6-[456]/;
/** All Souls' Day, also in a year when the 2nd of November is a Sunday and it is kept on the 3rd. */
const ALL_SOULS = /^Sancti\/11-0(?:2|3sec)/;
const EASTER_OCTAVE = /^Pasc0/;
const OMITTED_IN_TRIDUUM = /^(?:Incipit|Invitatorium|Hymnus|Capitulum|Lectio|Preces|Conclusio|Antiphona finalis|Martyrologium|De Officio Capituli)/;

/** `{:H-Jesuredemptoromnium:}` names a chant melody for the source's own player; it is not text. */
const withoutTuneNames = (text: string): string => text.replace(/ ?\{:[^}]*:\}/g, '');
/**
 * The source's typesetting signs, set as its own pages print them: "~" joins what
 * stands before and after it into one line (whose second half then needs no mark for a red initial), "_" alone is an empty line, and "/:...:/" is a direction in small red.
 */
const typeset = (text: string | null): string | null => text && text
  .replace(/[ \t]*~[ \t]*(?:\n(?:[vr]\. )?)?/g, ' ')
  .replace(/^_[ \t]*$/gm, '')
  .replace(/^\/:\(?(.*?)\)?:\/[ \t]*$/gm, '!$1')
  .replace(/\/:\(?(.*?)\)?:\//g, '($1)');


/** The first line of an antiphon; `~` at the end of a line carries it on to the next. */
const firstLine = (text: string | null): string | null => text?.replace(/\s*~\n/g, ' ').split('\n')[0] ?? null;

export class OfficeEngine {
  private db: CorpusDb;
  private day: DayInfo;
  private hourId: string;
  private hourName: string;
  private ctx: ConditionContext;
  private dow: number;
  /** Source chain: winner office file, its commune, the week's day file. */
  private chain: string[];
  /** The day whose office this hour is: at first Vespers, the next day. */
  private office: DayInfo;
  /** Vespers only: whose they are, and what is commemorated. */
  private evening: Evening | null = null;
  /** The hour's number in the source: 1 and 3 are the two Vespers, 2 is Lauds and the hours after it. */
  private of: 1 | 2 | 3;
  private builtMatins: Matins | null = null;
  /** The files of the day's own office, before its Common and the season. */
  private own: string[] = [];

  constructor(db: CorpusDb, day: DayInfo, hourId: string, _opts: OfficeOpts = { rubricSet: '1960' }) {
    this.db = db;
    this.day = day;
    this.hourId = hourId;
    this.hourName = HOUR_NAME[hourId] ?? 'Laudes';
    if (this.hourName === 'Vespera') this.evening = resolveEvening(db, day);
    this.office = this.evening?.day ?? day;
    this.of = this.evening?.of ?? 2;
    // Compline belongs to the office whose Vespers went before it.
    if (this.hourName === 'Completorium' && !TRIDUUM.test(day.weekKey)) {
      const evening = resolveEvening(db, day);
      this.office = evening.day;
      this.of = evening.of;
    }
    const date = parseISODate(day.date);
    this.dow = date.getUTCDay();
    this.ctx = {
      version: RUBRICS_1960,
      tempus: tempusId(this.of === 1 ? this.office.weekKey : day.weekKey, date, this.hourName),
      feria: this.dow + 1,
      die: dieValue(day, date),
      ad: this.hourName,
      mense: date.getUTCMonth() + 1,
      officio: day.winner?.title ?? '',
      votiva: 'Hodie',
      commune: '',
    };

    this.chain = [];
    // Kept on the 3rd, All Souls' Day has its texts in the file of the 2nd.
    const winnerKey = this.ofTheDead ? 'Sancti/11-02' : this.office.winner?.key;
    if (winnerKey) {
      // Our Lady on Saturday is kept from the Common itself.
      const horas = db.hasFile(`Horas/${winnerKey}`) || !winnerKey.startsWith('Commune/') ? `Horas/${winnerKey}` : winnerKey;
      // The files the office is built on, and from August the month's own antiphons.
      const files = officeFiles(db, horas, this.office.date);
      const lent = communeOfFiles(db, files, this.office.weekKey.startsWith('Pasc'));
      // What Christmas lends is in its Office file, not in those of its Masses.
      const office = lent?.replace(/^Sancti\/12-25m\d$/, 'Horas/Sancti/12-25');
      this.own = files.map((file) => WITHOUT_OCTAVE[file] ?? file).filter((file) => db.hasFile(file));
      this.chain.push(...[...files, ...(office ? officeFiles(db, office, this.office.date) : [])].map((file) => WITHOUT_OCTAVE[file] ?? file).filter((file) => db.hasFile(file)));
      const commune = db.hasFile(horas) ? db.communeOf(horas) : null;
      if (commune && !this.chain.includes(commune)) this.chain.push(commune);
      // Commune reachable from the missa-plane file too.
      const commune2 = db.communeOf(winnerKey);
      if (commune2 && !this.chain.includes(commune2)) this.chain.push(commune2);
    }
    const week = `Horas/Tempora/${this.office.weekKey}`;
    const dayFile = WITHOUT_OCTAVE[week] ?? week;
    // A weekday does not take the parts of the feast once kept on it (the Seven Sorrows, St Joseph's Solemnity).
    const pastFeast = winnerKey === `Tempora/${this.office.weekKey}Feria`;
    if (!pastFeast && !this.chain.includes(dayFile) && db.hasFile(dayFile)) this.chain.push(dayFile);
    // Ferias resolved to the week's Sunday office keep its oration reachable.
    const sunday = `Horas/${this.office.temporaPath}`;
    const sundayFile = WITHOUT_OCTAVE[sunday] ?? sunday;
    // The weekdays after the Epiphany and from Septuagesima to Lent have the week's own texts, not the Sunday's.
    const ownWeekday = this.of !== 1 && this.dow > 0 && /^(?:Epi|Quadp)/.test(this.office.weekKey);
    if (ownWeekday) this.chain = this.chain.filter((file) => file !== `Horas/Tempora/${this.office.weekKey.replace(/\d$/, '0')}`);
    else if (!this.chain.includes(sundayFile) && db.hasFile(sundayFile)) this.chain.push(sundayFile);
    // Christmas lends to the days up to the Epiphany, the Ascension to those up to
    // Pentecost, the Common of Apostles to the Conversion of St Paul.
    const lender = winnerKey?.startsWith('Tempora/Nat') ? 'Horas/Sancti/12-25' : /^Pasc6/.test(this.office.weekKey) ? 'Horas/Tempora/Pasc5-4'
      : null;
    // A Sunday after the Epiphany kept in November has its own antiphon of the Magnificat.
    const kept = this.office.temporaPath.match(/PentEpi(\d-0)$/);
    const apostle = winnerKey?.startsWith('Sancti/01-25') ? ['Horas/Sancti/06-30', 'Commune/C1'] : [];
    for (const file of [lender, ...apostle, kept && `Horas/Tempora/Epi${kept[1]}`]) if (file && !this.chain.includes(file)) this.chain.push(file);
  }

  /** The season whose texts are said, as the source reckons it; '' in the weeks through the year. */
  private seasonOf(use: 'texts' | 'antiphons' = 'texts'): string {
    const { weekKey, date } = this.office;
    const day = Number(date.slice(8));
    const dow = this.of === 1 ? 0 : this.dow;
    if (weekKey.startsWith('Adv')) return 'Adv';
    if (/^Quad[56]/.test(weekKey)) return 'Quad5';
    if (/^Quad\d/.test(weekKey)) return 'Quad';
    if (/^Pasc6/.test(weekKey) || (/^Pasc5/.test(weekKey) && dow > 3)) return use === 'antiphons' ? 'Pasch' : 'Asc';
    if (/^Pasc[0-5]/.test(weekKey)) return 'Pasch';
    if (/^Pasc7/.test(weekKey)) return use === 'antiphons' ? 'Pasch' : 'Pent';
    if (use === 'antiphons') return '';
    if (weekKey.startsWith('Nat')) return day >= 6 && day < 13 ? 'Epi' : 'Nat';
    return /^Epi[01]/.test(weekKey) && day < 14 ? 'Epi' : '';
  }

  /** True when the office is of the season, not of a saint. */
  private get ofSeason(): boolean {
    return !this.office.winner || this.office.winner.key.startsWith('Tempora/');
  }

  /** The second, penitential scheme of Lauds: Advent's weekdays, Septuagesima to Easter, the September Ember days. */
  private get penitentialLauds(): boolean {
    const { weekKey, winner, date } = this.office;
    // A vigil has it too, but not in Eastertide nor on Christmas Eve.
    if (/vigil/i.test(winner?.title ?? '') && !weekKey.startsWith('Pasc') && !date.endsWith('-12-24')) return this.dow > 0;
    return this.ofSeason && ((weekKey.startsWith('Adv') && this.dow > 0) || weekKey.startsWith('Quad')
      || (date.slice(5, 7) === '09' && /Quatt?uor/i.test(winner?.title ?? '')));
  }

  /** Whether the office says the Sunday psalms: a feast of the I class at the little hours, of the II class at Compline. */
  private get festal(): boolean {
    const { winner, rank, weekKey, date } = this.office;
    if (TRIDUUM.test(weekKey) || date.endsWith('-12-24')) return true;
    return !!winner && this.dow > 0 && rank >= 5 && !/feria|vigil/i.test(`${winner.rankClass} ${/vigil/i.test(winner.title ?? '') ? 'vigil' : ''}`);
  }

  // ── low-level lookups ─────────────────────────────────────────────

  /** First existing section across the source chain + extra paths. */
  private sect(names: string[], extraPaths: string[] = []): SectionText | null {
    for (const path of [...this.chain, ...extraPaths]) {
      for (const name of names) {
        const s = this.section(path, name);
        // Vespers passes over a mark that stands for a text the file lacks.
        if (this.evening && /^!\[.*\(textus deest\)\]$/.test(s?.latin?.trim() ?? '')) continue;
        if (s && (s.latin || s.english)) return this.cond(s);
      }
    }
    return null;
  }

  /** Section of one specific file. */
  private fileSect(path: string, names: string[]): SectionText | null {
    for (const name of names) {
      const s = this.section(path, name);
      if (s && (s.latin || s.english)) return this.cond(s);
    }
    return null;
  }

  /** One stored section. The source keeps some texts under `Name_` and points
   * `Name` at them; the corpus followed that pointer in Latin only. */
  private section(path: string, name: string): SectionText | null {
    const s = this.db.getSection(path, name);
    // Christ the King's file for these rubrics has some hymns in English alone; the Latin is in the file it revises.
    if (s?.english && !s.latin && name.startsWith('Hymnus') && path.endsWith('r')) return { ...s, latin: this.db.getSection(path.slice(0, -1), name)?.latin ?? null };
    if (!s?.latin || s.english) return s;
    const kept = this.db.getSection(path, `${name}_`);
    return kept?.english && kept.latin?.trim() === s.latin.trim() ? { ...s, english: kept.english } : s;
  }

  /** Apply the runtime conditional pass to a section's both languages. English the corpus did not follow a pointer to is read there. */
  private cond(s: SectionText): SectionText {
    const pass = (text: string) =>
      bracketedAlleluias(withoutTuneNames(applyConditionals(withoutOtherOrders(text, this.ctx), this.ctx)), this.eastertide);
    const latin = s.latin && pass(s.latin);
    const english = s.english?.trim() ? s.english : latin && referredEnglish(this.db, s.nodeKey, latin, pass);
    return { ...s, latin, english: english && pass(english) };
  }

  /** True when antiphons, verses and answers take the alleluias of Eastertide. */
  private get eastertide(): boolean {
    return this.office.weekKey.startsWith('Pasc') && !this.ofTheDead;
  }

  /** All Souls' Day. */
  private get ofTheDead(): boolean {
    return ALL_SOULS.test(this.office.winner?.key ?? '');
  }

  /** A text of both languages, changed for Eastertide when it is Eastertide. */
  private paschal<T extends SectionText | null>(s: T, change: (text: string, language: Language) => string): T {
    if (!s || !this.eastertide) return s;
    return { ...s, latin: s.latin && change(s.latin, 'latin'), english: s.english && change(s.english, 'english') };
  }

  private prayer(name: string): SectionText | null {
    const clean = name.replace(/_/g, ' ').trim();
    const bare = clean.replace(/^rubrica\s+/i, '');
    // Pater-marked rubric slots carry the plain Pater noster (their stored
    // text is itself a marker; never recurse into it).
    if (/^pater\b/i.test(bare) && !/ Et$/.test(bare)) return this.fileSect('Psalterium/Common/Prayers', ['Pater noster']);
    // DO section-name conventions the skeleton macros don't spell literally
    // (db-verified): the greeting pair, and the underscored Oratio sections.
    if (/^Alleluia$/i.test(bare)) {
      // Two lines: Alleluia, and what replaces it from Septuagesima to Easter.
      const s = this.fileSect('Psalterium/Common/Prayers', ['Alleluia']);
      const line = (this.hourName === 'Completorium' ? this.office : this.day).weekKey.startsWith('Quad') ? 1 : 0;
      return s && { ...s, latin: s.latin?.split('\n')[line] ?? null, english: s.english?.split('\n')[line] ?? null };
    }
    if (/^Dominus vobiscum$/i.test(bare)) return this.fileSect('Psalterium/Common/Prayers', ['Dominus']);
    const stripOratio = bare.replace(/^oratio\s+/i, '');
    const candidates = [
      name, // literal macro form, e.g. `oratio_Domine` names its section verbatim
      clean, clean.toLowerCase(),
      bare, bare.toLowerCase(),
      stripOratio, stripOratio.toLowerCase(),
      'Oratio ' + stripOratio, 'Oratio ' + stripOratio + '_',
    ].filter(Boolean);
    for (const c of [...new Set(candidates)]) {
      const s =
        this.fileSect('Psalterium/Common/Prayers', [c]) ??
        this.fileSect('Psalterium/Common/Rubricae', [c]);
      if (s) return s;
    }
    return null;
  }

  /** Expand $/&/&psalm() macros and text lines of a skeleton block. */
  private expandBlock(lines: string[], title: string): OfficeEntry[] {
    const la: string[] = [];
    const en: string[] = [];
    const sources: string[] = [];
    for (const [i, raw] of lines.entries()) {
      const line = raw.trim();
      if (!line || line === '_') continue;
      // How Our Father is said stands before the prayer itself, which is said once.
      const how = line.match(/^\$rubrica (Pater .+)$/)?.[1];
      if (how && /^\$Pater/.test(lines[i + 1]?.trim() ?? '')) {
        const direction = this.fileSect('Psalterium/Common/Rubricae', [`${how}_`, how]);
        if (direction) { la.push(direction.latin ?? ''); en.push(direction.english ?? ''); }
        continue;
      }
      const pm = line.match(/^[&$]psalm\((\d+[a-z]?)\)/i);
      if (pm) {
        const p = this.db.getPsalm(pm[1]);
        if (p) {
          la.push(`!Psalmus ${pm[1]}`, p.latin ?? '');
          en.push(`!Psalm ${pm[1]}`, p.english ?? '');
          sources.push(p.nodeKey);
        }
        continue;
      }
      const mac = line.match(/^([&$])\s*([\p{L}\p{N} _.'’()-]+?)\s*$/u);
      if (mac && !line.startsWith('!')) {
        const p = this.prayer(mac[2]);
        if (p) {
          la.push(applyConditionals(p.latin ?? '', this.ctx));
          en.push(applyConditionals(p.english ?? '', this.ctx));
          sources.push(p.nodeKey);
        } else {
          // Unknown engine macro — keep as a rubric marker, never invent text.
          la.push(`![${mac[2].trim()}]`);
          en.push(`![${mac[2].trim()}]`);
        }
        continue;
      }
      if (line.startsWith('#')) continue;
      la.push(line);
      en.push(line);
    }
    const latin = la.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const english = en.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!latin && !english) return [];
    return [{ title, latin: latin || null, english: english || null, source: sources[0] ?? 'Ordinarium' }];
  }

  // ── psalmody ──────────────────────────────────────────────────────

  /** Psalm text for a schema ref like "118(33-48)" / "9(2-11)" / "62". */
  private psalmEntries(ref: string, antLa: string | null, antEn: string | null, sourceAnt?: string): OfficeEntry[] {
    const m = ref.trim().match(/^(\d+[a-z]?)(?:\((.+)\))?$/);
    if (!m) return [];
    const p = this.db.getPsalm(m[1]);
    if (!p) return [];
    let latin = p.latin ?? '';
    let english = p.english ?? '';
    if (m[2]) {
      const range = m[2].match(/^'?(\d+)([a-z]?)'?\s*-\s*'?(\d+)([a-z]?)'?$/);
      if (range) {
        const [a, b] = [Number(range[1]), Number(range[3])];
        const inRange = (text: string) =>
          text
            .split('\n')
            .filter((l) => {
              const v = l.match(/^\d+[a-z]?:(\d+)([a-z]?)/);
              if (!v) return true;
              const n = Number(v[1]);
              // Verse 13 of Psalm 144 is parted between two psalms, 13a and 13b.
              return n >= a && n <= b && !(n === a && v[2] && v[2] < range[2]) && !(n === b && range[4] && v[2] > range[4]);
            })
            .join('\n');
        latin = inRange(latin);
        english = inRange(english);
      }
    }
    const num = Number(m[1]);
    const isCanticle = num >= 210 && num <= 233;
    const title = isCanticle ? `Canticum (${ref})` : `Psalmus ${ref}`;
    const out: OfficeEntry[] = [];
    if (this.eastertide) {
      antLa = antLa && withAlleluia(antLa, 'latin');
      antEn = antEn && withAlleluia(antEn, 'english');
    }
    if (antLa || antEn) {
      out.push({
        title: 'Ant.',
        latin: antLa ? `Ant. ${antLa}` : null,
        english: antEn ? `Ant. ${antEn}` : null,
        source: sourceAnt ?? 'office_psalm_schema',
      });
    }
    // Psalm 94, said among the psalms on the Epiphany, has its antiphon between the verses.
    if (m[1] === '94') {
      if (antLa) latin = latin.replace(/^!\[ant\]\s*$/gm, `Ant. ${antLa}`);
      if (antEn) english = english.replace(/^!\[ant\]\s*$/gm, `Ant. ${antEn}`);
    }
    out.push({ title, latin: latin || null, english: english || null, source: p.nodeKey });
    return out;
  }

  /** Antiphon list from a proper section ("Ant Laudes" etc.), if any. */
  private properAntiphons(names: string[], path?: string): { la: string[]; en: string[]; refs: (string | null)[]; source: string } | null {
    const s = path ? this.fileSect(path, names) : this.sect(names);
    if (!s?.latin) return null;
    const parse = (text: string | null) =>
      (text ?? '')
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('!'));
    const laLines = parse(s.latin);
    const enLines = parse(s.english);
    const la: string[] = [];
    const en: string[] = [];
    const refs: (string | null)[] = [];
    laLines.forEach((l, i) => {
      const [ant, ref] = l.split(';;');
      la.push(ant.trim());
      refs.push(ref?.trim() || null);
      en.push((enLines[i] ?? '').split(';;')[0].trim());
    });
    return la.length ? { la, en, refs, source: s.nodeKey } : null;
  }

  /**
   * The hour's psalmody. Feast antiphons (and proper psalms when the
   * antiphon rows carry `;;ref`) override the psalter schema slot by slot.
   */
  private psalmody(): OfficeEntry[] {
    const dayKey = `Day${this.dow}`;
    const hour = this.hourName;
    const out: OfficeEntry[] = [];

    if (hour === 'Laudes') return this.laudsPsalmody();
    if (hour !== 'Vespera') return this.littleHourPsalmody();

    const schema = this.db.getPsalmSchema(dayKey, hour);
    const properNames = this.evening?.of === 1 ? ['Ant Vespera'] : ['Ant Vespera 3', 'Ant Vespera'];
    let proper = this.properAntiphons(properNames);
    // At Vespers a weekday or a feast of the III class has no antiphons but its
    // own file's, and the Sunday after the Ascension does not take the feast's.
    const lender = proper?.source.replace(/^section:|#.*$/g, '') ?? '';
    if (this.evening && ((this.office.rank < 5 && !(lender === `Horas/${this.office.winner?.key.replace(/r$/, '')}` && lender.startsWith('Horas/Sancti/'))) || (lender === 'Horas/Tempora/Pasc5-4' && this.office.weekKey === 'Pasc6-0'))) proper = null;
    // At Vespers a feast's own antiphons are said with the Sunday's psalms,
    // unless they name others, and the feast may change the fifth. Advent's
    // Sundays keep the Saturday's on the evening before.
    if (this.evening && proper && !this.office.winner?.key.startsWith('Tempora/Adv')) {
      const sunday = proper.refs.some(Boolean) ? [] : this.db.getPsalmSchema('Day0', 'Vespera').map((slot) => slot.ref);
      if (sunday.length) proper.refs = proper.refs.map((_, i) => sunday[i] ?? null);
      proper.refs[4] = fifthPsalm(this.db, this.office.winner?.key ?? '', lender, this.evening.of) ?? proper.refs[4] ?? null;
    }

    // In Eastertide the psalms of a Vespers without antiphons of its own have one Alleluia for all.
    const paschal = this.evening !== null && this.office.season === 'Paschaltide' && !proper;

    schema.forEach((slot, i) => {
      // 1960 drops the bracketed pre-1960 ferial extra (Prime's fourth psalm).
      if (slot.festal) return;
      const antLa = proper?.la[i] ?? (paschal ? (i === 0 ? 'Allelúja, * allelúja, allelúja.' : null) : slot.antiphonLa);
      const antEn = proper?.en[i] ?? (paschal ? (i === 0 ? 'Alleluia, * alleluia, alleluia.' : null) : slot.antiphonEn);
      const ref = proper?.refs[i] ?? slot.ref;
      out.push(...this.psalmEntries(ref, antLa, antEn, proper?.source));
    });
    return out;
  }

  private laudsPsalmody(): OfficeEntry[] {
    const { winner, rank, date, weekKey } = this.office;
    const out: OfficeEntry[] = [];
    let proper = this.properAntiphons(['Ant Laudes']);
    const lender = proper?.source.replace(/^section:|#.*$/g, '') ?? '';
    // A weekday or a feast of the III class has no antiphons but its own file's.
    // The Sunday after the Ascension does not take the feast's.
    if ((rank < 5 && lender !== `Horas/${winner?.key.replace(/r$/, '')}` && lender !== `Horas/${winner?.key}`)
      || (lender === 'Horas/Tempora/Pasc5-4' && /^Pasc6-[06]/.test(weekKey))) proper = null;
    const own = proper !== null;
    // The weekdays before Christmas have antiphons of their own.
    if (!proper && this.dow > 0 && date >= `${date.slice(0, 4)}-12-17` && date <= `${date.slice(0, 4)}-12-23`) {
      proper = this.properAntiphons([`Day${this.dow} Laudes3`], 'Psalterium/Psalmi/Psalmi major');
    }
    const scheme = this.penitentialLauds ? 'Laudes2' : 'Laudes1';
    const sunday = own && !this.penitentialLauds && (this.festal || !this.ofSeason);
    // Where the older books say a long canticle whole, the 1960 books have a part of it:
    // the corpus keeps both, one after the other.
    const slots = this.db.getPsalmSchema(sunday ? 'Day0' : `Day${this.dow}`, scheme).filter((slot) => !slot.festal);
    const for1960 = /^\(sed rubrica 1960\)\s*/;
    const schema = slots.filter((_, i) => !for1960.test(slots[i + 1]?.antiphonLa ?? ''))
      .map((slot) => ({ ...slot, antiphonLa: slot.antiphonLa?.replace(for1960, '') ?? null, antiphonEn: slot.antiphonEn?.replace(for1960, '') ?? null }));
    // In Eastertide the psalms without antiphons of their own have one Alleluia for all.
    const paschal = !proper && weekKey.startsWith('Pasc') ? this.paschalAntiphon() : null;
    schema.forEach((slot, i) => {
      const [la, en, source] = proper ? [proper.la[i] || null, proper.en[i] || null, proper.source]
        : paschal ? (i === 0 ? paschal : [null, null, '']) : [slot.antiphonLa, slot.antiphonEn, undefined];
      out.push(...this.psalmEntries(proper?.refs[i] ?? slot.ref, la, en, source || undefined));
    });
    return out;
  }

  private paschalAntiphon(): [string | null, string | null, string] | null {
    const row = this.properAntiphons(['Pasch'], 'Psalterium/Psalmi/Psalmi minor');
    return row && [row.la[0], row.en[0] || null, row.source];
  }

  /** Prime, Terce, Sext, None and Compline: three psalms under one antiphon. */
  private littleHourPsalmody(): OfficeEntry[] {
    const hour = this.hourName;
    const { winner, rank, weekKey, date } = this.office;
    const day = Number(date.slice(8));
    const compline = hour === 'Completorium';
    // The Sunday's psalms on feasts of the I class; Compline has them from the II class.
    // Compline before a Sunday keeps Saturday's; before a feast it has the feast's.
    const title = winner?.title ?? '';
    const feast = !!winner && (!/dominica/i.test(title) || (compline && /^(?:Pasc7-0|Pent01-0|Nat)/.test(weekKey))) && !/feria|vigil/i.test(`${winner.rankClass} ${/vigil/i.test(title) ? 'vigil' : ''}`);
    const sunday = this.dow === 0 || (compline ? feast && rank >= 5 : this.festal && rank >= 6);
    const schema = this.db.getPsalmSchema(sunday ? 'Day0' : `Day${this.dow}`, hour).filter((slot) => !slot.festal);
    let ant: [string | null, string | null, string | undefined] = [schema[0]?.antiphonLa ?? null, schema[0]?.antiphonEn ?? null, undefined];

    const season = this.seasonOf('antiphons');
    const index = { Prima: 0, Tertia: 1, Sexta: 2, Nona: 4 }[hour as 'Prima'] ?? -1;
    if (season === 'Pasch') ant = this.paschalAntiphon() ?? ant;
    else if (season && this.ofSeason && index >= 0) {
      const name = season !== 'Adv' ? season : day > 16 && day < 24 && this.dow > 0 ? `Adv4${this.dow + 1}` : weekKey.slice(0, 4);
      const row = this.fileSect('Psalterium/Psalmi/Psalmi minor', [name]);
      const line = (text: string | null | undefined) => text?.split('\n')[index]?.replace(/^\d\s*=\s*/, '').trim() || null;
      if (row) ant = [line(row.latin), line(row.english), row.nodeKey];
    }
    if (!compline) {
      const file = this.own.find((path) => this.fileSect(path, [`Ant ${hour}`]));
      const own = (file && this.properAntiphons([`Ant ${hour}`], file)) || (rank >= 6 ? this.lauds(index) : null);
      if (own) ant = [own.la[0], own.en[0] || null, own.source];
    }
    // The last days of Holy Week and the Easter octave have no antiphon at these hours.
    if (/^(?:Quad6-[456]|Pasc0)/.test(weekKey)) ant = [null, null, undefined];

    const refs = schema.map((slot) => slot.ref);
    if (hour === 'Prima' && refs[0] === '117' && (this.penitentialLauds || ((feast || this.festal) && rank >= 6) || /^Pasc[07]-0/.test(weekKey) || winner?.key.startsWith('Tempora/Pent01-0'))) refs[0] = '53';
    if (hour === 'Prima' && /^Pent01-0/.test(weekKey)) refs.push('234');
    return refs.flatMap((ref, i) => this.psalmEntries(ref, i === 0 ? ant[0] : null, i === 0 ? ant[1] : null, ant[2]));
  }

  /** One of the antiphons of Lauds, said again at a little hour of a I-class feast. */
  private lauds(index: number): { la: string[]; en: string[]; source: string } | null {
    const set = this.properAntiphons(['Ant Laudes']);
    return set && set.la.length > 3 && !(set.source.includes('Tempora/Pasc5-4') && this.office.weekKey.startsWith('Pasc6')) ? { la: [set.la[index]], en: [set.en[index]], source: set.source } : null;
  }

  // ── seasonal/special lookups ──────────────────────────────────────

  private special(file: string, names: string[]): SectionText | null {
    return this.fileSect(`Psalterium/Special/${file}`, names);
  }

  /** Chapter, hymn and verse of Lauds and Vespers. */
  private capitulumHymnusVersus(which: 'Laudes' | 'Vespera'): OfficeEntry[] {
    const { weekKey, date } = this.office;
    const season = this.seasonOf();
    const day = this.dow;
    const domFer = this.dow === 0 ? 'Dominica' : 'Feria';
    const lauds = which === 'Laudes';
    const out: OfficeEntry[] = [];

    // The last three days of Holy Week have no chapter or hymn, and a verse at
    // Lauds alone; the Easter octave and All Souls' Day have one verse in their place.
    if (TRIDUUM.test(weekKey) && !lauds) return out;
    if (TRIDUUM.test(weekKey) || EASTER_OCTAVE.test(weekKey) || this.ofTheDead) {
      const verse = EASTER_OCTAVE.test(weekKey) ? this.fileSect('Horas/Tempora/Pasc0-0', ['Versum 2'])
        : this.ofTheDead ? this.fileSect('Commune/C9', [lauds ? 'Versum 2' : 'Versum 1']) : this.sect(['Versum 2']);
      return verse ? [{ title: 'Versus', latin: verse.latin, english: verse.english, source: verse.nodeKey }] : out;
    }

    // Vespers has the chapter of Lauds, unless the office gives its own.
    // Saturday's Vespers through the year have a chapter and verse of their own.
    const saturday = !lauds && this.dow === 6 && (!season || season === 'Epi');
    const cap =
      this.sect([...(this.evening?.of === 1 ? ['Capitulum Vespera 1'] : []), `Capitulum ${which}`, 'Capitulum Laudes']) ??
      (saturday ? this.fileSect('Horas/Tempora/Pent01-0', ['Capitulum Laudes']) : null) ??
      this.special('Major Special', [season ? `${season} ${which}` : '', `${domFer} ${which}`].filter(Boolean));
    if (cap) out.push({ title: 'Capitulum', latin: cap.latin, english: cap.english, source: cap.nodeKey });

    // In winter the Sunday has another hymn at Lauds.
    const winter = lauds && (/^(?:Epi[2-6]|Quadp)/.test(weekKey) || (this.ofSeason && /-1[01]-/.test(date))) ? [`Hymnus Day${day} ${which} hiemalis`] : [];
    const hymn =
      (lauds ? null : this.firstVersesChanged('Vespera')) ??
      this.sect([...(this.evening?.of === 3 ? ['Hymnus Vespera 3'] : []), `Hymnus ${which}`]) ??
      this.special('Major Special', [season ? `Hymnus ${season} ${which}` : '', ...winter, `Hymnus Day${day} ${which}`].filter(Boolean));
    if (hymn) out.push({ title: 'Hymnus', latin: hymn.latin, english: hymn.english, source: hymn.nodeKey });

    const vnum = lauds ? '2' : '3';
    const versus =
      this.sect([`Versum ${this.evening?.of === 1 ? 1 : vnum}`]) ??
      // A feast without a verse for second Vespers repeats that of the first.
      (this.evening?.of === 3 && /^Horas\/Sancti\//.test(this.chain.find((file) => !file.startsWith('Horas/Tempora/')) ?? '') ? this.sect(['Versum 1']) : null) ??
      (saturday ? this.special('Major Special', ['Feria Versum 3 (feria 7)']) : null) ??
      this.special('Major Special', [season ? `${season} Versum ${vnum}` : '', `${domFer} Versum ${vnum}`].filter(Boolean));
    const said = this.paschal(versus, versicleInEastertide);
    if (said) out.push({ title: 'Versus', latin: said.latin, english: said.english, source: said.nodeKey });

    return out;
  }

  /** The 1960 books changed the first verses of the hymn of Confessors, unless the feast has a hymn of its own. */
  private firstVersesChanged(hour: 'Vespera' | 'Matutinum'): SectionText | null {
    if (this.ofSeason) return null;
    const own = this.chain.find((file) => !file.startsWith('Commune/'));
    // The Common the office itself names: 11 January has a Confessor's Common for its Mass alone.
    const borrowed = communeOfFiles(this.db, this.own, false);
    if (borrowed && !borrowed.startsWith('Commune/')) return null;
    if (!this.chain.some((file) => /^Commune\/C[45]/.test(file)) || (own && this.fileSect(own, [`Hymnus ${hour}`, `Hymnus ${hour} 3`]))) return null;
    return this.fileSect('Commune/C4', [`Hymnus1 ${hour}`]);
  }

  /** Gospel canticle with its antiphon. */
  private canticum(name: 'Benedictus' | 'Magnificat' | 'Nunc dimittis'): OfficeEntry[] {
    const out: OfficeEntry[] = [];
    const antNum = name === 'Benedictus' ? '2' : name === 'Magnificat' ? '3' : null;
    if (!antNum) return this.nuncDimittis();
    if (antNum) {
      const domFer = this.dow === 0 ? 'Dominica' : `Feria${this.dow + 1}`;
      // From 17 to 23 December the great antiphons "O" are said at Vespers.
      const [, month, date] = this.day.date.split('-').map(Number);
      const ofAdvent = month === 12 && date >= 17 && date <= 23 && !this.office.winner?.key.startsWith('Sancti/');
      const great = ofAdvent && name === 'Magnificat' ? this.special('Major Special', [`Adv Ant ${date}`])
        : ofAdvent && (date === 21 || date === 23) ? this.special('Major Special', [`Adv Ant ${date}L`]) : null;
      const found =
        great ??
        this.sect([`Ant ${this.evening?.of === 1 ? 1 : antNum}`, ...(this.ofTheDead ? ['Ant 1'] : [])]) ??
        this.special('Major Special', [`${domFer} Ant ${antNum}`, `${this.dow === 0 ? 'Dominica' : 'Feria'} Ant ${antNum}`]);
      // Without a Latin antiphon for second Vespers the source takes the file's `Ant 1`.
      const first = found && !found.latin && this.evening && this.evening.of !== 1 && this.chain[0] ? this.fileSect(this.chain[0], ['Ant 1']) : null;
      const ant = first?.latin && found ? { ...found, latin: first.latin } : found;
      const said = this.paschal(ant && { ...ant, latin: firstLine(ant.latin), english: firstLine(ant.english) }, withAlleluia);
      if (said) {
        out.push({
          title: `Ant. ad ${name}`,
          latin: said.latin ? `Ant. ${said.latin}` : null,
          english: said.english ? `Ant. ${said.english}` : null,
          source: said.nodeKey,
        });
      }
    }
    const psalm = this.db.getPsalm(CANTICLE_PSALM[name]);
    if (psalm) {
      out.push({ title: `Canticum: ${name}`, latin: psalm.latin, english: psalm.english, source: psalm.nodeKey });
    }
    return out;
  }

  /** Compline's canticle. In the Easter octave "This is the day" follows it. */
  private nuncDimittis(): OfficeEntry[] {
    const paschal = EASTER_OCTAVE.test(this.office.weekKey) ? this.fileSect('Horas/Tempora/Pasc0-0', ['Ant 43']) : null;
    const said = paschal ?? this.paschal(this.special('Minor Special', ['Ant 4']), withAlleluia);
    const line = (index: number): OfficeEntry[] => {
      const [latin, english] = [said?.latin, said?.english].map((text) => text?.split('\n')[index]?.trim() || null);
      return latin ? [{ title: 'Ant. ad Nunc dimittis', latin: `Ant. ${latin}`, english: english && `Ant. ${english}`, source: said!.nodeKey }] : [];
    };
    const psalm = this.db.getPsalm(CANTICLE_PSALM['Nunc dimittis']);
    return [
      ...line(0),
      ...(psalm ? [{ title: 'Canticum: Nunc dimittis', latin: psalm.latin, english: psalm.english, source: psalm.nodeKey }] : []),
      ...line(1),
    ];
  }

  /** The day's collect + commemorations. */
  private oratio(): OfficeEntry[] {
    if (this.ofTheDead) return this.prayerOfTheDead();
    if (TRIDUUM.test(this.office.weekKey)) return this.prayerOfTriduum();
    const out: OfficeEntry[] = [];
    const collect = (day: DayInfo, path: string, hour: 1 | 2 | 3) => {
      const row = officeCollect(this.db, day, path, hour);
      return row && this.cond(row);
    };
    const or = collect(this.office, this.office.winner?.key ?? this.office.temporaPath, this.evening?.of ?? 2) ?? this.sect(['Oratio']);
    // St Peter and St Paul are never parted: the prayer of the one brings that of the
    // other, both under one conclusion. It is said once, as the commemoration.
    const both = or?.latin?.includes('\nR. Amen.\n') && /^Sancti\/(?:01-25|02-22|06-30)/.test(this.office.winner?.key ?? '');
    if (or && both) {
      const major = ['Laudes', 'Vespera'].includes(this.hourName);
      const first = (text: string | null) => text && (major ? text.split(/\nr\. /)[0] : text.replace(/(\nR\. Amen\.)\n[\s\S]*$/, '$1'));
      or.latin = first(or.latin);
      or.english = first(or.english);
    }
    if (or) out.push({ title: 'Oratio', latin: this.greeted(or.latin, 'latin'), english: this.greeted(or.english, 'english'), source: or.nodeKey });
    // 1960: commemorations attach to Lauds and Vespers only (D18).
    if (!['Laudes', 'Vespera'].includes(this.hourName)) return out;
    const commemorations = this.evening?.commemorations
      ?? this.day.commemorations.map((office) => ({ office, day: this.day, of: 2 as const }));
    // Vespers keeps the other of the two Apostles as Lauds does.
    const apostle = both && this.evening
      ? this.office.commemorations.filter(({ key }) => key.includes('#Commemoratio') && !commemorations.some(({ office }) => office.key === key))
        .map((office) => ({ office, day: this.office, of: this.of })) : [];
    const said = [...apostle, ...commemorations].slice(0, 3).flatMap(({ office, day, of }) => {
      const co = collect(day, office.key, of);
      return co ? [{ office, day, of, co }] : [];
    });
    // Commemorations are said under one conclusion, that of the last.
    const open = (text: string | null) => text && text.replace(/\nr\. [^\n]*(?:\n_)?\nR\. Amen\.?\s*$/, '');
    said.forEach(({ office, day, of, co: row }, i) => {
      // Two prayers in one section (23 July) are for two hours; the first is said, with its own end.
      const two = /\nR\. Amen\.\n(?=[rv]\. )/.test(row.latin ?? '') || /\nR\. Amen\.\n(?=[rv]\. )/.test(row.english ?? '');
      const first = (text: string | null) => (two && text ? text.replace(/(\nR\. Amen\.)\n[\s\S]*$/, '$1') : text);
      const whole = { ...row, latin: first(row.latin), english: first(row.english) };
      // The two Apostles share one conclusion of their own, before any other commemoration.
      const apostles = both && office.key.includes('#Commemoratio');
      const co = i < said.length - 1 && !apostles ? { ...whole, latin: open(whole.latin), english: open(whole.english) } : whole;
      const { antiphon, versum } = this.versesOfCommemoration(office.key, day, of);
      const text = (language: Language) => {
        const prayer = co[language];
        const before = [antiphon?.[language] && `Ant. ${antiphon[language]}`, versum?.[language], antiphon && this.prayer('Oremus')?.[language]];
        return prayer && [...before, prayer].filter(Boolean).join('\n');
      };
      out.push({ title: `Commemoratio: ${office.title ?? office.key}`, latin: text('latin'), english: text('english'), source: co.nodeKey });
    });
    return out;
  }

  /**
   * The greeting and "Let us pray" stand before the day's prayer at every hour. After
   * the weekday intercessions, which end with the greeting, the source leaves it out.
   */
  private greeted(prayer: string | null, language: Language): string | null {
    if (!prayer) return prayer;
    const greeting = (this.prayer('Dominus vobiscum')?.[language] ?? '').trimEnd().split('\n');
    const said = this.preces().length ? greeting.filter((line) => line.startsWith('/:')) : greeting.filter((line) => !line.startsWith('/:'));
    return [...said, this.prayer('Oremus')?.[language], prayer.replace(/^v\. (?:Orémus|Let us pray)\.\n/, '').replace(/^(?![vVrR]\. |[!/(])/, 'v. ')].filter(Boolean).join('\n');
  }

  /** In the last days of Holy Week "Christ became obedient" and Our Father come before the prayer, and its end is said silently. */
  private prayerOfTriduum(): OfficeEntry[] {
    const { weekKey, temporaPath, winner } = this.office;
    const evening = weekKey === 'Quad6-6' && this.hourName === 'Vespera';
    const whole = weekKey === 'Quad6-6' && !evening && this.hourName !== 'Matutinum' ? this.fileSect('Horas/Tempora/Quad6-6r', ['Oratio 2']) : null;
    if (whole) return [{ title: 'Oratio', latin: whole.latin, english: whole.english, source: whole.nodeKey }];
    const row = officeCollect(this.db, this.office, winner?.key ?? temporaPath, 2);
    const collect = row && this.cond(row);
    if (!collect) return [];
    // Compline of the same day holds the opening, and the words that go before the silent end.
    const compline = this.fileSect(`Horas/Tempora/${weekKey}`, ['Special Completorium']);
    const text = (language: Language) => {
      const day = compline?.[language]?.replace(/\r/g, '') ?? '';
      const opening = day.match(language === 'latin' ? /^v\. Christus factus est[\s\S]*?^!Aliquantulum altius$/m : /^v\. Christ became obedient[\s\S]*?^!lower voice$/m)?.[0];
      const silent = language === 'latin' ? '/:Et sub silentio concluditur:/' : '/:Finish silently:/';
      const prayer = collect[language]?.trim();
      return prayer ? [evening || this.hourName === 'Matutinum' ? null : opening, prayer.replace(/\nr\. /, `\n${silent}\nr. `)].filter(Boolean).join('\n') : null;
    };
    return [{ title: 'Oratio', latin: text('latin'), english: text('english'), source: collect.nodeKey }];
  }

  /** How Lauds and Vespers end where the day has an ending of its own; null on every other day. */
  private ownConclusion(): OfficeEntry[] | null {
    const { weekKey } = this.office;
    if (this.hourName !== 'Laudes' && this.hourName !== 'Vespera' && !(this.ofTheDead && this.hourName === 'Matutinum')) return null;
    if (this.ofTheDead) {
      const end = this.fileSect('Commune/C9', ['Conclusio']);
      return end && [{ title: 'Conclusio', latin: end.latin, english: end.english, source: end.nodeKey }];
    }
    const rows = (names: string[]): SectionText[] => names.map((name) => this.prayer(name)).filter((row): row is SectionText => !!row);
    const join = (parts: SectionText[], source: string): OfficeEntry => ({
      title: 'Conclusio', source,
      latin: parts.map((row) => row.latin).filter(Boolean).join('\n'),
      english: parts.map((row) => row.english).filter(Boolean).join('\n') || null,
    });
    // Two alleluias are added in the Easter octave, and on the eve of Septuagesima as they are laid aside.
    if (EASTER_OCTAVE.test(weekKey) || (this.of === 1 && weekKey === 'Quadp1-0')) {
      const parts = rows(['Dominus vobiscum', 'Benedicamus Domino1', 'Fidelium animae']);
      if (!this.saysLitany) return [join(parts, 'Psalterium/Common/Prayers')];
    }
    if (!this.saysLitany) return null;
    const litany = this.fileSect('Psalterium/Special/Preces', ['Litania']);
    if (!litany?.latin) return null;
    const greeting = this.prayer('Domine exaudi');
    const words = (this.prayer('Dominus vobiscum')?.english ?? '').split('\n').filter((line) => !/^\/:/.test(line)).slice(-2).join('\n');
    // The greeting stands twice in the litany, as a name.
    const said = (text: string | null, instead: string | null | undefined) => text && text.replace(/^&Dominus_vobiscum1$\n?/gm, '').replace(/^&Dominus_vobiscum$/gm, instead ?? '');
    const benedicamus = EASTER_OCTAVE.test(weekKey) ? 'Benedicamus Domino1' : 'Benedicamus Domino';
    return [
      join(rows(['Dominus vobiscum', benedicamus]), 'Psalterium/Common/Prayers'),
      { title: 'Litaniæ Sanctorum', latin: said(litany.latin, greeting?.latin), english: said(litany.english, words), source: litany.nodeKey },
    ];
  }

  /**
   * The Greater Litanies end Lauds on 25 April, or on the Tuesday when that is Easter Day
   * or its Monday; the source keeps those of the Rogation days when they fall in April.
   */
  private get saysLitany(): boolean {
    if (this.hourName !== 'Laudes') return false;
    const { date, weekKey } = this.office;
    const easter = EASTER_OCTAVE.test(weekKey);
    if (/^Pasc5-[123]/.test(weekKey) && date.slice(5, 7) === '04') return true;
    if (date.endsWith('-04-25')) return !easter || this.dow > 1;
    return /-04-2[67]$/.test(date) && easter && this.dow === 2;
  }

  /** The antiphon and verse of a commemoration, with the season's where the office has none. */
  private versesOfCommemoration(key: string, day: DayInfo, of: 1 | 2 | 3) {
    const { antiphon, versum } = commemorationVerses(this.db, day, key, of);
    const [, month, date] = this.day.date.split('-').map(Number);
    const great = key.startsWith('Tempora/') && month === 12
      && (this.hourName === 'Vespera' ? date >= 17 && date <= 23 : date === 21 || date === 23)
      ? this.special('Major Special', [`Adv Ant ${date}${this.hourName === 'Laudes' ? 'L' : ''}`]) : null;
    const said = great ?? antiphon;
    if (!said) return { antiphon: null, versum: null };
    const season = seasonToken(this.office.weekKey);
    // First Vespers have the verse of the second; through the year Saturday evening has its own.
    const number = of === 2 ? 2 : 3;
    const saturday = this.hourName === 'Vespera' && this.dow === 6 ? 'Feria Versum 3 (feria 7)' : '';
    const verse = versum ?? this.special('Major Special', [season ? `${season} Versum ${number}` : '', saturday, `${this.dow === 0 ? 'Dominica' : 'Feria'} Versum ${number}`].filter(Boolean));
    return {
      antiphon: this.paschal({ ...said, latin: said.latin?.replace(/\s*\*\s*/, ' ') ?? null, english: said.english?.replace(/\s*\*\s*/, ' ') ?? null }, withAlleluia),
      versum: this.paschal(verse, versicleInEastertide),
    };
  }

  /**
   * The weekday intercessions of Lauds and Vespers: on the Wednesdays and Fridays
   * of Advent and Lent and on Ember days, when the office is of the season.
   */
  private preces(): OfficeEntry[] {
    const { winner, weekKey } = this.office;
    const name = `Preces feriales ${this.hourName}`;
    const ember = /Quat+uor Temporum/i.test(winner?.title ?? '') || (/^(?:Adv3|Quad1)-/.test(weekKey) && [3, 5, 6].includes(this.dow));
    const season = /^(?:Adv|Quad[1-6]|Quadp3)/.test(weekKey) && [3, 5].includes(this.dow);
    if (!winner || !winner.key.startsWith('Tempora/') || weekKey.startsWith('Pasc') || !(season || ember)) return [];
    if (this.hourName === 'Vespera' && this.dow === 6) return [];
    const opening = this.special('Major Special', [name]);
    const verses = this.fileSect('Psalterium/Special/Preces', [name]) ;
    const close = this.prayer('Domine exaudi');
    if (!opening?.latin || !verses?.latin) return [];
    // The corpus marks where the verses stand; the source keeps them in one place for all hours.
    const latin = [opening.latin.replace(/\n!\[[\s\S]*$/, ''), verses.latin.trim(), close?.latin].filter(Boolean).join('\n');
    // The verses are the same at both hours, and only those of Lauds are in English in the source.
    const lauds = this.fileSect('Psalterium/Special/Preces', ['Preces feriales Laudes']);
    const greeting = this.prayer('Dominus vobiscum')?.english?.split('\n').filter((line) => !/^\/:/.test(line)).slice(-2).join('\n');
    const english = [this.prayer('Kyrie')?.english, this.prayer('Pater noster Et')?.english, lauds?.english?.trim(), greeting].filter(Boolean).join('\n');
    return [{ title: 'Preces feriales', latin, english: english || null, source: verses.nodeKey }];
  }

  /** Seasonal final antiphon of Our Lady (Compline; Lauds when leaving choir). */
  private marianAntiphon(): OfficeEntry[] {
    const { weekKey } = this.office;
    const day = this.day.date.slice(5);
    const compline = this.hourName === 'Completorium';
    const name = weekKey.startsWith('Adv') ? 'Advent'
      : weekKey.startsWith('Nat') || day.startsWith('01-') || day === '02-01' || (day === '02-02' && !compline) ? 'Nativiti'
        : weekKey.startsWith('Pasc') ? 'Paschalis'
          : /^0[23]-/.test(day) || weekKey.startsWith('Quad') ? 'Quadragesimae' : 'Postpentecost';
    const s = this.fileSect('Psalterium/Mariaant', [name]);
    if (!s) return [];
    // The second line of the row is the monks'; the Roman office answers "Amen" alone.
    const row = compline ? this.prayer('Divinum auxilium') : null;
    const roman = (text: string | null) => text && `V. ${text.split('\n')[0]}\nR. Amen.`;
    const help = row && { ...row, latin: roman(row.latin), english: roman(row.english) };
    return [
      { title: 'Antiphona finalis B.M.V.', latin: s.latin, english: s.english, source: s.nodeKey },
      ...(help ? [{ title: 'Divinum auxilium', latin: help.latin, english: help.english, source: help.nodeKey }] : []),
    ];
  }

  /** Matins is put together in its own module, as in the source. */
  private get matins(): Matins {
    return this.builtMatins ??= new Matins({
      db: this.db,
      // A Sunday after the Epiphany kept in November has its own homily and lessons.
      own: [...this.own, `Horas/${this.office.winner?.key.replace('Tempora/PentEpi', 'Tempora/Epi')}`].filter((file, i, all) => all.indexOf(file) === i && this.db.hasFile(file)),
      dow: this.dow,
      eastertide: this.eastertide,
      penitentialLauds: this.penitentialLauds,
      read: (files, section) => this.readFrom(files, section),
      prayer: (name) => this.prayer(name),
      psalm: (ref, la, en, source) => this.psalmEntries(ref, la, en, source),
    }, this.day);
  }

  /** A section of the first of these files that has it; a mark for a missing text sends the search on to the file it names. */
  private readFrom(files: string[], name: string): SectionText | null {
    for (const file of files) {
      const s = this.section(file, name);
      if (!s || !(s.latin || s.english)) continue;
      const row = /^!\[.*\(textus deest\)\]\s*$/.test(s.latin ?? '') ? sectionFrom(this.db, [file], name) : s;
      if (row?.latin) return this.cond(row);
    }
    return null;
  }

  /** Chapter, short responsory and verse of the little hours and Compline. */
  private minorCapitulum(): OfficeEntry[] {
    const { weekKey } = this.office;
    if (EASTER_OCTAVE.test(weekKey)) return this.hourName === 'Completorium' ? [] : this.capitulumHymnusVersus('Laudes');
    const [cap, resp, versum] = this.hourName === 'Prima' ? this.primeChapter()
      : this.hourName === 'Completorium' ? ['Completorium', 'Responsory Completorium', 'Versum 4'].map((name) => this.special('Minor Special', [name]))
        : this.littleChapter();
    const out: OfficeEntry[] = [];
    if (cap) out.push({ title: 'Capitulum', latin: cap.latin, english: cap.english, source: cap.nodeKey });
    const answer = resp && this.paschal(this.shortGloria(resp), responsoryInEastertide);
    if (answer) out.push({ title: 'Responsorium breve', latin: answer.latin, english: answer.english, source: answer.nodeKey });
    const verse = this.paschal(versum, versicleInEastertide);
    if (verse) out.push({ title: 'Versus', latin: verse.latin, english: verse.english, source: verse.nodeKey });
    return out;
  }

  /** A responsory has the first half of the Gloria alone; the corpus wrote out the whole. */
  private shortGloria(s: SectionText): SectionText {
    const gloria = this.fileSect('Psalterium/Common/Prayers', ['Gloria1']);
    // From Passion Sunday to Easter the season's responsories are said without it.
    const none = this.ofSeason && /^Quad[56]/.test(this.office.weekKey);
    const half = (text: string | null, short: string | null | undefined, whole: RegExp) => text && short ? text.replace(whole, none ? '' : short.trim()).replace(/\n{2,}/g, '\n') : text;
    return {
      ...s,
      latin: half(s.latin, gloria?.latin, /^(?:V\. |&)Gl[oó]ria(?: Patri.*(?:\nR\. Sicut erat.*)?|1?)$/m),
      english: half(s.english, gloria?.english, /^(?:V\. Glory be to the Father.*(?:\nR\. As it was.*)?|&Gloria1?)$/m),
    };
  }

  /** "Thanks be to God" after a chapter that the corpus wrote without it. */
  private withThanks(s: SectionText | null): SectionText | null {
    const thanks = this.prayer('Deo gratias');
    const said = (text: string | null, line: string | null | undefined) => text && line && !text.includes(line.trim()) ? `${text.trimEnd()}\n${line.trim()}` : text;
    return s && { ...s, latin: said(s.latin, thanks?.latin), english: said(s.english, thanks?.english) };
  }

  /** Prime's chapter is the same all year; the verse of its responsory follows the season or the feast. */
  private primeChapter(): (SectionText | null)[] {
    const { winner, date } = this.office;
    const keys = [winner?.key ?? '', ...this.chain.filter((file) => file.startsWith('Commune/'))];
    const eighth = date.slice(5) >= '12-09' && date.slice(5) <= '12-15' && date.slice(5) !== '12-12';
    const kept = keys.some((key) => VERSE_OF_CHRISTMAS.test(key)) ? 'Nat' : keys.some((key) => VERSE_OF_EPIPHANY.test(key)) ? 'Epi' : '';
    const season = eighth ? 'Adv' : kept || this.seasonOf();
    const file = this.own.find((path) => this.fileSect(path, ['Versum Prima']));
    const own = file ? this.fileSect(file, ['Versum Prima']) : null;
    const verse = own ?? (season ? this.special('Prima Special', [`Responsory ${season}`]) : null);
    const resp = this.special('Prima Special', ['Responsory']);
    const third = (text: string | null, line: string | null | undefined) =>
      text && line ? text.split('\n').map((row, i) => (i === 2 ? `V. ${line.trim().replace(/^V\. /, '')}` : row)).join('\n') : text;
    return [
      this.withThanks(this.special('Prima Special', ['Dominica'])),
      resp && { ...resp, latin: third(resp.latin, verse?.latin), english: third(resp.english, verse?.english) },
      this.special('Prima Special', ['Versum']),
    ];
  }

  /** Terce, Sext and None: the office's own, else its Common's, else the season's. */
  private littleChapter(): (SectionText | null)[] {
    const hour = this.hourName as 'Tertia' | 'Sexta' | 'Nona';
    const when = [this.seasonOf(), this.dow === 0 ? 'Dominica' : 'Feria'].filter(Boolean);
    const cap = this.sect([hour === 'Tertia' ? 'Capitulum Laudes' : `Capitulum ${hour}`]) ?? this.special('Minor Special', when.map((name) => `${name} ${hour}`));
    // A Common's verses at these hours are those of its nocturns and of Lauds.
    const lent = { Tertia: 'Nocturn 2 Versum', Sexta: 'Nocturn 3 Versum', Nona: 'Versum 2' }[hour];
    const resp = this.sect([`Responsory Breve ${hour}`]);
    let versum: SectionText | null = null;
    for (const file of this.chain) versum ??= this.fileSect(file, [`Versum ${hour}`, ...(file.startsWith('Commune/') ? [lent] : [])]);
    if (resp || versum) return [cap, resp, versum];
    return [cap, this.special('Minor Special', when.map((name) => `Responsory breve ${name} ${hour}`)), this.special('Minor Special', when.map((name) => `Versum ${name} ${hour}`))];
  }

  private minorHymn(): OfficeEntry[] {
    if (EASTER_OCTAVE.test(this.office.weekKey)) return [];
    const hour = this.hourName;
    const pentecost = hour === 'Tertia' && this.office.weekKey.startsWith('Pasc7') ? ['Hymnus Pasc7 Tertia'] : [];
    const hymn = this.special(hour === 'Prima' ? 'Prima Special' : 'Minor Special', [...pentecost, `Hymnus ${hour}`]);
    return hymn ? [{ title: 'Hymnus', latin: hymn.latin, english: hymn.english, source: hymn.nodeKey }] : [];
  }

  /** The short lesson: Compline's is one all year, Prime's is the season's. */
  private shortLesson(): OfficeEntry[] {
    const lesson = this.hourName === 'Completorium' ? this.special('Minor Special', ['Lectio Completorium'])
      : this.special('Prima Special', [this.seasonOf(), 'Per Annum'].filter(Boolean));
    if (!lesson) return [];
    // Prime's lesson has a blessing before it and an answer after it; Compline's row holds its own.
    const [before, after] = this.hourName === 'Prima' ? [this.prayer('benedictio Prima'), this.prayer('Tu autem_')] : [null, null];
    const join = (language: Language) => [before, lesson, after].map((s) => s?.[language]?.trim()).filter(Boolean).join('\n');
    return [{ title: 'Lectio brevis', latin: join('latin'), english: join('english') || null, source: lesson.nodeKey }];
  }

  /** Parts of the Ordinary that the office of the day leaves out. */
  private leavesOut(heading: string): boolean {
    if (this.hourName === 'Laudes' && /^Capitulum/.test(heading)) return false;
    if (TRIDUUM.test(this.office.weekKey)) return OMITTED_IN_TRIDUUM.test(heading);
    if (this.hourName === 'Matutinum' && this.matins.omits(heading)) return true;
    return this.ofTheDead && /^(?:Incipit|Hymnus|Lectio|Preces)/.test(heading);
  }

  // ── the walk ──────────────────────────────────────────────────────

  /** The prayer in the office of the dead: Our Father, its verses and the collect. */
  private prayerOfTheDead(name = 'Oratio mortuorum'): OfficeEntry[] {
    const row = this.fileSect('Horas/Sancti/11-02', [name]);
    if (!row?.latin) return [];
    if (this.hourName === 'Matutinum') {
      // Matins has the prayer alone, without Our Father and the verses.
      const alone = this.fileSect('Commune/C9', ['Oratio_Fid']);
      return alone ? [{ title: 'Oratio', latin: this.greeted(alone.latin, 'latin'), english: this.greeted(alone.english, 'english'), source: alone.nodeKey }] : [];
    }
    const verses = ['Aportainferi', 'Requiescant'].map((key) => this.prayer(key));
    const last = this.prayer('Domine exaudi') ?? this.prayer('Dominus');
    const said = (language: Language) => [...verses, last].map((s) => {
      const text = s?.[language];
      return s === last ? text?.split('\n').filter((line) => !/^\/:/.test(line)).slice(-2).join('\n') : text;
    });
    // The corpus marks where these verses stand; the source keeps them among the common prayers.
    const missing = /(?:!\[[^\n]*\(textus deest\)\]\n)+(?:&Dominus_vobiscum\d?\n)?/;
    const latin = row.latin.replace(/\n_?\n?!Ps \d+\n/, '\n').replace(missing, `${said('latin').join('\n')}\n`);
    const collect = row.english ?? this.fileSect('Commune/C9', ['Oratio_Fid'])?.english;
    const english = collect && [this.prayer('Pater noster')?.english, ...said('english'), collect.replace(missing, '').replace(/^_\n/, '')].join('\n');
    return [{ title: 'Oratio', latin, english: english || null, source: row.nodeKey }];
  }

  /** Hours that have an order of their own: All Souls' Day, and Compline in the last days of Holy Week. */
  private specialHour(): OfficeEntry[] | null {
    if (this.hourName === 'Matutinum' || !(this.ofTheDead || TRIDUUM.test(this.office.weekKey))) return null;
    const file = this.own.find((path) => this.fileSect(path, [`Special ${this.hourName}`]));
    const row = file ? this.fileSect(file, [`Special ${this.hourName}`]) : null;
    if (!row?.latin) return null;
    const parts = (text: string | null) => (text ?? '').split(/\n\s*\n/).map((part) => part.replace(/^_\n|\n_$/g, '').trim()).filter(Boolean);
    const english = parts(row.english);
    const heading = (title: string): OfficeEntry => ({ title, latin: null, english: null, source: 'Ordinarium', rubric: true });
    const out: OfficeEntry[] = [heading('Psalmi')];
    parts(row.latin).forEach((latin, i) => {
      const psalm = latin.match(/^!Ps (\d+)/)?.[1] ?? latin.match(/^&psalm\(([\d,]+)\)/)?.[1].replace(/^(\d+),(\d+),(\d+)$/, '$1($2-$3)');
      const special = latin.match(/^&special\('([^']+)'/)?.[1];
      if (psalm === CANTICLE_PSALM['Nunc dimittis']) out.push(...this.psalmEntries(psalm, null, null).map((entry) => ({ ...entry, title: 'Canticum: Nunc dimittis' })));
      else if (psalm) out.push(...this.psalmEntries(psalm, null, null));
      else if (special?.startsWith('Oratio')) out.push(heading('Oratio'), ...this.prayerOfTheDead(special));
      else if (special === 'Conclusio') {
        const end = this.fileSect('Commune/C9', ['Conclusio']);
        if (end) out.push(heading('Conclusio'), { title: 'Conclusio', latin: end.latin, english: end.english, source: end.nodeKey });
      } else if (!special || latin.includes('\n')) {
        // The Martyrology is not among the corpus's texts; what follows it is.
        const said = (text: string | undefined) => text?.replace(/^&special[^\n]*\n/, '').replace(/^(?:![^\n]*\n)?_\n/, '') || null;
        const title = /Conf[ií]teor/.test(latin) ? 'Confiteor' : this.hourName === 'Prima' ? 'De Officio Capituli' : 'Oratio';
        if (title !== 'Confiteor') out.push(heading(title));
        out.push({ title, latin: said(latin), english: said(english[i]), source: row.nodeKey });
      }
    });
    return out;
  }

  build(): OfficeEntry[] {
    const special = this.specialHour();
    if (special) return special.map((e) => ({ ...e, latin: e.latin && scrubMacros(e.latin), english: e.english && scrubMacros(e.english) }));
    const skeleton = this.db.getSkeleton(HOUR_FILE[this.hourId] ?? 'Laudes');
    if (!skeleton.length) return [];
    const lines = applyConditionals(skeleton.join('\n'), this.ctx).split('\n');

    // Group into #Heading blocks.
    const blocks: { heading: string; lines: string[] }[] = [];
    let current = { heading: '', lines: [] as string[] };
    for (const line of lines) {
      const h = line.match(/^#\s*(.+?)\s*$/);
      if (h) {
        blocks.push(current);
        current = { heading: h[1], lines: [] };
      } else {
        current.lines.push(line);
      }
    }
    blocks.push(current);

    const out: OfficeEntry[] = [];
    const seenHeadings = new Set<string>();
    for (const b of blocks) {
      if (!b.heading) {
        out.push(...this.expandBlock(b.lines, 'Ordinarium'));
        continue;
      }
      // Conditional processing may leave duplicate alternative headings
      // (e.g. "#Capitulum Hymnus Versus" twice) — take the first realized.
      const norm = b.heading.replace(/\s+/g, ' ');
      if (seenHeadings.has(norm)) continue;
      seenHeadings.add(norm);
      if (this.leavesOut(norm)) continue;

      out.push({ title: b.heading, latin: null, english: null, source: 'Ordinarium', rubric: true });
      const prayerOfDay = /^Oratio/.test(b.heading) && TRIDUUM.test(this.office.weekKey);
      // Compline's lesson comes before the confession that stands under the same heading.
      const lesson = /^Lectio brevis/.test(b.heading) ? this.shortLesson() : [];
      out.push(...lesson);
      const conclusion = /^Conclusio/.test(b.heading) ? this.ownConclusion() : null;
      if (conclusion) out.push(...conclusion);
      else if (!prayerOfDay) out.push(...this.expandBlock(b.lines, lesson.length ? 'Confiteor' : b.heading));

      if (/^Invitatorium/.test(b.heading)) out.push(...this.matins.invitatory());
      else if (/^Hymnus$/.test(b.heading) && this.hourName === 'Matutinum') out.push(...this.matins.hymn(this.firstVersesChanged('Matutinum')));
      else if (/^Hymnus$/.test(b.heading)) out.push(...this.minorHymn());
      else if (/^Psalmi cum lectionibus/.test(b.heading)) out.push(...this.matins.psalmody());
      else if (/^Psalmi/.test(b.heading)) {
        out.push(...this.psalmody());
      }
      else if (/^Capitulum.*(Hymnus|Responsorium)/.test(b.heading) && (this.hourName === 'Laudes' || this.hourName === 'Vespera'))
        out.push(...this.capitulumHymnusVersus(this.hourName as 'Laudes' | 'Vespera'));
      else if (/^Capitulum/.test(b.heading)) out.push(...this.minorCapitulum());
      else if (/^Canticum: Benedictus/.test(b.heading)) out.push(...this.canticum('Benedictus'));
      else if (/^Canticum: Magnificat/.test(b.heading)) out.push(...this.canticum('Magnificat'));
      else if (/^Canticum: Nunc dimittis/.test(b.heading)) out.push(...this.canticum('Nunc dimittis'));
      // Prime and Compline have one prayer all year, but the day's in the last days of Holy Week.
      else if (/^Oratio/.test(b.heading)) {
        if (!/^(?:Prima|Completorium)$/.test(this.hourName) || TRIDUUM.test(this.office.weekKey)) out.push(...this.oratio());
      }
      else if (/^Preces Feriales/.test(b.heading)) out.push(...this.preces());
      else if (/^Antiphona finalis/.test(b.heading)) out.push(...this.marianAntiphon());
      else if (/^Martyrologium/.test(b.heading)) {
        const close = this.prayer('Pretiosa');
        if (close) out.push({ title: 'Pretiosa', latin: close.latin, english: close.english, source: close.nodeKey });
      }
    }
    // Drop consecutive rubric headers with no realized content beneath them,
    // then scrub residual engine markers (D6/D10).
    return out
      .filter((e, i) => !(e.rubric && (i + 1 >= out.length || out[i + 1]?.rubric)))
      .map((e) => ({
        ...e,
        latin: e.latin != null ? scrubMacros(e.latin) : e.latin,
        english: e.english != null ? scrubMacros(e.english) : e.english,
      }))
      .filter(
        (e) =>
          !e.rubric || (e.latin ?? '') !== '' || (e.english ?? '') !== '' || /^Nocturnus/.test(e.title),
      );
  }

}

/** §7.5 signature. */
export function buildHour(db: CorpusDb, day: DayInfo, hourId: string, opts: OfficeOpts = { rubricSet: '1960' }): OfficeEntry[] {
  return new OfficeEngine(db, day, hourId, opts).build()
    .map((entry) => ({ ...entry, latin: typeset(entry.latin), english: typeset(entry.english) }));
}

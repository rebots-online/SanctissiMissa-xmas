/**
 * Matins as Divinum Officium's own programs put it together for the 1960 rubrics
 * (specmatins.pl; DOCS/ARCHITECTURE.md §7.5): the invitatory, the hymn, one nocturn
 * or three, the blessings, and where each lesson and responsory is read from.
 *
 * What the source reckons for each office (its Common, its rank, and which of its
 * rules bear on Matins) is a closed table made from the source's programs,
 * `matinsDays.json` (scripts/build-matins-days.mjs). Every text is the corpus's own.
 */
import type { CorpusDb } from '../data/corpusDb.ts';
import type { DayInfo, SectionText } from '../data/types.ts';
import { communeOfFiles, officeFiles, withName } from '../data/sourceResolver.ts';
import { versicleInEastertide, withAlleluia, type Language } from '../text/paschalAlleluia.ts';
import type { OfficeEntry } from './engine.ts';
import table from '../data/matinsDays.json' with { type: 'json' };

/** What Matins needs of the engine that builds the hour. */
export interface MatinsHost {
  db: CorpusDb;
  /** The day's own files, the most specific first. */
  own: string[];
  dow: number;
  eastertide: boolean;
  penitentialLauds: boolean;
  /** The first of these files that has the section, with the day's conditions settled. */
  read(files: string[], section: string): SectionText | null;
  prayer(name: string): SectionText | null;
  psalm(ref: string, antiphonLa: string | null, antiphonEn: string | null, source: string): OfficeEntry[];
}

type Kind = 0 | 1 | 2 | 3 | 4;
/** The source's `gettype1960`: which kind of three-lesson office it is, or one of nine lessons. */
const NINE: Kind = 0;
const FERIAL: Kind = 1;
const SUNDAY: Kind = 2;
const SAINT: Kind = 3;

const PSALTER = 'Psalterium/Psalmi/Psalmi matutinum';
const SPECIAL = 'Psalterium/Special/Matutinum Special';
const BLESSINGS = 'Psalterium/Benedictions';
/** From Septuagesima to Easter no alleluia is said. */
const LAID_ASIDE = /[,.]?\s*all?el[uú][ij]a/gi;
const GOSPEL = /!(?:Matt|Marc|Luc|Joannes)/;

type Both = Pick<SectionText, 'latin' | 'english' | 'nodeKey'>;
/** One line of a psalm scheme: an antiphon with its psalms, or a verse or answer. */
interface Row { la: string; en: string; refs: string; source: string }

const each = (s: Both, change: (text: string, language: Language) => string): Both =>
  ({ ...s, latin: s.latin && change(s.latin, 'latin'), english: s.english && change(s.english, 'english') });
const linesOf = (text: string | null | undefined): string[] => (text ?? '').replace(/[ \t]*~[ \t]*\n/g, ' ').trimEnd().split('\n').filter((line) => line.trim());
const joined = (a: Both | null, b: Both | null): Both | null => {
  if (!a || !b) return a ?? b;
  const both = (x: string | null, y: string | null) => (x && y ? `${x.trimEnd()}\n${y}` : x);
  return { ...a, latin: both(a.latin, b.latin), english: both(a.english, b.english) };
};

export class Matins {
  private host: MatinsHost;
  private day: DayInfo;
  private winner: string;
  private week: string;
  private title: string;
  private rank: number;
  private kind: Kind;
  private rule: string;
  private exact: boolean;
  private common: string | null;
  private commonFiles: string[];
  /** The Scripture of the day in its own course. */
  private scripture: string[];
  private nine: boolean;

  constructor(host: MatinsHost, day: DayInfo) {
    this.host = host;
    this.day = day;
    this.winner = day.winner?.key ?? '';
    this.week = day.weekKey;
    this.title = day.winner?.title ?? '';
    const known = (table as unknown as Record<string, [string, string, number, Kind, string]>)[this.winner.replace('Tempora/PentEpi', 'Tempora/Epi')];
    const [common, how, rank, kind, rule] = known ?? ['', '', day.rank, FERIAL, ''];
    this.rank = rank;
    this.kind = kind;
    this.rule = rule;
    this.exact = how === 'ex';
    this.common = common && this.fileOfCommon(common);
    this.commonFiles = this.common ? officeFiles(host.db, this.common, day.date) : [];
    const course = [/-0$/.test(day.temporaPath) && host.dow ? '' : `Horas/${day.temporaPath}`, `Horas/Tempora/${this.week}`, `Horas/Tempora/${this.week.replace('PentEpi', 'Epi')}`].find((path) => path && host.db.hasFile(path));
    this.scripture = course && !this.has('no scriptura') ? officeFiles(host.db, course, day.date) : [];
    this.nine = this.has('9 lectio') && kind === NINE && rank >= 2;
  }

  private has(phrase: string): boolean {
    return this.rule.toLowerCase().includes(phrase.toLowerCase());
  }

  private fileOfCommon(path: string): string {
    if (!path.startsWith('Commune/')) return `Horas/${path}`;
    return this.host.eastertide && this.host.db.hasFile(`${path}p`) ? `${path}p` : path;
  }

  /** The office's own section, else its Common's (the source's `getproprium`). */
  private proper(section: string, anyCommon: boolean): Both | null {
    const own = this.host.read(this.host.own, section);
    if (own) return own;
    if (!this.common || !(this.exact || anyCommon)) return null;
    let files = this.commonFiles;
    for (let i = 0; i < 5 && files.length; i++) {
      const found = this.host.read(files, section)
        ?? (section === 'Nocturn 1 Versum' && files[0].startsWith('Commune/') ? this.host.read(files, 'Versum 1') : null);
      if (found || files[0].startsWith('Commune/')) return found;
      const next = communeOfFiles(this.host.db, files, this.host.eastertide);
      files = next ? officeFiles(this.host.db, this.fileOfCommon(next.replace(/^Horas\//, '').replace(/^(Sancti\/12-25)m\d$/, '$1')), this.day.date) : [];
    }
    return null;
  }

  /** The source's `gettempora`: the season whose texts are said. */
  private season(use: 'psalms' | 'hymn' | 'invitatory'): string {
    const { week } = this;
    const date = Number(this.day.date.slice(8));
    if (week.startsWith('Adv')) return use === 'invitatory' && /^Adv[34]/.test(week) ? 'Adv3' : 'Adv';
    if (/^Quad[56]/.test(week)) return 'Quad5';
    if (/^Quad\d/.test(week)) return 'Quad';
    if (/^Pasc6/.test(week) || (/^Pasc5/.test(week) && this.host.dow > 3)) return use === 'psalms' ? 'Asc' : 'Pasch';
    if (/^Pasc7/.test(week)) return use === 'psalms' ? 'Pent' : 'Pasch';
    if (/^Pasc/.test(week)) return 'Pasch';
    if (week.startsWith('Nat')) return date >= 6 && date < 13 ? 'Epi' : 'Nat';
    return /^Epi[01]/.test(week) && date < 14 && this.day.date.slice(5, 7) === '01' ? 'Epi' : '';
  }

  /** From the Epiphany to Lent, and again from October, the Sunday has its winter texts. */
  private get winter(): boolean {
    const month = Number(this.day.date.slice(5, 7));
    return month < 4 || /Tempora\/1\d\d-/.test(this.host.own.concat(this.scripture).join(' '));
  }

  private get nocturnOfWeek(): 1 | 2 | 3 {
    const day = this.host.dow || 1;
    return (day > 3 ? day - 3 : day) as 1 | 2 | 3;
  }

  /** The Epiphany leaves out the opening, invitatory and hymn; Easter week the hymn. */
  omits(heading: string): boolean {
    return (this.has('Omit ad Matutinum') && /^(?:Incipit|Invitatorium|Hymnus)/.test(heading)) || (/^Pasc0/.test(this.week) && /^Hymnus/.test(heading));
  }

  // ── invitatory and hymn ──

  invitatory(): OfficeEntry[] {
    const { host } = this;
    const season = this.season('invitatory');
    let ant: Both | null = this.proper('Invit', true);
    const own = ant !== null;
    if (!ant) {
      const row = host.read([SPECIAL], season ? `Invit ${season}` : 'Invit');
      const line = season ? 0 : host.dow === 0 && this.winter ? 7 : host.dow;
      ant = row && each(row, (text) => linesOf(text)[line] ?? '');
    }
    const psalm = host.db.getPsalm('94');
    if (!ant?.latin || !psalm) return [];
    const names = host.read(host.own, 'Name');
    ant = each(ant, (text, language) => withName(linesOf(text)[0].replace(/^.*?=\s*/, '').trim(), names?.[language], 'Invit') ?? '');
    const passion = /^Quad[56]/.test(this.week) && this.winner.startsWith('Tempora/');
    const gloria = passion ? null : host.prayer(this.has('Requiem gloria') || /^Commune\/C9/.test(this.common ?? '') ? 'Requiem' : 'Gloria');
    const said = (language: Language): string | null => {
      const text = ant?.[language];
      if (!text) return null;
      const line = this.host.eastertide ? withAlleluia(text, language) : text;
      const half = line.split('*')[1]?.trim() ?? line;
      const verses = (psalm[language] ?? '').split('\n');
      const strophe = (from: number, to: number) => verses.filter((verse) => {
        const number = Number(verse.match(/^\d+[a-z]?:(\d+)/)?.[1]);
        return number >= from && number <= to;
      }).join('\n');
      const whole = `Ant. ${line}`;
      const second = `Ant. ${half[0]?.toUpperCase() ?? ''}${half.slice(1)}`;
      return [whole, whole, strophe(1, 2), whole, strophe(3, 4), second, strophe(5, 7), whole, strophe(8, 9), second,
        strophe(10, 11), whole, ...(gloria?.[language] ? [gloria[language], second] : []), whole].join('\n');
    };
    return [{ title: 'Invitatorium', latin: said('latin'), english: said('english'), source: own ? ant.nodeKey : psalm.nodeKey }];
  }

  hymn(changed: SectionText | null): OfficeEntry[] {
    const season = this.season('hymn');
    const name = season ? `Hymnus ${season}` : `Day${this.host.dow} Hymnus${this.host.dow === 0 && this.winter ? '1' : ''}`;
    const hymn = changed ?? this.proper('Hymnus Matutinum', true) ?? this.host.read([SPECIAL], name);
    // Where two hymns are said as one (7 October), the ending of the first is left out.
    const one = (text: string | null) => text && text.replace(/\n_?[ \t]*\n(?:(?![ \t]*_?[ \t]*\n)[^\n]+\n)+Amen\.?[ \t]*\n(?:_[ \t]*\n)?(?=[^\s_])/, '\n_\n');
    return hymn ? [{ title: 'Hymnus', latin: one(hymn.latin), english: one(hymn.english), source: hymn.nodeKey }] : [];
  }

  // ── psalms ──

  private rows(s: Both | null): Row[] {
    if (!s) return [];
    // Christ the King's English has the verses of the nocturns among the antiphons; its Latin does not.
    const verse = /^[VR]\. /m;
    const english = linesOf(s.english).filter((line) => verse.test(s.latin ?? '') || !verse.test(line));
    return linesOf(s.latin).map((line, i) => {
      const [la, ...refs] = line.split(';;');
      const said = (text: string) => (this.week.startsWith('Quad') ? text.replace(LAID_ASIDE, '') : text).trim();
      return { la: said(la), en: said((english[i] ?? '').split(';;')[0]), refs: refs[0]?.trim() ?? '', source: s.nodeKey };
    });
  }

  private psalter(section: string): Row[] {
    return this.rows(this.host.read([PSALTER], section));
  }

  /** The antiphons of the office itself, with the verses of its nocturns between them. */
  private ownAntiphons(): Row[] | null {
    const own = this.rows(this.proper('Ant Matutinum', false));
    if (!own.length) return null;
    if (own.length >= 15) return own;
    const out: Row[] = [];
    for (const nocturn of [1, 2, 3]) {
      out.push(...own.splice(0, 3));
      out.push(...this.rows(this.proper(`Nocturn ${nocturn} Versum`, true)).slice(0, 2));
    }
    return out;
  }

  private paschalAntiphons(rows: Row[], own: boolean): Row[] {
    const bare = (row: Row): Row => ({ ...row, la: '', en: '' });
    const isPsalm = (row: Row) => row.refs !== '';
    const alleluia: Row = this.rows(this.host.read(['Psalterium/Psalmi/Psalmi minor'], 'Pasch'))[0];
    if (this.host.dow || /^Pasc6/.test(this.week)) {
      if (!own || this.winner.includes('/C10')) {
        const under = this.host.dow && this.has('9 lectio') && this.rank > 3 ? [0, 5, 10] : [0];
        return rows.map((row, i) => (!isPsalm(row) ? row : under.includes(i) ? { ...row, la: alleluia.la, en: alleluia.en, source: alleluia.source } : bare(row)));
      }
      if (this.winner.startsWith('Tempora/')) return rows;
      return rows.map((row, i) => (isPsalm(row) && i % 5 > 0 ? bare(row) : row));
    }
    if (!/Dominica/i.test(this.title)) return rows;
    const sunday = this.psalter('Pasch0')[0];
    return rows.map((row, i) => (!isPsalm(row) ? row : i === 0 && sunday ? { ...row, la: sunday.la, en: sunday.en, source: sunday.source } : bare(row)));
  }

  psalmody(): OfficeEntry[] {
    const { host, week } = this;
    const { dow } = host;
    const temporal = this.winner.startsWith('Tempora/') || !this.winner;
    let rows = this.psalter(`Day${dow}`);
    if (dow === 0 && week.startsWith('Adv')) rows = this.psalter('Adv 0 Ant Matutinum');
    if (dow === 3 && host.penitentialLauds && !this.winner.includes('12-24')) rows = this.psalter('Day31');
    const season = this.season('psalms');
    const verse = (at: number, section: string) => {
      const pair = this.psalter(section);
      if (pair.length) [rows[at], rows[at + 1]] = pair;
    };
    if (season && (temporal || season === 'Nat' || season === 'Epi')) {
      if (dow === 0) {
        for (const i of [1, 2, 3]) verse(i * 5 - 2, `${season} ${i} Versum`);
        [rows[13], rows[14]] = [rows[3], rows[4]];
      } else verse(13, `${season} ${this.nocturnOfWeek} Versum`);
    }
    const own = this.ownAntiphons();
    if (own) rows = own;
    if (/^Pasc[1-6]/.test(week)) rows = this.paschalAntiphons(rows, own !== null);
    const special = this.rule.match(/Ant Matutinum (\d+) special/i)?.[1];
    if (special) {
      const at = special === '12' && week.startsWith('Pasc') ? 10 : Number(special);
      const ant = this.rows(host.read(host.own, `Ant Matutinum ${special}`))[0];
      if (ant && rows[at]) rows[at] = { ...ant, refs: rows[at].refs };
    }

    if (this.nine) {
      if (!host.read(host.own, 'Ant Matutinum')) {
        if ((season === 'Pasch' || season === 'Asc') && this.rank < 5) {
          const verses = this.psalter(`Pasch Ant ${/Dominica/i.test(this.title) ? 'Dominica' : 'Feria'}`);
          for (const i of [3, 4, 8, 9, 13, 14]) if (verses[i]) rows[i] = verses[i];
        } else if (temporal && /^(?:Adv|Quad|Pasch)$/.test(season)) {
          for (const i of [1, 2, 3]) verse(i * 5 - 2, `${season} ${i} Versum`);
        }
      }
      return [1, 2, 3].flatMap((n) => [...this.nocturn(`Nocturnus ${n}`, rows.slice(n * 5 - 5, n * 5 - 2), rows.slice(n * 5 - 2, n * 5)), ...this.lessons(n)]);
    }

    const n = this.nocturnOfWeek;
    let verses = rows.slice(13, 15);
    if (/^Pasc[1-6]/.test(week)) verses = season === 'Asc' ? this.rows(host.read(['Horas/Tempora/Pasc5-4'], `Nocturn ${n} Versum`)) : this.psalter(`Pasch ${n} Versum`);
    if (this.day.date.endsWith('-12-24')) verses = this.psalter('Nat24 Versum');
    if (/^Pasc[07]/.test(week)) verses = rows.slice(3, 5);
    const psalms = (rows.length > 9 ? [0, 1, 2, 5, 6, 7, 10, 11, 12] : [0, 1, 2]).map((i) => rows[i]).filter(Boolean);
    return [...this.nocturn('Nocturnus', psalms, verses.slice(0, 2)), ...this.lessons(0)];
  }

  private nocturn(title: string, psalms: Row[], verses: Row[]): OfficeEntry[] {
    const out: OfficeEntry[] = [{ title, latin: null, english: null, source: PSALTER, rubric: true }];
    for (const row of psalms) {
      row.refs.split(';').filter(Boolean).forEach((ref, i) => out.push(...this.host.psalm(ref, i === 0 ? row.la || null : null, i === 0 ? row.en || null : null, row.source)));
    }
    const said = (language: 'la' | 'en') => {
      const text = verses.map((row) => row[language]).filter(Boolean).join('\n');
      return text && this.host.eastertide ? versicleInEastertide(text, language === 'la' ? 'latin' : 'english') : text;
    };
    if (verses.length && said('la')) out.push({ title: 'Versiculus', latin: said('la'), english: said('en') || null, source: verses[0].source });
    return out;
  }

  // ── blessings ──

  /** Which blessing asks the prayers of the saint: he, she, or they (the source's `cujus_q`). */
  private get whose(): number {
    if (this.has('Quorum Festum')) return 1;
    if (this.ofOurLady) return 4;
    if (/basilic/i.test(this.title)) return -2;
    if (/S\. P\. N\. Benedicti Abbatis/.test(this.title)) return 5;
    const rank = `${this.title};;${this.common ?? ''}`;
    return (/virgin|vidu[aæ]|p(?:oe|œ)nitentis|C6|C7/i.test(rank) && !/C[2-5]/.test(rank) ? 2 : 0) + (/ss\.|bb\.|sanctorum|sociorum/i.test(rank) ? 1 : 0);
  }

  private get ofOurLady(): boolean {
    return /C11|08-15|09-08|12-08/.test(this.common ?? '');
  }

  /** The absolution, then the blessing before each of three lessons. */
  private blessings(nocturn: number): Both[] {
    const read = (section: string): Both[] => {
      const row = this.host.read([BLESSINGS], section);
      const english = linesOf(row?.english);
      return row ? linesOf(row.latin).map((line, i) => ({ latin: line.trim(), english: english[i]?.trim() || null, nodeKey: row.nodeKey })) : [];
    };
    const absolutions = read('Absolutiones');
    const [gospel] = read('Evangelica');
    const [ninth] = read('Evangelica9');
    if (nocturn && this.has('9 lectiones')) {
      let out = read(`Nocturn ${nocturn}`);
      if (nocturn === 3) {
        if (this.winner.includes('12-25')) out = read('Nocturn 3 12-25');
        else {
          if (/^(?:Sancti|Tempora\/Quad5-5)/.test(this.winner) && (/\bss?\.|\bbb?\.|sanctorum/i.test(this.title) || this.ofOurLady)) out[1] = out[3 + this.whose];
          out[0] = gospel;
          if (GOSPEL.test(this.lesson(9).text?.latin ?? '')) out[2] = ninth;
        }
      }
      return [absolutions[nocturn - 1], ...out];
    }
    if (/C1[02]/.test(this.winner)) {
      const row = this.host.read(this.commonFiles.length ? this.commonFiles : this.host.own, 'Benedictio');
      const english = linesOf(row?.english);
      return row ? linesOf(row.latin).map((line, i) => ({ latin: line.trim(), english: english[i]?.trim() || null, nodeKey: row.nodeKey })) : [];
    }
    let out = read('Nocturn 3');
    if (/vigil|quatt|ciner/i.test(this.title) || /Quad[1-5]-[^0]|Quad6-1|Pasc5-1|Pasc[07]/.test(this.winner)) out[0] = gospel;
    else if (/dominica/i.test(this.title)) out[2] = ninth;
    else if ((this.winner.startsWith('Sancti/') && /\bss?\.|b\./i.test(this.title)) || /C11/.test(this.common ?? '')) out[1] = out[3 + this.whose];
    else out = read(`Nocturn ${this.nocturnOfWeek}`);
    return [absolutions[this.nocturnOfWeek - 1], ...out];
  }

  // ── lessons ──

  private lessons(nocturn: number): OfficeEntry[] {
    const { host } = this;
    const out: OfficeEntry[] = [];
    const plain = this.has('Limit');
    const add = (title: string, s: Both | null) => { if (s && (s.latin || s.english)) out.push({ title, latin: s.latin, english: s.english, source: s.nodeKey }); };
    const blessings = plain ? [] : this.blessings(nocturn);
    const before = (label: string, s: Both, opening: Both | null): Both => {
      const amen = (language: Language) => (language === 'latin' ? 'R. Amen.' : 'R. Amen.');
      const text = (language: Language) => s[language] && [opening?.[language]?.trim(), `${label} ${s[language]}`, amen(language)].filter(Boolean).join('\n');
      return { ...s, latin: text('latin'), english: text('english') };
    };
    add('Pater noster', host.prayer(plain ? 'Pater noster' : 'Pater noster Et'));
    if (blessings[0]) add('Absolutio', before('Absolutio.', blessings[0], null));
    for (let i = 1; i <= 3; i++) {
      const number = (Math.max(nocturn, 1) - 1) * 3 + i;
      const { text, answer } = this.lesson(number);
      if (!text) continue;
      if (blessings[i]) add('Benedictio', before('Benedictio.', blessings[i], host.prayer('Jube domne')));
      add(`Lectio ${number}`, plain ? text : joined(text, host.read(['Psalterium/Common/Prayers'], 'Tu autem_')));
      add(`Responsorium ${number}`, answer);
      if (this.endsInTeDeum(number)) add('Te Deum', host.prayer('Te Deum'));
    }
    return out;
  }

  /** The source's `tedeum_required`. */
  private endsInTeDeum(number: number): boolean {
    const last = (number === 9 && this.has('9 lectiones')) || (number === 3 && (!this.has('9 lectiones') || this.kind !== NINE));
    const vigil = /Vigilia/i.test(this.title);
    if (!last || this.has('no Te Deum') || /C9/.test(this.common ?? '') || /^Tempora.*(?:Adv|Quad)/.test(this.winner)) return false;
    return (this.host.dow === 0 && !vigil) || (/^(?:Sancti|Commune)/.test(this.winner) && !vigil) || this.has('Feria Te Deum')
      || /Pasc|Nat|C10/.test(this.winner) || (this.winner.startsWith('Tempora/') && this.rank > 5 && this.host.dow > 0);
  }

  /** In 1960 the second and third lessons of Scripture are read as one. */
  private oneOfTwo(number: number, answer = false): boolean {
    if (number !== 2) return false;
    if (/C10/.test(this.common ?? '')) return true;
    return (this.kind === SAINT || this.kind === SUNDAY) && (!this.has('scriptura1960') || answer) && !/feria/i.test(this.title);
  }

  private withThird(second: Both | null, third: Both | null): Both | null {
    return joined(second && each(second, (text) => text.replace(/^_[ \t]*\n[\s\S]*$/m, '')), third);
  }

  /** One lesson and its responsory (the source's `lectio`). */
  private lesson(wanted: number): { text: Both | null; answer: Both | null } {
    const { host } = this;
    const own = (section: string) => host.read(host.own, section);
    const ofCommon = (section: string) => (this.commonFiles.length ? host.read(this.commonFiles, section) : null);
    const ofScripture = (section: string) => (this.scripture.length ? host.read(this.scripture, section) : null);
    let number = wanted === 3 && this.kind === SUNDAY ? 7 : wanted === 3 && this.kind === SAINT ? 4 : wanted;
    const nocturn = Math.floor((number - 1) / 3) + 1;
    const lent: Record<string, Both | null> = {};
    let from = own;
    let givesWay = false;
    const read = (section: string): Both | null => lent[section] ?? (from === own && givesWay && /^Lectio[123]$/.test(section) ? null : from(section));
    const named = `Lectio${number}`;
    let { rule } = this;
    // On a weekday of Lent or an Ember day the Gospel's homily stands where the Scripture would.
    const homily = !this.winner.startsWith('Tempora/') && this.day.commemorations.some((c) => c.key.startsWith('Tempora/'))
      && /!(?:Matt|Mar[ck]|Luke?|Joannes|John)\s+\d+:\d+-\d+/i.test(ofScripture('Lectio1')?.latin ?? '');

    if (nocturn === 1) {
      if (/Lectio1 (?:Oct|Temp)Nat/i.test(rule)) {
        const [, month, date] = this.day.date.split('-');
        const files = month === '12' && Number(date) < 29 ? ['Horas/Sancti/12-25'] : [`Horas/Tempora/Nat${date}`];
        lent[named] = this.oneOfTwo(number) ? this.withThird(host.read(files, named), host.read(files, 'Lectio3')) : host.read(files, named);
        lent[`Responsory${number}`] = host.read(files, `Responsory${number}`);
      } else if (/Lectio1 tempora/i.test(rule) && ofScripture('Lectio1')) {
        lent[named] = ofScripture(named);
        lent[`Responsory${number}`] = ofScripture(`Responsory${number}`);
      } else if (number < 3 && this.has('scriptura1960') && ofScripture(named)) {
        lent[named] = number === 2 && !/feria/i.test(this.title) ? this.withThird(ofScripture('Lectio2'), ofScripture('Lectio3')) : ofScripture(named);
      }
      // The one reading the 1960 calendar moves: when 12 January is a Saturday, the
      // beginning of the Epistle that the next day's feast displaces.
      if (this.day.date.endsWith('-01-12') && host.dow === 6) {
        for (const section of [named, `Responsory${number}`]) lent[section] = host.read(['Horas/Tempora/Epi1-0a'], section) ?? read(section);
      }
      const apostle = rule.match(/StJamesRule=([^;]+)/i)?.[1].trim();
      if (apostle) {
        const book = apostle.split(',')[0];
        const before = new Date(Date.parse(`${this.day.date}T00:00:00Z`) - 864e5).toISOString().slice(5, 10);
        const begun = (text: string | null | undefined, mark: string) => new RegExp(`!.*?${book}${mark}`, 'i').test(text ?? '');
        if (/Dominica/i.test(this.title) && begun(host.db.getSection(`Horas/Sancti/${before}`, 'Lectio1')?.latin, ' 1:')) {
          lent[named] = host.read([`Horas/Tempora/${this.week.slice(0, 5)}-1`], named) ?? read(named);
        } else if (/Jacobi|Joannis/i.test(this.title) && begun(ofScripture('Lectio1')?.latin, ' ')) lent[named] = ofScripture(named) ?? read(named);
      }
      if (/Lectio1 Quad/i.test(rule) && !/^Quad(?:\d|p3-[3456])/.test(this.week)) {
        givesWay = true;
        rule = rule.replace(/in 1 Nocturno L.*?loco/i, '');
      }
    }

    let text: Both | null = read(named);
    const place = rule.match(new RegExp(`in ${nocturn} Nocturno Lectiones ex [^;]*?(\\d) loco`, 'i'))?.[1];
    if (text) { /* the office's own, or one lent to it above */ }
    else if ((this.exact && /Tempora/.test(this.common ?? '') && this.rank >= 3.1)
      || (nocturn === 1 && homily && ofCommon(named) && !/in 1 Nocturno/i.test(rule))) {
      from = ofCommon;
      text = ofCommon(named);
    } else if (this.winner.startsWith('Sancti/') && this.common?.startsWith('Commune/')
      && ((this.exact && (this.rank >= 3.1 || this.rank === 1.5)) || place)) {
      const suffix = place && Number(place) > 1 ? ` in ${place} loco` : '';
      text = ofCommon(`${named}${suffix}`);
      if (text && this.oneOfTwo(number)) text = this.withThird(text, ofCommon(`Lectio3${suffix}`));
    } else if (number < 4 && ofScripture(named)) {
      from = ofScripture;
      text = ofScripture(named);
    } else if (number === 4) {
      const other = this.day.commemorations[0]?.key;
      if (other) text = host.read(officeFiles(host.db, `Horas/${other}`, this.day.date), named);
    }
    if (this.oneOfTwo(number) && !this.has('Lectio1 OctNat') && !this.has('Lectio1 TempNat') && !place) text = this.withThird(text, read('Lectio3'));
    if (!text) {
      text = ofCommon(named);
      if (text && this.oneOfTwo(number)) text = this.withThird(text, ofCommon('Lectio3'));
    }
    if (number === 3 && /C10/.test(this.common ?? '')) text = host.read(['Commune/C10'], `Lectio M${this.day.date.slice(5, 7)}`) ?? text;

    if (number === 4 && this.kind === SAINT) {
      const legend = own('Lectio94');
      if (legend) text = legend;
      else {
        for (const i of [5, 6]) {
          const next = own(`Lectio${i}`);
          if (!next?.latin || next.latin.startsWith('!')) break;
          text = joined(text, next);
        }
      }
    }
    if (number > 2 && (this.kind !== NINE || (this.winner.startsWith('Sancti/') && this.rank < 2))) number = 3;
    text = text && each(text, (words) => words.replace(/¶/g, '').replace(/^!?\[?[&!]\[?teDeum\]?\s*$/gim, '').replace(/!\[teDeum\]\n*/g, '')
      // Where a homily or sermon is taken from ("Tract. 49 in Joannem") is set apart whole, as a verse reference is.
      .replace(/^!(?!\[)[ \t]*(\S.*?)[ \t]*$/gm, '($1)').trimEnd());
    return { text, answer: this.endsInTeDeum(number) ? null : this.answer(number, read, ofScripture, own, ofCommon) };
  }

  private answer(number: number, read: (s: string) => Both | null, ofScripture: (s: string) => Both | null, own: (s: string) => Both | null, ofCommon: (s: string) => Both | null): Both | null {
    let n = number;
    if (this.winner.startsWith('Tempora/') && this.host.dow === 0 && /^(?:Adv|Quad)/.test(this.week) && n === 3) n = 9;
    if (this.oneOfTwo(number, true)) n = 3;
    const section = `Responsory${n}`;
    // The corpus has the older form of this one; in 1960 it is the Sunday's, as it stands there.
    if (this.winner === 'Tempora/Quad3-4' && n === 3) ofScripture = own = read = (name) => this.host.read(['Horas/Tempora/Quad3-0'], name);
    const of1960 = `${section} 1960`;
    let found = read(of1960);
    if (!found) {
      if (this.has('Responsory Feria') || (this.has('scriptura1960') && !own(section))) found = ofScripture(section) ?? ofScripture(of1960);
      else if (!own(section) || !/^(?:Sancti|Commune)/.test(this.winner)) found = read(section) ?? ofCommon(section);
      if (!found) {
        const last = /C9/.test(this.winner) && n === 9 ? 'Responsory91' : section;
        found = own(last) ?? ofCommon(last);
      }
    }
    if (!found) return null;
    return each(found, (words, language) => this.withGloria(this.host.eastertide ? this.inEastertide(words, language) : words, number, language));
  }

  private inEastertide(words: string, language: Language): string {
    const lines = words.trimEnd().split('\n');
    for (const at of new Set([1, 3, lines.length - 1])) if (lines[at]) lines[at] = withAlleluia(lines[at], language);
    return lines.join('\n');
  }

  /** A responsory has the first half of the Gloria alone; the corpus wrote out the whole. */
  private halfGloria(words: string, language: Language): string {
    const gloria = this.host.prayer('Gloria1')?.[language]?.trim();
    return gloria ? words.replace(/^V\. (?:Gl[oó]ria Patri|Glory be to the Father).*\nR\. (?:Sicut erat|As it was).*$/m, gloria) : words;
  }

  /** The last responsory of a nocturn, or the one before the Te Deum, has the Gloria; the others do not. */
  private withGloria(words: string, number: number, language: Language): string {
    if ((number === 1 && /(?:Adv1|Pasc0)-0/.test(this.winner)) || this.has('Requiem gloria')) return this.halfGloria(words, language);
    const lines = words.trimEnd().split('\n');
    const at = lines.findIndex((line) => /^(?:V\. Gl[oó]ria Patri|V\. Glory be to the Father|&Gloria)/.test(line));
    const bare = at < 0 ? lines : lines.slice(0, at);
    while (/^[\s_]*$/.test(bare.at(-1) ?? 'x')) bare.pop();
    // The first responsory of Christmas has a Gloria of its own, written out in the text.
    const itsOwn = at >= 0 && !/^R\. (?:Sicut erat|As it was)/.test(lines[at + 1] ?? '') && !lines[at].startsWith('&');
    if (itsOwn && number === 1) return words;
    if (number % 3 !== 0 && !(number % 3 === 2 && this.endsInTeDeum(number + 1))) return bare.join('\n');
    // A responsory in two parts repeats only the second after the Gloria.
    const answer = (at < 0 ? bare : lines).filter((line) => line.startsWith('R.')).at(-1);
    if (!answer) return words;
    const verse = /^Quad[56]/.test(this.week) && this.winner.startsWith('Tempora/') ? `/:${language === 'latin' ? 'Glória omíttitur' : 'The Glory be is left out'}:/` : this.host.prayer('Gloria1')?.[language]?.trim();
    return [...bare, verse, answer].filter(Boolean).join('\n');
  }
}

/**
 * SM-HOURS-20261225. Every day of six years (Easter from 25 March to 25 April; in 2031 All Souls' Day is kept on 3 November), and two days more, every Latin
 * line of the eight hours, in order and as often as it is said, against what Divinum
 * Officium's own programs print for that day. The fixture is made by
 * scripts/build-source-hours.mjs.
 *
 * A line that the source has and the reader lacks fails, and so does a line of the
 * reader that the source does not say that day, or says in another place. The differences allowed are listed
 * here, with reasons.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { openAdapter } from '../scripts/db-adapter.mjs';
import { HOURS, linesOfText } from '../scripts/source-hours.mjs';
import type { CorpusDb } from '../src/core/data/corpusDb.ts';
import { resolveDay } from '../src/core/data/liturgicalDay.ts';
import { resolveEvening } from '../src/core/data/vespers.ts';
import { buildHour } from '../src/core/office/engine.ts';

interface Fixture {
  /** The first letters of every line, each once. */
  lines: string[];
  /** Pages, as places in `lines`, in the order they are said. */
  pages: number[][];
  /** date, then the page of each hour, as a place in `pages`. */
  days: Record<string, Record<string, number>>;
}
const source: Fixture = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/source-hours.json.gz', import.meta.url))).toString());
const db = openAdapter('assets/missal.db') as unknown as CorpusDb;

/** Lines of the reader that the source does not print, or prints otherwise, and why. */
const ONLY_IN_THE_READER: [RegExp, RegExp, string][] = [
  [/./, /^(?:dominusvobiscum|etcumspiritutuo)$/, 'the greeting a priest or deacon says; the source prints only the one for everyone else, the corpus has both'],
  [/^Prima (?:(?!2031)\d{4}-11-02|2031-11-03)$/, /^(?:inmemoriaeternaeruntiu|abauditionemalanontime|deusvenielargitorethum)/, 'the source prints these under the Martyrology, which is left out of the comparison'],
  [/^Laudes/, /^netdirigeeumsecundumtu/, 'in the Litany the source breaks the line after the N. of the Pope\'s name in another place'],
];

/** Lines of the source that the reader does not show, and why. */
const ONLY_IN_THE_SOURCE: [RegExp, RegExp, string][] = [
  [/^Matutinum \d{4}-01-06$/, /^sicuteratinprincipioet$/, 'the end of the Gloria after a psalm; on every other day it is also said at the opening, which the Epiphany leaves out'],
];

/**
 * What the source prints after a psalm and the reader leaves unsaid: the Gloria (for the
 * dead "Requiem æternam", in the last days of Holy Week nothing), and after the last psalm
 * under an antiphon the antiphon again. Showing it is a design of its own, not yet decided;
 * here it is added to the reader's lines, so that all the rest is compared as it stands.
 */
const TRIDUUM = /^Quad6-[456]/;
const DEAD = /^Sancti\/11-0(?:2|3sec)/;
const GLORIA_PATRI = 'V. Glória Patri, et Fílio, et Spirítui Sancto.\nR. Sicut erat in princípio, et nunc, et semper.';
const GLORIA = linesOfText(GLORIA_PATRI);
const REQUIEM = linesOfText('V. Réquiem ætérnam dona eis, Dómine.\nR. Et lux perpétua lúceat eis.');
const SONG_OF_THE_THREE = /Psalm210#/;
const afterPsalms = (entries: { title: string; latin: string | null; source: string }[], office: { winner: string; weekKey: string }): string[] => {
  const gloria = TRIDUUM.test(office.weekKey) ? [] : DEAD.test(office.winner) ? REQUIEM : GLORIA;
  const out: string[] = [];
  let antiphon: string[] = [];
  let sung = false;
  for (const entry of entries) {
    const psalm = /^(?:Psalmus|Canticum)/.test(entry.title);
    if (!psalm) {
      // In the Easter octave "This is the day" takes the place of the antiphon said again.
      if (sung && !/Ant 43$/.test(entry.source)) out.push(...antiphon);
      if (sung || !/^Ant\./.test(entry.title)) antiphon = [];
      sung = false;
      if (/^Ant\./.test(entry.title)) antiphon = linesOfText(entry.latin ?? '');
    }
    // The Litany has Psalm 69 within it.
    out.push(...linesOfText(/^Litaniæ/.test(entry.title) ? (entry.latin ?? '').replace(/^69:.*\n(?!69:)/m, `$&${GLORIA_PATRI}\n`) : entry.latin ?? ''));
    if (psalm) {
      sung = true;
      if (!SONG_OF_THE_THREE.test(entry.source)) out.push(...gloria);
    }
  }
  if (sung) out.push(...antiphon);
  return out;
};
const compared = (lines: string[], where: string) => lines.filter((line) => !/^(?:dominusvobiscum|etcumspiritutuo)$/.test(line) && !ONLY_IN_THE_READER.some(([at, text]) => at.test(where) && text.test(line)));

/**
 * The only texts said in these six years that stand without English: the source puts them
 * together from pieces of other texts, letter by letter, which the corpus did not carry over in English.
 */
const WITHOUT_ENGLISH = [
  'section:Commune/C11#Ant Laudes', 'section:Commune/C11#Ant Vespera', 'section:Commune/C1p#Ant Vespera 3',
  'section:Commune/C1p#Responsory Breve Nona', 'section:Commune/C1p#Responsory Breve Sexta', 'section:Commune/C1p#Responsory Breve Tertia',
  'section:Horas/Sancti/10-07#Hymnus Matutinum',
];

/** Typesetting signs of the source that a reader must never see. */
const SIGNS = /~|^_\s*$|\/:|:\/|\{:|textus deest|undefined/m;
const signs = new Set<string>();
const only = { reader: [] as string[], source: [] as string[] };
const moved: string[] = [];
const latinAlone = new Set<string>();
let hours = 0;
for (const [date, pages] of Object.entries(source.days)) {
  const day = resolveDay(db, date);
  for (const [hour, page] of Object.entries(pages)) {
    hours++;
    const printed = new Set(source.pages[page].map((line) => source.lines[line]));
    const where = `${hour} ${date}`;
    const shown: string[] = [];
    const entries: { title: string; latin: string | null; source: string }[] = [];
    for (const entry of buildHour(db, day, HOURS[hour as keyof typeof HOURS])) {
      if (SIGNS.test(`${entry.latin ?? ''}\n${entry.english ?? ''}`)) signs.add(`${hour} ${date}: ${entry.title}`);
      if (entry.rubric || !entry.latin) continue;
      if (!entry.english?.trim()) latinAlone.add(entry.source ?? entry.title);
      // The source has a wording of Psalm 94 in the invitatory that the corpus lacks; its antiphon is compared.
      const invitatory = entry.title === 'Invitatorium';
      entries.push({ ...entry, latin: invitatory ? entry.latin.replace(/^94:.*$/gm, '') : entry.latin });
    }
    const evening = hour === 'Vespera' || hour === 'Completorium' ? resolveEvening(db, day).day : day;
    shown.push(...afterPsalms(entries, { winner: evening.winner?.key ?? '', weekKey: day.weekKey }));
    const has = new Set(shown);
    for (const line of has) if (!printed.has(line) && !ONLY_IN_THE_READER.some(([at, text]) => at.test(where) && text.test(line))) only.reader.push(`${where}: ${line}`);
    for (const line of printed) if (!has.has(line) && !ONLY_IN_THE_SOURCE.some(([at, text]) => at.test(where) && text.test(line))) only.source.push(`${where}: ${line}`);
    const theirs = compared(source.pages[page].map((line) => source.lines[line]), where);
    const ours = compared(shown, where);
    const at = ours.findIndex((line, i) => line !== theirs[i]);
    if (at >= 0 || ours.length !== theirs.length) moved.push(`${where}: ${at < 0 ? 'ends early' : `${ours[at]} where the source has ${theirs[at]}`}`);
  }
}

describe('every hour, every day of six years, line by line against the source', () => {
  it('covers eight hours of 2,193 days', () => assert.equal(hours, 8 * 2193));
  it('has every Latin line the source has', () => assert.deepEqual(only.source.slice(0, 40), []));
  it('has no Latin line that the source does not say that day', () => assert.deepEqual(only.reader.slice(0, 40), []));
  it('has them in the order, and as often, as the source says them', () => assert.deepEqual(moved.slice(0, 40), []));
  it('has English beside every text but the ones listed', () => assert.deepEqual([...latinAlone].sort(), WITHOUT_ENGLISH));
  it('shows none of the source\'s typesetting signs', () => assert.deepEqual([...signs].slice(0, 40), []));
});

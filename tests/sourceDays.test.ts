/**
 * SM-MASS-TEXTS-20261225. Every day of 13 years (2026 to 2038, Easter from 25 March to 25 April), the
 * app's Mass texts and Lauds prayer against what Divinum Officium's own programs
 * print for that day. The fixture is made by scripts/build-source-days.mjs.
 *
 * A text that the source has and the reader lacks, or another day's text in its
 * place, fails. The differences that are allowed are listed here, with reasons.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { openAdapter } from '../scripts/db-adapter.mjs';
import { lettersOf } from '../scripts/source-text.mjs';
import type { CorpusDb } from '../src/core/data/corpusDb.ts';
import { massTextsForDay, readerAnchorsForDay, resolveDay, selectedMassRule } from '../src/core/data/liturgicalDay.ts';
import { massFileForDay, resolveMassTexts } from '../src/core/data/sourceResolver.ts';
import { credoOmit, gloriaOmit, massSpecialsContextFromDay } from '../src/core/liturgy/massSpecials.ts';
import { chantRenders } from '../src/core/model/massOrdo.ts';
import { buildHour } from '../src/core/office/engine.ts';

interface Fixture {
  sections: string[];
  /** Letters only; index 0 is "the source has nothing". */
  texts: string[];
  /** date, which Mass, its file, 1 if it has a commemoration, 1 if the Gloria is said, 1 if the Creed is, then Latin and English of each section. */
  masses: [string, number, string, number, number, number, ...number[]][];
  lauds: Record<string, string>;
}
const source: Fixture = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/source-days.json.gz', import.meta.url))).toString());
const stored = openAdapter('assets/missal.db') as unknown as CorpusDb;
/** The Ordinary is the same every day: read once, not 4,748 times. */
const [ordo, prayers] = [stored.getOrdoTexts(), stored.getPrayersTexts()];
const db: CorpusDb = Object.assign(Object.create(stored), { getOrdoTexts: () => ordo, getPrayersTexts: () => prayers });

const CHANTS = ['Graduale', 'GradualeP', 'Tractus', 'Alleluia'];
const PRAYERS = ['Oratio', 'Secreta', 'Postcommunio'];

/**
 * Good Friday and Holy Saturday have a service of their own, not a Mass with
 * these parts. The source writes it out whole; the reader does not show it yet.
 */
const OWN_SERVICE = ['Tempora/Quad6-5r', 'Tempora/Quad6-6r'];

/** The source itself has no English for these. They stay empty, never filled. */
const SOURCE_HAS_NO_ENGLISH = [
  'Sancti/01-27 Graduale', 'Sancti/08-09t Secreta', 'Tempora/Adv3-5 Secreta',
  'Tempora/Quad6-4rm1 Communio', 'Tempora/Quad6-4rm1 Evangelium', 'Tempora/Quad6-4rm1 Graduale',
  'Tempora/Quad6-4rm1 Introitus', 'Tempora/Quad6-4rm1 Lectio', 'Tempora/Quad6-4rm1 Offertorium',
  'Tempora/Quad6-4rm1 Oratio', 'Tempora/Quad6-4rm1 Postcommunio', 'Tempora/Quad6-4rm1 Secreta',
];

/**
 * The source has two English translations of the same Latin, one for the Mass and
 * one for the Office or the Common. The app's copy kept the other one.
 */
const OTHER_TRANSLATION = [
  'Commune/C10 Oratio', 'Commune/C10Pasc Oratio', 'Commune/C10c Oratio', 'Sancti/01-15 Oratio',
  'Sancti/01-17 Oratio', 'Sancti/01-24 Oratio', 'Sancti/01-25r Oratio', 'Sancti/01-28 Graduale',
  'Sancti/02-01 Oratio', 'Sancti/02-07 Oratio', 'Sancti/02-22 Oratio', 'Sancti/02-24 Oratio',
  'Sancti/03-06 Oratio', 'Sancti/05-02 Oratio', 'Sancti/05-12 Offertorium', 'Sancti/06-13 Lectio',
  'Sancti/06-14 Oratio', 'Sancti/06-30 Oratio', 'Sancti/07-12 Oratio', 'Sancti/07-29 Oratio',
  'Sancti/08-05 Oratio', 'Sancti/08-12 Oratio', 'Sancti/08-17 Oratio', 'Sancti/09-27 Evangelium',
  'Sancti/09-27 Introitus', 'Sancti/09-27 Lectio', 'Sancti/11-09 Oratio', 'Sancti/11-18r Oratio',
  'Tempora/Pent03-1Feria Oratio', 'Tempora/Pent03-2Feria Oratio', 'Tempora/Pent03-3Feria Oratio',
  'Tempora/Pent03-4Feria Oratio', 'Tempora/Pent03-5Feria Oratio',
];

/** Share of the source's five-letter groups that the app's text has. */
const groups = new Map<string, Set<string>>();
const groupsOf = (text: string) => {
  let set = groups.get(text);
  if (!set) {
    set = new Set();
    for (let i = 0; i + 5 <= text.length; i++) set.add(text.slice(i, i + 5));
    groups.set(text, set);
  }
  return set;
};
const compared = new Map<string, number>();
function covers(whole: string, part: string): number {
  const key = `${whole}|${part}`;
  let share = compared.get(key);
  if (share === undefined) {
    const have = groupsOf(whole);
    const want = [...groupsOf(part)];
    share = want.length ? want.filter((g) => have.has(g)).length / want.length : 1;
    compared.set(key, share);
  }
  return share;
}
/** The same text but for spelling; where a commemoration shares the ending, the source's part of it. */
const same = (app: string, wanted: string, sharedEnding: boolean) =>
  covers(app, wanted) >= 0.9 && (sharedEnding || covers(wanted, app) >= 0.9);

describe('every day of 13 years against the source', () => {
  const wrong: string[] = [];
  const noEnglish = new Set<string>();
  const missingEnglish = new Set<string>();
  const otherEnglish = new Set<string>();
  const stray: string[] = [];
  const offScreen: string[] = [];
  const files: string[] = [];
  const said: string[] = [];

  for (const [date, number, file, commemorated, gloria, creed, ...ids] of source.masses) {
    const day = resolveDay(db, date);
    if (number === 1 && massFileForDay(db, day) !== file) files.push(`${date}: ${massFileForDay(db, day)}, source ${file}`);
    if (number === 1) {
      const ctx = massSpecialsContextFromDay(day, { rule: selectedMassRule(db, day) });
      if (gloriaOmit(ctx) !== (gloria === 0)) said.push(`${date} ${file} Gloria`);
      if (credoOmit(ctx) !== (creed === 0)) said.push(`${date} ${file} Credo`);
    }
    const texts = number === 1 ? massTextsForDay(db, day).texts : resolveMassTexts(db, day, file);
    for (const t of texts) {
      if (/^Oratio [23]$/.test(t.section)) stray.push(`${date} ${t.section}: a prayer of the Office`);
      if (/\((?:sed|deinde|rubrica) |\((?:allel[uú][ijy]a)|~/i.test(`${t.latin}\n${t.english}`)) stray.push(`${date} ${t.section}: an instruction of the source's file`);
    }
    if (OWN_SERVICE.includes(file)) {
      if (texts.length) stray.push(`${date}: another day's Mass on ${file}`);
      continue;
    }
    const present = new Set(texts.map((t) => t.section));
    const anchors = number === 1 ? readerAnchorsForDay(db, day) : null;
    source.sections.forEach((section, i) => {
      const [latin, english] = [ids[2 * i], ids[2 * i + 1]];
      const rows = section === 'Graduale'
        ? texts.filter((t) => CHANTS.includes(t.section) && chantRenders(t.section, day.season, present))
        : texts.filter((t) => t.section === section);
      if (latin && anchors && !rows.some((t) => anchors.has(t.section))) offScreen.push(`${date} ${section}`);
      const shared = commemorated === 1 && PRAYERS.includes(section);
      const own = rows.map((t) => lettersOf(t.latin)).join('');
      if (latin && !same(own, source.texts[latin], shared)) wrong.push(`${date} ${file} ${section}`);
      if (!english) return;
      const name = `${file} ${section}`;
      if (english === latin) { noEnglish.add(name); return; }
      const translated = rows.map((t) => lettersOf(t.english)).join('');
      if (!translated) missingEnglish.add(name);
      else if (!same(translated, source.texts[english], shared)) otherEnglish.add(name);
    });
  }

  it('covers every day, with Easter at its earliest and latest here', () => {
    assert.equal(new Set(source.masses.map((m) => m[0])).size, 4748);
    assert.ok(resolveDay(db, '2035-03-25').weekKey === 'Pasc0-0' && resolveDay(db, '2038-04-25').weekKey === 'Pasc0-0');
  });
  it('opens the Mass the source chooses', () => assert.deepEqual(files, []));
  it('says the Gloria and the Creed on the days the source does', () => assert.deepEqual(said, []));
  it('shows the Latin of every part the source has, and of no other day', () => assert.deepEqual(wrong, []));
  it('has a place in the reader for every part the source has', () => assert.deepEqual(offScreen, []));
  it('shows no Office prayer, instruction or other Mass among the texts', () => assert.deepEqual(stray, []));
  it('lacks English only where the source does', () => {
    assert.deepEqual([...missingEnglish].sort(), []);
    assert.deepEqual([...noEnglish].sort(), [...SOURCE_HAS_NO_ENGLISH].sort());
  });
  it('shows the source\'s other translation only where listed', () => assert.deepEqual([...otherEnglish].sort(), [...OTHER_TRANSLATION].sort()));

  it('gives the prayer of the day at Lauds that the source gives', () => {
    const differ = Object.entries(source.lauds).filter(([date, wanted]) => {
      const prayer = buildHour(db, resolveDay(db, date), 'laudes').find((e) => e.title === 'Oratio');
      const letters = (text: string) => text.replace(/ll/g, 'l').replace(/oe/g, 'ae');
      // All Souls' Day says the Our Father first, in the same place.
      const at = letters(lettersOf(prayer?.latin)).indexOf(letters(wanted));
      return date.endsWith('11-02') ? at < 0 : at !== 0;
    }).map(([date]) => date);
    assert.deepEqual(differ, []);
  });
});

describe('days the reader opened without their texts in v3.32', () => {
  const parts = ['Introitus', 'Lectio', 'Evangelium', 'Offertorium', 'Secreta', 'Communio', 'Postcommunio'];
  for (const [date, file] of [['2026-12-25', 'Sancti/12-25m1'], ['2027-11-02', 'Sancti/11-02m1'], ['2027-05-15', 'Tempora/Pasc6-6r']]) {
    it(`${date} opens ${file} with every part`, () => {
      const day = resolveDay(db, date);
      assert.equal(massFileForDay(db, day), file);
      const texts = massTextsForDay(db, day).texts;
      for (const part of parts) assert.ok(texts.find((t) => t.section === part)?.latin, part);
    });
  }
});

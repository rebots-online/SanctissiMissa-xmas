/**
 * Writes tests/fixtures/source-days.json.gz: for every day of 13 years, the texts
 * that Divinum Officium's own programs choose (1960 rubrics). tests/sourceDays.test.ts
 * compares the app with it. Run only when the source is updated:
 *   node scripts/build-source-days.mjs <Divinum Officium folder>
 */
import { execFile, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { gzipSync } from 'node:zlib';
import { lettersOf } from './source-text.mjs';

const YEARS = [2026, 2038];
/** Easter on 5 April, 28 March, 16 April (a leap year), 25 March (early) and 25 April (the latest there is). */
const OFFICE_YEARS = [2026, 2027, 2028, 2035, 2038];
const SECTIONS = ['Introitus', 'Oratio', 'Lectio', 'Graduale', 'Evangelium', 'Offertorium', 'Secreta', 'Communio', 'Postcommunio'];

const PRAYERS = new Set(['Oratio', 'Secreta', 'Postcommunio']);

const root = resolve(process.argv[2] ?? '');
const run = promisify(execFile);
const texts = [''];
const index = new Map([['', 0]]);
/** The prayer of the day ends at its Amen, or at the red heading of a second prayer said under one ending with it. */
const SECOND = /Amen\.?<br\/>|<I>(?:Pro (?!S\. Petro)|For (?!St\. Peter)|Commemorat)/;
const mainPrayer = (html) => html.split(SECOND)[0];
/** The day's prayer has a commemoration beside it. */
const commemorates = (html) => /<I>(?:Pro (?!S\. Petro)|Commemorat)/.test(html);
/** Red text is a direction or a reference, but for the large first letter of a prayer. */
const idOf = (html) => {
  const letters = /is missing/.test(html) ? '' : lettersOf(html.replace(/<FONT COLOR="red"><I>[^<]*<\/I><\/FONT>/g, ''));
  if (!index.has(letters)) { index.set(letters, texts.length); texts.push(letters); }
  return index.get(letters);
};

const masses = [];
/** The names over the second prayers of the day's Mass, in the order the source prints them. */
const HEADING = /<I>((?:Pro|Commemoratio) [^<]*)<\/I>/g;
const names = [];
const nameOf = (name) => { if (!names.includes(name)) names.push(name); return names.indexOf(name); };
/** date: the source's colour, then the names of what it commemorates. */
const days = {};
const out = execFileSync('perl', [join(import.meta.dirname, 'source-days.pl'), root, ...YEARS.map(String)], { maxBuffer: 1 << 30 });
for (const line of out.toString('utf8').split('\n')) {
  if (!line.startsWith('{')) continue;
  const day = JSON.parse(line);
  if (day.n === 1) {
    const headings = [...PRAYERS].flatMap((s) => [...day[s][0].matchAll(HEADING)].map((m) => m[1].trim()));
    days[day.date] = [day.color, ...new Set(headings)].map(nameOf);
  }
  masses.push([day.date, day.n, day.winner.replace(/\.txt$/, ''), [...PRAYERS].some((s) => commemorates(day[s][0])) ? 1 : 0, day.gloria, day.credo,
    ...SECTIONS.flatMap((s) => {
      const [latin, english] = (PRAYERS.has(s) ? day[s].map(mainPrayer) : day[s]).map(idOf);
      // Where the source has no English it prints the Latin in both columns.
      return [latin, texts[english].slice(0, 40) === texts[latin].slice(0, 40) ? latin : english];
    })]);
}

/** The letters of a finished page of the Office. */
async function pageOf(date, hour) {
  const [y, m, d] = date.split('-').map(Number);
  const { stdout } = await run('perl', ['officium.pl', `command=pray${hour}&date=${m}-${d}-${y}&version=Rubrics 1960 - 1960&lang2=English`],
    { cwd: join(root, 'web/cgi-bin/horas'), maxBuffer: 1 << 26 });
  // The word "Orémus" marks the place here, so the page is not read with lettersOf, which drops it.
  return stdout.replace(/<[^>]*>/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/j/g, 'i').replace(/[^a-z]/g, '');
}
/** The first 40 letters of the prayer of the day (the last three days of Holy Week have no Oremus; Holy Saturday's Vespers names the prayer only). */
function prayerOf(page, date, hour) {
  const found = /(?:(?:clamormeusadteveniat|etcumspiritutuo|omittitur)oremus|aliquantulumaltius|oratioexpropriodetempore(?=concede))(?:inanniversariodedicationisecclesiae)?([a-z]{40})/.exec(page);
  if (!found) throw new Error(`${date}: no prayer found at ${hour}`);
  return found[1];
}
/** Vespers, by the first letters of each part ('' where it has none). */
function vespersOf(page, date) {
  const first = (pattern) => pattern.exec(page)?.[1] ?? '';
  return {
    prayer: prayerOf(page, date, 'Vespers'),
    antiphon: first(/nextcanticummagnificatantiphona[a-z]*?ant([a-z]{20})/),
    hymn: first(/capitulumhymnusversus[a-z]*?hymnus([a-z]{20})/),
    psalms: [...page.matchAll(/psalmus([a-z]{20})/g)].map((m) => m[1]).slice(0, 5),
    commemorations: [...page.matchAll(/commemoratio(?!n|div|ad)((?:(?!commemoratio)[a-z]){4,110}?)ant/g)].map((m) => m[1]),
  };
}
const dates = [...new Set(masses.map((m) => m[0]))].filter((d) => OFFICE_YEARS.includes(Number(d.slice(0, 4))));
const lauds = {};
const vespers = {};
await Promise.all(Array.from({ length: cpus().length }, async () => {
  for (let date = dates.shift(); date; date = dates.shift()) {
    lauds[date] = prayerOf(await pageOf(date, 'Laudes'), date, 'Lauds');
    vespers[date] = vespersOf(await pageOf(date, 'Vespera'), date);
  }
}));

const commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD']).toString().trim();
const sorted = (byDate) => Object.fromEntries(Object.entries(byDate).sort(([a], [b]) => (a < b ? -1 : 1)));
const file = join(import.meta.dirname, '../tests/fixtures/source-days.json.gz');
writeFileSync(file, gzipSync(JSON.stringify({ commit, sections: SECTIONS, texts, masses, names, days, lauds: sorted(lauds), vespers: sorted(vespers) }), { level: 9 }));
console.log(`${masses.length} Masses, ${Object.keys(lauds).length} days at Lauds and Vespers, ${texts.length} texts`);

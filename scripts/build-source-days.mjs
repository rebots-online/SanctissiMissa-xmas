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
const LAUDS_YEARS = [2026, 2027, 2028, 2035, 2038];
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
const out = execFileSync('perl', [join(import.meta.dirname, 'source-days.pl'), root, ...YEARS.map(String)], { maxBuffer: 1 << 30 });
for (const line of out.toString('utf8').split('\n')) {
  if (!line.startsWith('{')) continue;
  const day = JSON.parse(line);
  masses.push([day.date, day.n, day.winner.replace(/\.txt$/, ''), [...PRAYERS].some((s) => commemorates(day[s][0])) ? 1 : 0, day.gloria, day.credo,
    ...SECTIONS.flatMap((s) => {
      const [latin, english] = (PRAYERS.has(s) ? day[s].map(mainPrayer) : day[s]).map(idOf);
      // Where the source has no English it prints the Latin in both columns.
      return [latin, texts[english].slice(0, 40) === texts[latin].slice(0, 40) ? latin : english];
    })]);
}

/** The first 40 letters of the prayer of the day at Lauds, read from the finished page (the last three days of Holy Week have no Oremus). */
async function laudsPrayer(date) {
  const [y, m, d] = date.split('-').map(Number);
  const { stdout } = await run('perl', ['officium.pl', `command=prayLaudes&date=${m}-${d}-${y}&version=Rubrics 1960 - 1960&lang2=English`],
    { cwd: join(root, 'web/cgi-bin/horas'), maxBuffer: 1 << 26 });
  const page = lettersOf(stdout.replace(/<[^>]*>/g, '').replace(/\n/g, ' '));
  const found = /(?:(?:clamormeusadteveniat|etcumspiritutuo|omittitur)oremus|aliquantulumaltius)(?:inanniversariodedicationisecclesiae)?([a-z]{40})/.exec(page);
  if (!found) throw new Error(`${date}: no prayer found at Lauds`);
  return [date, found[1]];
}
const dates = [...new Set(masses.map((m) => m[0]))].filter((d) => LAUDS_YEARS.includes(Number(d.slice(0, 4))));
const lauds = {};
await Promise.all(Array.from({ length: cpus().length }, async () => {
  for (let date = dates.shift(); date; date = dates.shift()) { const [d, prayer] = await laudsPrayer(date); lauds[d] = prayer; }
}));

const commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD']).toString().trim();
const sorted = Object.fromEntries(Object.entries(lauds).sort(([a], [b]) => (a < b ? -1 : 1)));
const file = join(import.meta.dirname, '../tests/fixtures/source-days.json.gz');
writeFileSync(file, gzipSync(JSON.stringify({ commit, sections: SECTIONS, texts, masses, lauds: sorted }), { level: 9 }));
console.log(`${masses.length} Masses, ${Object.keys(sorted).length} days at Lauds, ${texts.length} texts`);

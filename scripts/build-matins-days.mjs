/**
 * build-matins-days — writes src/core/data/matinsDays.json: for each office,
 * what Divinum Officium's own programs reckon for its Matins under the 1960
 * rubrics. Read by src/core/office/matins.ts.
 *
 *   "<office>": [ Common, "ex" | "vide" | "", rank, type, rules ]
 *
 *   type   the source's gettype1960(): how many nocturns and lessons
 *   rules  the lines of [Rule] that bear on Matins, in the source's words, and
 *          "no scriptura" for a saint's day on which no Scripture is appointed
 *
 * An ordinary day of the season with nothing of its own is left out. The years
 * are chosen so that every date of Easter and every start of the week occurs.
 *
 * Usage: node scripts/build-matins-days.mjs <divinum-officium checkout>
 * The checkout must be at the commit the corpus was built from; the script
 * refuses any other. It needs perl and takes under a minute.
 */
import { execFile, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const CORPUS_COMMIT = '1022c77c217b';
const root = process.argv[2];
if (!root) throw new Error('usage: build-matins-days.mjs <divinum-officium checkout>');
const head = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
if (!head.startsWith(CORPUS_COMMIT)) throw new Error(`checkout is at ${head}, the corpus was built from ${CORPUS_COMMIT}`);

const YEARS = [1598, 1799, 1845, 1920, 1924, 1940, 1944, 1961, 1962, 1963, 1964, 1965, 1966, 1967, 1968, 1969, 1970, 1971, 1972, 1975, 1976, 1979, 1980, 1981, 1983, 1984, 1985, 1988, 1991, 1992, 1995, 1996, 1998, 1999, 2000, 2003, 2004, 2005, 2007, 2008, 2011, 2012, 2015, 2016, 2018, 2019, 2020, 2022, 2023, 2024, 2027, 2028, 2031, 2032, 2035, 2036, 2038, 2040, 2044, 2048, 2052, 2072, 2079, 2084, 2092, 2096];
const WORKERS = 4;
const program = join(dirname(fileURLToPath(import.meta.url)), 'matins-days.pl');
const runs = await Promise.all(Array.from({ length: WORKERS }, (_, w) =>
  promisify(execFile)('perl', [program, root, YEARS.filter((_, i) => i % WORKERS === w).join(',')], { maxBuffer: 1 << 28 })));
const days = runs.flatMap(({ stdout }) => stdout.split('\n')
  .filter((line) => line.startsWith('{')) // the program prints its cookies first
  .map((line) => JSON.parse(line)));

const RULES = new RegExp([
  '9 lectiones 1960', '9 lectiones', '1 nocturn(?!o)', 'Lectio1 (?:tempora|TempNat|OctNat|Quad)', 'scriptura1960',
  'StJamesRule=[^\\n;]+', 'in [123] Nocturno Lectiones ex [^\\n;]+? in \\d loco', 'in [123] Nocturno Lectiones ex [^\\n;]+',
  'no Te Deum', 'Feria Te Deum', 'Responsory Feria', 'Limit[^\\n;]*Benedictio\\w*', 'Quorum Festum',
  'Ant Matutinum \\d+ special', 'Requiem gloria', 'Invit2', 'Omit ad Matutinum[^\\n;]*', 'Omit[^\\n;]*Matutin[^\\n;]*',
  'Lectio brevis[^\\n;]*', 'sine absolutio', 'Special Lectio \\d',
].map((rule) => `(?:${rule})`).join('|'), 'gi');

const offices = new Map();
for (const day of days) {
  const name = day.winner.replace('.txt', '');
  const office = offices.get(name) ?? { reckoned: new Map(), scripture: false };
  const rules = new Set([...(day.rule ?? '').matchAll(RULES)].map(([rule]) => rule.trim().replace(/\s+/g, ' ')));
  const row = [(day.commune ?? '').replace('.txt', ''), day.ctype ?? '', Number(day.rank), day.type, [...rules].join(';')];
  office.reckoned.set(JSON.stringify(row), row);
  office.scripture ||= Boolean(day.scriptura);
  offices.set(name, office);
}

// Reckoned in more than one way over the years: the office as it stands by itself, without what another day lends it.
const plainest = (a, b) => a[0].length - b[0].length || a[2] - b[2] || (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);
const lines = [];
for (const name of [...offices.keys()].sort()) {
  const { reckoned, scripture } = offices.get(name);
  const [common, by, rank, type, rules] = [...reckoned.values()].sort(plainest)[0];
  const nothingOfItsOwn = !common && !by && type === 1 && !rules;
  if (nothingOfItsOwn && (scripture || name.startsWith('Tempora/'))) continue;
  const all = rules + (!scripture && name.startsWith('Sancti') ? ';no scriptura' : '');
  lines.push(` ${JSON.stringify(name)}: ${JSON.stringify([common, by, rank, type, all]).replace(/,(?=["\d])/g, ', ')}`);
}
writeFileSync('src/core/data/matinsDays.json', `{\n${lines.join(',\n')}\n}\n`);
console.log(`${days.length} days reckoned, ${lines.length} offices written`);

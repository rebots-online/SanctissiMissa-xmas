/**
 * Writes tests/fixtures/source-hours.json.gz: for every day of six years and two days more, the first
 * letters of every Latin line that Divinum Officium's own programs print at each hour,
 * in order (1960 rubrics). tests/sourceHours.test.ts compares the app with it.
 * Run only when the source is updated (about two hours; a folder for the pages lets
 * an interrupted run go on where it stopped):
 *   node scripts/build-source-hours.mjs <Divinum Officium folder> [folder for the pages]
 */
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import { HOURS, linesOfPage } from './source-hours.mjs';

/** Easter on 5 April, 28 March, 16 April (a leap year), 13 April (All Souls' Day on 3 November), 25 March (early) and 25 April (the latest there is). */
const YEARS = [2026, 2027, 2028, 2031, 2035, 2038];
/** All Souls' Day on a Saturday, and the evening before the Purification on a Sunday after Septuagesima. */
const DAYS = ['2030-11-02', '2042-02-01'];
const root = resolve(process.argv[2] ?? '');
const kept = process.argv[3] && resolve(process.argv[3]);
if (kept) mkdirSync(kept, { recursive: true });
const run = promisify(execFile);

async function pageOf(date, hour) {
  const file = kept && join(kept, `${date}-${hour}.html.gz`);
  if (file && existsSync(file)) return gunzipSync(readFileSync(file)).toString();
  const [y, m, d] = date.split('-').map(Number);
  const { stdout } = await run('perl', ['officium.pl', `command=pray${hour}&date=${m}-${d}-${y}&version=Rubrics 1960 - 1960&lang2=English`],
    { cwd: join(root, 'web/cgi-bin/horas'), maxBuffer: 1 << 26 });
  if (file) writeFileSync(file, gzipSync(stdout));
  return stdout;
}

const jobs = [];
for (const year of YEARS) {
  for (let t = Date.UTC(year, 0, 1); new Date(t).getUTCFullYear() === year; t += 864e5) {
    for (const hour of Object.keys(HOURS)) jobs.push([new Date(t).toISOString().slice(0, 10), hour]);
  }
}
for (const day of DAYS) for (const hour of Object.keys(HOURS)) jobs.push([day, hour]);
const found = new Map();
await Promise.all(Array.from({ length: cpus().length }, async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const lines = linesOfPage(await pageOf(...job));
    if (lines.length < 10) throw new Error(`${job.join(' ')}: the source printed no hour`);
    found.set(job.join(' '), lines);
  }
}));

// Each line, and each page that several days share, is written once.
const lines = [];
const pages = [];
const numbers = { line: new Map(), page: new Map() };
const numberOf = (kind, list, key, value) => {
  if (!numbers[kind].has(key)) { numbers[kind].set(key, list.length); list.push(value); }
  return numbers[kind].get(key);
};
const days = {};
for (const key of [...found.keys()].sort()) {
  const [date, hour] = key.split(' ');
  const page = found.get(key).map((line) => numberOf('line', lines, line, line));
  (days[date] ??= {})[hour] = numberOf('page', pages, page.join(), page);
}
const commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD']).toString().trim();
const data = gzipSync(JSON.stringify({ commit, lines, pages, days }), { level: 9 });
writeFileSync(join(import.meta.dirname, '../tests/fixtures/source-hours.json.gz'), data);
console.log(`${Object.keys(days).length} days, ${pages.length} different pages, ${lines.length} lines, ${data.length} bytes`);

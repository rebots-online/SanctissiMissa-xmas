/**
 * build-source-pointers — writes src/core/data/sourcePointers.json: the
 * pointers Divinum Officium follows that the approved corpus does not
 * carry (the corpus holds every text; only these pointers were dropped).
 *
 *   parents        `@Path` before a file's first [Section]: the file inherits
 *                  every section of that other file which it lacks itself.
 *   temporal1960   Tabulae/Tempora rows tagged 1960: which file replaces a
 *                  day's temporal file under the 1960 rubrics.
 *
 *   officeSunday   Office files whose [Rule] says `Oratio Dominica`: the day
 *                  prays its Sunday's collect.
 *   officeCommon   Office files whose [Rank] names another Common or day than
 *                  their Mass file does.
 *   officeNoCollect Office files with no [Oratio] whose Mass file has one.
 *                  (For these three the corpus kept the Mass file's section.)
 *
 * Usage: node scripts/build-source-pointers.mjs <divinum-officium checkout>
 * The checkout must be at the commit the corpus was built from
 * (corpus_meta.vendored_commit); the script refuses any other.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CORPUS_COMMIT = '1022c77c217b';
const root = process.argv[2];
if (!root) throw new Error('usage: build-source-pointers.mjs <divinum-officium checkout>');
const head = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
if (!head.startsWith(CORPUS_COMMIT)) throw new Error(`checkout is at ${head}, the corpus was built from ${CORPUS_COMMIT}`);
const www = join(root, 'web', 'www');

const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const p = join(dir, name);
  return statSync(p).isDirectory() ? walk(p) : name.endsWith('.txt') ? [p] : [];
});

const parents = {};
const addPlane = (plane, sub, prefix) => {
  const base = join(www, plane, 'Latin');
  if (!existsSync(join(base, sub))) return;
  for (const file of walk(join(base, sub))) {
    const path = file.slice(base.length + 1).replace(/\.txt$/, '');
    const lines = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
    for (const [i, line] of lines.entries()) {
      if (line.startsWith('[')) break;
      const m = line.match(/^@([\p{L}\p{N}_/-]+)\s*$/u);
      if (!m) continue;
      const target = /^(?:Commune|Psalterium)\//.test(m[1]) ? m[1] : prefix + m[1];
      // `(sed rubrica 196 … omittitur)`: the 1960 rubrics drop the pointer.
      if (/^\(.*\b196\b.*omittitur\)/.test(lines[i + 1] ?? '')) break;
      if (prefix + path !== target) parents[prefix + path] ??= target;
      break;
    }
  }
};
addPlane('missa', 'Tempora', '');
addPlane('missa', 'Sancti', '');
addPlane('horas', 'Commune', '');
addPlane('horas', 'Tempora', 'Horas/');
addPlane('horas', 'Sancti', 'Horas/');

const officeSunday = [];
const officeCommon = {};
const officeNoCollect = [];
const sectionOf = (text, name) => text.split(/^(?=\[)/m).find((part) => part.startsWith(`[${name}]\n`))?.slice(name.length + 3);
const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8').replace(/\r/g, '') : '');
/** The one Common or day every [Rank] line of a file names, if it is one. */
const commonIn = (text) => {
  const rank = (sectionOf(text, 'Rank') ?? '').split('\n').filter((line) => line.includes(';;'));
  const all = new Set(rank.map((line) => line.split(';;')[3]?.match(/^(?:ex|vide)\s+(\S+)/)?.[1] ?? ''));
  const [name] = all.size === 1 ? all : [''];
  return /^C\d/.test(name) ? `Commune/${name}` : name;
};
for (const sub of ['Sancti', 'Tempora']) {
  for (const file of walk(join(www, 'horas', 'Latin', sub)).sort()) {
    const path = file.slice(join(www, 'horas', 'Latin').length + 1).replace(/\.txt$/, '');
    const office = read(file);
    const mass = read(join(www, 'missa', 'Latin', `${path}.txt`));
    const rule = sectionOf(office, 'Rule') ?? '';
    if (/^Oratio Dominica/m.test(rule)) officeSunday.push(path);
    const common = commonIn(office);
    if (common && mass && common !== commonIn(mass)) officeCommon[path] = common.startsWith('Commune/') ? common : `Horas/${common}`;
    if (/^\[Oratio\]/m.test(mass) && !/^\[Oratio\]/m.test(office)) officeNoCollect.push(path);
  }
}

const temporal1960 = {};
for (const line of readFileSync(join(www, 'Tabulae', 'Tempora', 'Generale.txt'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^(Tempora\/[^=]+)=([^;]+);;(.*)$/);
  if (m && m[3].split(/\s+/).includes('1960')) temporal1960[m[1]] = m[2].trim();
}

const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync('src/core/data/sourcePointers.json',
  JSON.stringify({ sourceCommit: head, parents: sorted(parents), temporal1960: sorted(temporal1960), officeSunday, officeCommon: sorted(officeCommon), officeNoCollect }, null, 1) + '\n');
console.log(`${Object.keys(parents).length} whole-file parents, ${Object.keys(temporal1960).length} temporal replacements`);

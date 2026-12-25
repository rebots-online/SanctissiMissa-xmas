import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const root = process.env.SAM_INTEGRATION_PIN === '735ec31f580bdd370e716f98647beedea219839a'
  ? path.join(project,'dist-integration',process.env.SAM_INTEGRATION_PIN,'source') : project;
export const version = fs.readFileSync(path.join(root, 'version.txt'), 'utf8').trim();
if (!/^\d+\.\d+\.\d+$/.test(version) ||
    JSON.parse(fs.readFileSync(path.join(root,'version.json'),'utf8')).version !== version) {
  throw Error('Invalid or inconsistent version stamp');
}
export const prefix = 'sanctissimissa-v' + version;
const dist = path.join(project, 'dist');
export const directory = path.join(dist, 'v' + version);
const inspect = p => fs.lstatSync(p, {throwIfNoEntry:false});
for (const dir of [dist, directory]) {
  if (!inspect(dir)) fs.mkdirSync(dir, {recursive:true});
  if (!inspect(dir).isDirectory()) throw Error('Redirected release directory: ' + dir);
}

export function output(name) {
  if (path.basename(name) !== name || !name.startsWith(prefix + '-')) throw Error('Invalid release name: ' + name);
  const file = path.join(directory, name);
  const link = path.join(dist, name);
  const target = path.relative(dist, file);
  if (inspect(file) && !inspect(file).isFile()) throw Error('Invalid release file: ' + file);
  if (inspect(link) && (!inspect(link).isSymbolicLink() || fs.readlinkSync(link) !== target)) {
    throw Error('Preserved conflicting root entry: ' + link);
  }
  return file;
}
export function publish(name) {
  const file = output(name);
  const link = path.join(dist, name);
  if (!inspect(file)?.size) throw Error('Missing or empty output: ' + file);
  if (!inspect(link)) fs.symlinkSync(path.relative(dist, file), link, 'file');
  if (fs.realpathSync(link) !== fs.realpathSync(file)) throw Error('Link mismatch: ' + link);
  console.log('dist/' + name + ' → ' + path.relative(dist, file));
}
export function nativeName(source, name) {
  const file = output(name);
  if (!inspect(source)?.isFile() || !inspect(source).size) throw Error('Invalid native output: ' + source);
  const physical = fs.realpathSync(source);
  if (!physical.startsWith(fs.realpathSync(directory) + path.sep)) throw Error('Native output escaped version directory: ' + physical);
  if (!inspect(file)) fs.linkSync(source, file);
  if (fs.statSync(file).ino !== fs.statSync(source).ino || fs.statSync(file).dev !== fs.statSync(source).dev) throw Error('Preserved conflicting native file: ' + name);
  publish(name);
}
export function packageWeb() {
  const name = prefix + '-web-pwa.zip';
  const file = output(name);
  const cwd = path.join(root, 'dist-web');
  if (!inspect(file)) {
    for (const f of ['index.html','manifest.webmanifest','sw.js','assets','missal.db']) {
      if (!fs.existsSync(path.join(cwd,f))) throw Error('Missing web input: ' + f);
    }
    const fd = fs.openSync(file, 'wx');
    try {
      execFileSync('zip',['-Xqr','-',...fs.readdirSync(cwd).sort()],{cwd,stdio:['ignore',fd,'inherit']});
    } finally { fs.closeSync(fd); }
  }
  execFileSync('unzip',['-tq',file],{stdio:'ignore'});
  publish(name);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command,...names] = process.argv.slice(2);
  if (command === 'directory') console.log(directory);
  else if (command === 'native') nativeName(...names);
  else if (command === 'web') packageWeb();
  else if (command === 'link') names.forEach(publish);
  else if (command === 'prepare') {
    for (const name of names) if (inspect(output(name))) throw Error('Refusing to overwrite ' + name);
  } else throw Error('Use prepare, web or link');
}

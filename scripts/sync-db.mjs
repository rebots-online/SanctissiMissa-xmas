// The packaged release corpus must be exactly the approved database, and its
// Bible must be whole (ARCHITECTURE §L.51.8 and §L.51.9).
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, mkdirSync, copyFileSync, writeFileSync, existsSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { verifyBible } from './verify-bible.mjs';

const expected = '0ca3a578bc69feafe51257e4f950f7fdc563995982c67617a45fe81bc06b4238';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const src = 'assets/missal.db';
const dst = 'public/missal.db';
if (!existsSync(src)) {
  const parts = readdirSync('build-input')
    .filter(name => /^missal\.db\.zst\.\d\d$/.test(name))
    .sort()
    .map(name => readFileSync('build-input/' + name));
  const bytes = zstdDecompressSync(Buffer.concat(parts));
  if (hash(bytes) !== expected) throw Error('Compressed missal differs from approved corpus');
  mkdirSync('assets', {recursive:true});
  writeFileSync(src, bytes, {flag:'wx'});
}
if (hash(readFileSync(src)) !== expected) throw Error('Unapproved assets/missal.db. Original preserved.');
const db = new DatabaseSync(src, {readOnly: true});
const verdict = verifyBible(db);
db.close();
if (!verdict.ok) throw Error(`Bible check ${verdict.check} failed: ${verdict.message}`);
mkdirSync('public', {recursive:true});
if (!existsSync(dst) || hash(readFileSync(dst)) !== expected) copyFileSync(src, dst);
if (hash(readFileSync(dst)) !== expected) throw Error('Public missal copy incomplete');
console.log('Approved corpus:', expected);

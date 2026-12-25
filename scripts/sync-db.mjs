// The packaged release corpus must be exactly the operator-provided database.
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, copyFileSync, writeFileSync, existsSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';

const expected = '9c35b030e7c228660d77acc1e82d7dbac2e4ba0e03e54ac9b0265d11ee05f57b';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const src = 'assets/missal.db';
const dst = 'public/missal.db';
if (!existsSync(src)) {
  const parts = Array.from({length:13}, (_,i) =>
    readFileSync('build-input/missal.db.zst.' + String(i).padStart(2, '0')));
  const bytes = zstdDecompressSync(Buffer.concat(parts));
  if (hash(bytes) !== expected) throw Error('Compressed missal differs from approved corpus');
  mkdirSync('assets', {recursive:true});
  writeFileSync(src, bytes, {flag:'wx'});
}
if (hash(readFileSync(src)) !== expected) throw Error('Unapproved assets/missal.db. Original preserved.');
mkdirSync('public', {recursive:true});
if (!existsSync(dst) || hash(readFileSync(dst)) !== expected) copyFileSync(src, dst);
if (hash(readFileSync(dst)) !== expected) throw Error('Public missal copy incomplete');
console.log('Approved December 17 missal:', expected);

/**
 * Copy the committed corpus (assets/missal.db) into public/ so the web dev
 * server and Vite build serve the same bytes the native build embeds.
 * public/missal.db is gitignored — assets/missal.db is the single source.
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { bootstrapDb } from './bootstrap-db.mjs';

const SRC = 'assets/missal.db';
const DST = 'public/missal.db';

mkdirSync('public', { recursive: true });
if (existsSync(SRC)) {
  copyFileSync(SRC, DST);
  console.log('synced ' + SRC + ' -> ' + DST + ' (' + statSync(DST).size + ' bytes)');
} else if (!existsSync(DST)) {
  console.log(SRC + ' not present — bootstrapping ' + DST + ' from vendored texts...');
  bootstrapDb(DST);
} else {
  console.log('using existing ' + DST + ' (' + statSync(DST).size + ' bytes)');
}

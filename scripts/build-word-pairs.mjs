/**
 * §L.50.4 — makes src/core/text/wordPairs.json from the approved assets/missal.db:
 * how strongly a Latin and an English word translate each other in this corpus.
 * Run by hand when the approved corpus changes: node scripts/build-word-pairs.mjs
 * It takes about three minutes.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { lineForms } from '../src/core/text/align.ts';

const DB = 'assets/missal.db';
const OUT = 'src/core/text/wordPairs.json';
const ROUNDS = 6;
const MIN_SCORE = 20;
const ARTICLES = new Set(['the', 'a', 'an']);

const latinStem = (w) => (w.length < 5 ? w : w.slice(0, Math.min(7, Math.max(4, w.length - 3))));
const englishStem = (w) => (w.length < 5 ? w : w.replace(/(?:ings|ing|ed|eth|est|es|s|ly|e)$/, ''));
const unique = (list) => [...new Set(list)];

/** Step 1 — the distinct line pairs, as lists of word forms. */
function linePairs() {
  const db = new DatabaseSync(DB, { readOnly: true });
  const rows = db.prepare(
    `SELECT t.latin, t.english FROM text_blocks t JOIN nodes n ON n.id = t.node_id
     WHERE t.latin IS NOT NULL AND t.english IS NOT NULL ORDER BY n.key`,
  );
  const seen = new Set();
  const pairs = [];
  for (const { latin, english } of rows.iterate()) {
    const la = latin.split('\n');
    const en = english.split('\n');
    if (la.length !== en.length) continue;
    la.forEach((line, i) => {
      const other = en[i];
      const key = `${line}\u0000${other}`;
      if (line.startsWith('!') || !line.trim() || !other.trim() || seen.has(key)) return;
      seen.add(key);
      pairs.push([lineForms(line), lineForms(other)]);
    });
  }
  db.close();
  return pairs;
}

/** Step 2 — IBM Model 1 from `sources` to `targets`: "s t" → [share, count]. */
function translationShares(sources, targets) {
  const sourceIds = new Map([['', 0]]);
  const targetIds = new Map();
  const idIn = (ids, word) => {
    if (!ids.has(word)) ids.set(word, ids.size);
    return ids.get(word);
  };
  const cellOf = new Map();
  const cellSource = [];
  const cellTarget = [];
  const lines = sources.map((line, i) => {
    const s = [0, ...line.map((w) => idIn(sourceIds, w))];
    return targets[i].map((w) => {
      const t = idIn(targetIds, w);
      return s.map((a) => {
        const key = a * 1e6 + t;
        let cell = cellOf.get(key);
        if (cell === undefined) {
          cell = cellSource.length;
          cellOf.set(key, cell);
          cellSource.push(a);
          cellTarget.push(t);
        }
        return cell;
      });
    });
  });
  let share = new Float64Array(cellSource.length).fill(1);
  let count = share;
  for (let round = 0; round < ROUNDS; round++) {
    count = new Float64Array(cellSource.length);
    for (const line of lines) {
      for (const cells of line) {
        let sum = 0;
        for (const c of cells) sum += share[c];
        for (const c of cells) count[c] += share[c] / sum;
      }
    }
    const total = new Float64Array(sourceIds.size);
    for (let c = 0; c < count.length; c++) total[cellSource[c]] += count[c];
    const next = new Float64Array(count.length);
    for (let c = 0; c < count.length; c++) next[c] = count[c] / total[cellSource[c]];
    share = next;
  }
  const sourceWords = [...sourceIds.keys()];
  const targetWords = [...targetIds.keys()];
  const out = new Map();
  for (let c = 0; c < count.length; c++) {
    if (cellSource[c] !== 0 && count[c] >= 0.5) {
      out.set(`${sourceWords[cellSource[c]]} ${targetWords[cellTarget[c]]}`, [share[c], count[c]]);
    }
  }
  return out;
}

/** Step 3 — the strength of each pair kept in both directions. */
function strengths(pairs, latinForm, englishForm) {
  const la = pairs.map(([l]) => unique(l.map(latinForm)));
  const en = pairs.map(([, e]) => unique(e.map(englishForm)));
  const forward = translationShares(la, en);
  const backward = translationShares(en, la);
  const out = new Map();
  for (const [key, [p, c1]] of forward) {
    const [l, e] = key.split(' ');
    const back = backward.get(`${e} ${l}`);
    if (!back) continue;
    const c = Math.min(c1, back[1]);
    out.set(key, (Math.sqrt(p * back[0]) * c) / (c + 1));
  }
  return out;
}

const pairs = linePairs();
const byForm = strengths(pairs, (w) => w, (w) => w);
const byStem = strengths(pairs, latinStem, englishStem);

// Step 5 — the score of every two forms that occur together.
const scored = new Map();
for (const [la, en] of pairs) {
  for (const l of unique(la)) {
    for (const e of unique(en)) {
      const key = `${l} ${e}`;
      if (ARTICLES.has(e) || scored.has(key)) continue;
      const strength = Math.max(byForm.get(key) ?? 0, byStem.get(`${latinStem(l)} ${englishStem(e)}`) ?? 0);
      scored.set(key, Math.round(100 * strength));
    }
  }
}
const table = {};
const english = new Set();
let kept = 0;
for (const key of [...scored.keys()].sort()) {
  const score = scored.get(key);
  if (score < MIN_SCORE) continue;
  const [l, e] = key.split(' ');
  (table[l] ??= []).push(`${e}:${score}`);
  english.add(e);
  kept++;
}
const la = Object.fromEntries(Object.entries(table).map(([l, list]) => [l, list.join(' ')]));
const source = createHash('sha256').update(readFileSync(DB)).digest('hex');
writeFileSync(OUT, `${JSON.stringify({ source, la })}\n`);
console.log(JSON.stringify({
  source, linePairs: pairs.length, latinWords: Object.keys(la).length, englishWords: english.size, wordPairs: kept,
}));

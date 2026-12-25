/**
 * Mass specials — DO-faithful port of missa/propers.pl `specials()` control
 * lines (`!*…`, `!&hook`) applied at read time with day + solemn context.
 *
 * Control lines never appear in output. When a skip flag/hook is true, lines
 * until the next blank line are omitted (DO behaviour).
 */

import type { DayInfo } from '../data/types.ts';
import { MASS_RUBRIC_TRANSLATIONS, MASS_PROPER_MARKERS, MASS_EMBEDDED_RUBRICS } from './massRubricTranslations.ts';

export interface MassSpecialsContext {
  /** Low Mass default; Solemn Mass when true (drives !*S / !*R / CheckPax). */
  solemn: boolean;
  /** Requiem / Mass of the Dead (Defunct|C9). */
  requiem: boolean;
  /** Passiontide: Quad5 or Quad6 Mon–Fri when temporal winner (DeTemporePassionis). */
  passiontide: boolean;
  /** Sunday (dayofweek == 0) — Credo/Gloria heuristics. */
  sunday: boolean;
  /** Winner path e.g. Sancti/… Tempora/… */
  winnerPath: string;
  /** Rank number when known (Credo ≥5 sanctoral). */
  rank: number;
  /** The day's title and class: "In Vigilia…", "infra Octavam…". */
  rankName: string;
  /** Rule blob from feast file when available (omit Gloria / no Credo / …). */
  rule: string;
  /** Season name for Advent/Lent/Paschaltide Gloria heuristics. */
  season: string;
  /** weekKey from DayInfo for Quad/Adv/Pasc checks. */
  weekKey: string;
}

export function isRequiemDay(day: DayInfo): boolean {
  const blob = [
    day.winner?.key ?? '',
    day.winner?.title ?? '',
    day.feastName ?? '',
    day.temporaPath ?? '',
  ].join(' ');
  return /Defunct|C9|Requiem|Dead|Defunctorum/i.test(blob);
}

/** DO DeTemporePassionis: Quad5 or Quad6 before Saturday, temporal winner. */
export function isPassiontideDay(day: DayInfo): boolean {
  const wk = day.weekKey ?? '';
  const path = day.winner?.key ?? day.temporaPath ?? '';
  const temporal = /Tempora/i.test(path) || !/Sancti\//i.test(path);
  if (!temporal) return false;
  if (/Quad5/i.test(wk) || /Quadp?5/i.test(path)) return true;
  if (/Quad6/i.test(wk) || /Quadp?6/i.test(path)) {
    const d = (day.weekday ?? '').toLowerCase();
    return d !== 'saturday' && d !== 'sabbato';
  }
  return false;
}

export function massSpecialsContextFromDay(
  day: DayInfo,
  opts: { solemn?: boolean; rule?: string } = {},
): MassSpecialsContext {
  const weekday = (day.weekday ?? '').toLowerCase();
  const sunday = weekday === 'sunday' || weekday === 'dominica';
  return {
    solemn: opts.solemn ?? false,
    requiem: isRequiemDay(day),
    passiontide: isPassiontideDay(day),
    sunday,
    winnerPath: day.winner?.key ?? day.temporaPath ?? '',
    rank: day.rank ?? 0,
    rankName: [day.winner?.title ?? day.feastName, day.winner?.rankClass].filter(Boolean).join(' '),
    rule: opts.rule ?? '',
    season: String(day.season ?? ''),
    weekKey: day.weekKey ?? '',
  };
}

/** The selected rubric's single reason for omitting the Greater Doxology. */
export type GloriaOmissionReason = {
  code: 'explicit' | 'requiem' | 'advent' | 'lent' | 'pre-lent' | 'feria';
  message: string;
};

/** null → Gloria prescribed; otherwise the actual deciding rule (DO gloriflag). */
export function gloriaOmissionReason(ctx: MassSpecialsContext): GloriaOmissionReason | null {
  if (/\bno\s+Gloria\b(?!\s+Patri)/i.test(ctx.rule)) {
    const temporal = /Tempora\//i.test(ctx.winnerPath) && !/Vigil/i.test(ctx.winnerPath + ctx.rule);
    let message = 'The selected Mass prescribes omission.';
    if (ctx.requiem) message = 'The selected Mass for the dead expressly omits the festive Gloria.';
    else if (temporal && (/Advent/i.test(ctx.season) || /Adv/i.test(ctx.weekKey))) {
      message = 'This Advent temporal Mass expressly omits the festive Gloria in preparation for Christmas.';
    } else if (temporal && (/Pre-Lent|Septuagesima/i.test(ctx.season) || /Quadp/i.test(ctx.weekKey))) {
      message = 'This Septuagesima temporal Mass expressly omits the festive Gloria.';
    } else if (temporal && (/Lent/i.test(ctx.season) || /Quad/i.test(ctx.weekKey))) {
      message = 'This Lenten temporal Mass expressly omits the festive Gloria.';
    } else if (temporal && !ctx.sunday && !/Paschal/i.test(ctx.season) && !/Pasc/i.test(ctx.weekKey)) {
      message = 'This ferial temporal Mass expressly omits the festive Gloria.';
    }
    return { code: 'explicit', message };
  }
  if (/\bGloria\b(?!\s+Patri)/i.test(ctx.rule)) return null;
  if (ctx.requiem) return { code: 'requiem', message: 'Omitted in Masses for the dead.' };
  if (/Sancti\//i.test(ctx.winnerPath)) return null;
  if (/Advent/i.test(ctx.season) || /Adv/i.test(ctx.weekKey)) {
    return { code: 'advent', message: 'Omitted in the Advent temporal Mass.' };
  }
  // Quadp (Septuagesima) must be checked before Quad (Lent).
  if (/Pre-Lent|Septuagesima/i.test(ctx.season) || /Quadp/i.test(ctx.weekKey)) {
    return { code: 'pre-lent', message: 'Omitted in the Septuagesima temporal Mass.' };
  }
  if (/Lent/i.test(ctx.season) || /Quad/i.test(ctx.weekKey)) {
    return { code: 'lent', message: 'Omitted in the Lenten temporal Mass.' };
  }
  if (/Paschal/i.test(ctx.season) || /Pasc/i.test(ctx.weekKey) || ctx.sunday) return null;
  return { code: 'feria', message: 'Omitted in this ordinary ferial Mass.' };
}

/** true → omit Gloria; the reason and eligibility cannot diverge. */
export function gloriaOmit(ctx: MassSpecialsContext): boolean {
  return gloriaOmissionReason(ctx) !== null;
}

/** The exact corpus heading, not the Gloria Patri or a descriptive rubric. */
export function isGloriaOmissionMarker(line: string): boolean {
  return /^\s*!+\s*Gloria\s*$/i.test(line);
}

/** One educational marker per bilingual Kyrie, preserving all other line indices. */
export function gloriaMarkerLocation(latin: string | null, english: string | null): { lang: 'latin' | 'english'; line: number } | null {
  const la = latin?.split('\n').findIndex(isGloriaOmissionMarker) ?? -1;
  if (la >= 0) return { lang: 'latin', line: la };
  const en = english?.split('\n').findIndex(isGloriaOmissionMarker) ?? -1;
  return en >= 0 ? { lang: 'english', line: en } : null;
}

/** true → omit Credo, decided as the source decides it: by the day's own
 * title and class, then by the Mass's own direction. `CredoDA` marks a feast
 * whose Creed was dropped in 1960. */
export function credoOmit(ctx: MassSpecialsContext): boolean {
  if (ctx.requiem || /no Credo|CredoDA/i.test(ctx.rule)) return true;
  if (/\bCredo\b/i.test(ctx.rule) || ctx.sunday) return false;
  if (ctx.rank >= 5 && /Sancti\//i.test(ctx.winnerPath) && !/Vigil/i.test(ctx.rankName)) return false;
  return !(/Octav/i.test(ctx.rankName) && !/post Octavam|Simplex/i.test(ctx.rankName));
}

/** Shared with the Mass teaching layer; never infer omission from missing text. */
export const introiboOmit = (ctx: MassSpecialsContext): boolean => ctx.requiem || ctx.passiontide;
export const lastGospelOmit = (ctx: MassSpecialsContext): boolean => /no Ultima Evangelium/i.test(ctx.rule);

const HOOKS: Record<string, (ctx: MassSpecialsContext) => boolean> = {
  Introibo: introiboOmit,
  GloriaM: (ctx) => gloriaOmit(ctx),
  Credo: (ctx) => credoOmit(ctx),
  placeattibi: () => false,
  CheckQuiDixisti: (ctx) => ctx.requiem || /no Qui Dixisti/i.test(ctx.rule),
  CheckPax: (ctx) => !ctx.solemn || ctx.requiem || /no Pax/i.test(ctx.rule),
  CheckBlessing: (ctx) => ctx.requiem || /no Benedictio/i.test(ctx.rule),
  CheckUltimaEv: lastGospelOmit,
};

function hookByName(name: string): ((ctx: MassSpecialsContext) => boolean) | undefined {
  const key = Object.keys(HOOKS).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? HOOKS[key] : undefined;
}

function evalSkipControl(line: string, ctx: MassSpecialsContext): boolean {
  let skip = false;
  const hookM = line.match(/!\*\&([A-Za-z]+)/);
  if (hookM) {
    const fn = hookByName(hookM[1]);
    if (fn) skip = fn(ctx);
  }
  if (/!\*[A-Z]*nD/i.test(line) && ctx.requiem) skip = true;
  if (/!\*S/i.test(line) && !ctx.solemn) skip = true;
  if (/!\*R/i.test(line) && ctx.solemn) skip = true;
  if (/!\*D/i.test(line) && !/!\*[A-Z]*nD/i.test(line) && !ctx.requiem) skip = true;
  return skip;
}

/**
 * Rubric/training provenance. Only the source location and available exact
 * translation are populated today; optional coordinates are affordances for
 * later role training, not inferred ceremonial instructions.
 */
export type MassRoleId = 'celebrans' | 'diaconus' | 'subdiaconus' | 'ministri' | 'laity'
  | 'acolyte' | 'mc' | 'thurifer' | 'crucifer' | 'lucifer' | 'music-director';
export interface MassRubricSource {
  sourceKey?: string;
  line: number;
  span?: { start: number; end: number };
  provenance?: string;
  category?: 'official-rubric' | 'source-instruction' | 'trainer-note';
}
export interface MassRubricCue {
  source: MassRubricSource;
  actors?: readonly MassRoleId[];
  massForms?: readonly ('lecta' | 'cantata' | 'sollemnis')[];
  rubricRegime?: string;
  edition?: string;
  station?: string;
  anchor?: string;
  timing?: 'before' | 'during' | 'after';
  order?: number;
  action?: string;
  response?: string;
  delivery?: 'sotto-voce' | 'audible' | 'chanted' | 'silent' | 'unknown';
  position?: string;
  orientation?: string;
  implement?: string;
  book?: string;
  reference?: string;
  previousCue?: string;
  nextCue?: string;
}
type DisplayKind = 'blank' | 'rubric' | 'citation' | 'marker' | 'prayer' | 'consecration';
export interface MassSourceLine {
  text: string;
  source: MassRubricSource;
  kind: DisplayKind;
  cue?: MassRubricCue;
  embeddedCues?: readonly MassRubricCue[];
}
export interface MassAlignedRow {
  latin?: MassSourceLine;
  english?: MassSourceLine;
}
export interface MassBilingualProjection {
  latin: string;
  english: string;
  rows: MassAlignedRow[];
}
const sourceTranslationRows = [...MASS_RUBRIC_TRANSLATIONS, ...MASS_PROPER_MARKERS.filter(r => r.kind === 'rubric')];
const sourceTranslation = new Map(sourceTranslationRows.map(r => [r.latin.trim().normalize('NFC'), r]));
sourceTranslation.set('!In Missis Defunctorum dicit:  Requiescant in pace.  Amen.', { sourceKey: 'section:Ordo/Missae#Conclusio', line: 4, latin: '!In Missis Defunctorum dicit:  Requiescant in pace.  Amen.', english: 'In Masses for the Dead he says: May they rest in peace. Amen.' });
for (const r of MASS_PROPER_MARKERS) {
  if (r.kind === 'rubric-continuation' && r.continuationLatin && r.continuationEnglish) {
    const latin = r.latin + ' ' + r.continuationLatin;
    const entry = { ...r, latin, english: r.english + ' ' + r.continuationEnglish };
    sourceTranslationRows.push(entry);
    sourceTranslation.set(latin, entry);
  }
}
const standaloneDirection = new Set(MASS_RUBRIC_TRANSLATIONS.map(r => r.latin.trim()).filter(t => t.startsWith('(')));
const knownEnglishStandaloneDirection = new Set(['(Spreading his hands over the oblation, he says:)']);
const literalKey = (line: string) => line.trim().normalize('NFC');

/** Exact internal macro labels; never conflate a spoken prayer with a rubric. */
function massLineKind(text: string): DisplayKind {
  const t = text.trim();
  if (!t || /^_+$/.test(t)) return 'blank';
  if (/^wait\d+$/i.test(t) || /^&[A-Za-z_]+$/.test(t)) return 'marker';
  if (isGloriaOmissionMarker(t) || /^!\[[^\]]+\]$/.test(t) || /^!!(?!\!)/.test(t)) return 'marker';
  if (/^!!!/.test(t)) return 'consecration';
  if (isScriptureCitationLine(t)) return 'citation';
  if (/^!/.test(t) || standaloneDirection.has(t) || knownEnglishStandaloneDirection.has(t)) return 'rubric';
  return 'prayer';
}

/** Filter each language from ITS actual control delimiters and keep provenance. */
function filterMassLines(
  text: string | null | undefined, ctx: MassSpecialsContext, sourceKey?: string,
): MassSourceLine[] {
  if (!text) return [];
  const lines = text.split('\n');
  const out: MassSourceLine[] = [];
  const append = (raw: string, line: number, kind = massLineKind(raw)) => {
    // `wait10` inside a line tells the source's own player to pause; it is
    // never read. Cue positions after it move back by its length.
    const pause = raw.match(/ ?wait\d+/i);
    const at = pause?.index ?? raw.length;
    const cut = pause?.[0].length ?? 0;
    const value = raw.slice(0, at) + raw.slice(at + cut);
    const moved = (position: number) => (position > at ? position - cut : position);
    const source: MassRubricSource = { sourceKey, line, provenance: 'Divinum Officium / canonical corpus', category: 'source-instruction' };
    const embeddedCues = MASS_EMBEDDED_RUBRICS.filter(r => r.sourceKey === sourceKey && r.line === line && value.includes(r.latin)).map(r => ({ source: { ...source, span: { start: moved(r.start), end: moved(r.end) } } }));
    out.push({ text: value, source, kind, ...(kind === 'rubric' ? { cue: { source } } : {}), ...(embeddedCues.length ? { embeddedCues } : {}) });
  };
  let i = 0;
  while (i < lines.length) {
    const line = i;
    const item = lines[i++];
    const continued = MASS_PROPER_MARKERS.find(r => r.kind === 'rubric-continuation' && r.sourceKey === sourceKey && r.latin.trim() === item.trim() && r.continuationLatin && lines[i]?.trim().startsWith(r.continuationLatin));
    if (continued?.continuationLatin) {
      append(item.trim() + ' ' + continued.continuationLatin, line, 'rubric');
      const rest = lines[i++].trim().slice(continued.continuationLatin.length).trim();
      if (rest) append(rest, line + 1, 'prayer');
      continue;
    }
    if (/^\s*!&[A-Za-z]+\s*$/.test(item)) continue;
    if (/^\s*!\*/.test(item)) {
      if (evalSkipControl(item, ctx)) {
        while (i < lines.length && !/^\s*$/.test(lines[i])) i += 1;
      } else {
        // The corpus's only asymmetric bilingual control is the Requiem
        // dismissal direction (Conclusio): the actual direction lives on
        // the same control line. Preserve it when the condition applies.
        const instruction = item.trim().match(/^!\*\S+\s+(.+)$/);
        if (instruction) append('!' + instruction[1], line);
      }
      continue;
    }
    const kind = massLineKind(item);
    if (kind === 'consecration') append(item.replace(/^\s*!!!\s*/, ''), line, kind);
    else if (kind === 'rubric' && !item.trimStart().startsWith('!')) append('!' + item.trim(), line, kind);
    else if (kind === 'blank' && item.trim()) append('', line, 'blank');
    else if (kind === 'marker' && /^(?:wait\d+|&[A-Za-z_]+)$/i.test(item.trim())) append('', line, 'marker');
    else append(item, line, kind);
  }
  return out;
}

/** Existing single-language API; no re-indexing via the opposite language. */
export function applyMassSpecials(text: string | null | undefined, ctx: MassSpecialsContext): string {
  return filterMassLines(text, ctx).map(l => l.text).join('\n');
}

function canonicalVoice(line: MassSourceLine, lang: 'la' | 'en'): string {
  const m = line.text.trim().match(/^([A-Z℣℟])\.\s*/u);
  if (!m) return '';
  if (m[1] === '℣' || m[1] === 'V') return 'priest';
  if (m[1] === '℟' || m[1] === 'R' || m[1] === 'M') return 'response';
  if (lang === 'la' && m[1] === 'S' || lang === 'en' && m[1] === 'P') return 'priest';
  if (lang === 'en' && m[1] === 'S') return 'response';
  return '';
}
function markerKey(text: string): string {
  return text.replace(/^\s*!+\s*/, '').trim().toLowerCase().replace(/^secreta$/, 'secret');
}

/** Structurally align source lines, not translation guesses. Forbid pairing
 * directions, citations, markers or stanza breaks with a spoken prayer. */
function matchScore(a: MassSourceLine, b: MassSourceLine): number {
  if (a.kind !== b.kind) return -1e6;
  if (a.kind === 'consecration') return 15;
  if (a.kind === 'marker') return markerKey(a.text) === markerKey(b.text) ? 10 : -1e6;
  if (a.kind === 'blank') return 5;
  if (a.kind === 'citation') return 5;
  if (a.kind === 'rubric') return 4;
  const av = canonicalVoice(a, 'la'), bv = canonicalVoice(b, 'en');
  const v = (t: string) => t.trim().match(/^\d+:\d+(?=\s)/)?.[0];
  const va = v(a.text), vb = v(b.text);
  if (va && vb) return va === vb ? 10 : -1e6;
  return av && bv ? av === bv ? 6 : 0 : 4;
}

function pairMassLines(a: MassSourceLine[], b: MassSourceLine[]): MassAlignedRow[] {
  if (!a.length) return b.map(english => ({ english }));
  if (!b.length) return a.map(latin => ({ latin }));
  // Already-parallel passages are the common case, and retain every index.
  if (a.length === b.length && a.every((line, i) => matchScore(line, b[i]) > 0)) {
    return a.map((latin, i) => ({ latin, english: b[i] }));
  }
  const n = a.length, m = b.length, width = m + 1, gap = -2;
  const dp = new Float64Array((n + 1) * width);
  const dirs = new Uint8Array(dp.length); // 1 = paired, 2 = Latin only, 3 = English only
  for (let i = 1; i <= n; i++) { dp[i * width] = i * gap; dirs[i * width] = 2; }
  for (let j = 1; j <= m; j++) { dp[j] = j * gap; dirs[j] = 3; }
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const k = i * width + j;
      const match = dp[k - width - 1] + matchScore(a[i - 1], b[j - 1]);
      const left = dp[k - width] + gap, right = dp[k - 1] + gap;
      if (match >= left && match >= right) { dp[k] = match; dirs[k] = 1; }
      else if (left >= right) { dp[k] = left; dirs[k] = 2; }
      else { dp[k] = right; dirs[k] = 3; }
    }
  }
  const rows: MassAlignedRow[] = [];
  let i = n, j = m;
  while (i || j) {
    const d = dirs[i * width + j];
    if (d === 1) rows.push({ latin: a[--i], english: b[--j] });
    else if (d === 2) rows.push({ latin: a[--i] });
    else rows.push({ english: b[--j] });
  }
  return rows.reverse();
}

/** Full source-faithful direction first, source's distinct explanatory text second. */
function supplementDirection(row: MassAlignedRow): MassAlignedRow {
  const latin = row.latin;
  if (!latin || latin.kind !== 'rubric') return row;
  const keys = [literalKey(latin.text), literalKey(latin.text.replace(/^!\(/, '('))];
  const sameSource = sourceTranslationRows.filter(r => r.sourceKey === latin.source.sourceKey && keys.includes(literalKey(r.latin)));
  const translated = sameSource.find(r => r.line === latin.source.line) ?? sameSource[0]
    ?? sourceTranslation.get(keys[0]) ?? sourceTranslation.get(keys[1]);
  if (!translated) return row; // unknown source direction stays visible, not fabricated
  const direct = translated.english.trim();
  const source = row.english?.text.replace(/^\s*!\s*/, '').trim() ?? '';
  const tidy = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  // Preserve distinct original commentary/instructions; avoid repeating
  // substantially identical directions twice.
  const a = tidy(direct), b = tidy(source);
  const words = new Set(a.split(' '));
  const unique = b.split(' ').filter(w => w && !words.has(w)).length;
  const additional = source && b !== tidy(latin.text) && a !== b && !a.includes(b) && !b.includes(a) && unique > Math.max(3, b.split(' ').length / 4);
  const body = additional ? direct + ' — ' + source : direct;
  const sourceRef: MassRubricSource = { sourceKey: translated.sourceKey, line: translated.line, provenance: 'Direct English translation of the canonical Latin direction' };
  const actualLatinSource = translated.sourceKey === latin.source.sourceKey ? { ...latin.source, line: translated.line } : latin.source;
  return { ...row, latin: { ...latin, source: actualLatinSource, cue: { ...latin.cue, source: actualLatinSource } }, english: { text: '!' + body, kind: 'rubric', source: row.english?.source ?? sourceRef, cue: { source: sourceRef } } };
}

/**
 * Source-aligned bilingual projection. Both text planes have a parallel
 * display row, while the row model retains each independent raw source
 * location. No opposite-language positional control mask is ever applied.
 */
export function applyMassSpecialsBilingual(
  latin: string | null | undefined,
  english: string | null | undefined,
  ctx: MassSpecialsContext,
  sourceKey?: string,
): MassBilingualProjection {
  const rows = pairMassLines(filterMassLines(latin, ctx, sourceKey), filterMassLines(english, ctx, sourceKey))
    .map(supplementDirection);
  return {
    latin: rows.some(r => r.latin?.kind !== 'marker' && r.latin?.text.trim()) ? rows.map(r => r.latin?.kind === 'marker' ? '' : r.latin?.text ?? '').join('\n') : '',
    english: rows.some(r => r.english?.kind !== 'marker' && r.english?.text.trim()) ? rows.map(r => r.english?.kind === 'marker' ? '' : r.english?.text ?? '').join('\n') : '',
    rows,
  };
}

/** True if a display line is a DO specials control (must never show). */
export function isSpecialsControlLine(line: string): boolean {
  return /^\s*!\*/.test(line) || /^\s*!&[A-Za-z]+\s*$/.test(line);
}

/** Scripture-shaped citation after leading ! (Ps., book+chapter). */
export function isScriptureCitationLine(line: string): boolean {
  if (!line.startsWith('!')) return false;
  if (isSpecialsControlLine(line)) return false;
  const body = line.slice(1).trim();
  return (
    /^(Ps\.?|Psalm|Psalmus|Matt|Marc|Luc|Ioan|John|Gen|Exod|Isa|Jer|Act|Rom|Cor|Gal|Eph|Phil|Col|Thess|Tim|Heb|Apoc|Apoc\.|Ap\.|Apocalypsis)\b/i.test(
      body,
    ) || /\d+[,:]\s*\d/.test(body)
  );
}

/** Display classification for a leading-! line after specials are applied. */
export type BangLineKind = 'suppress' | 'verse-ref' | 'rubric-text';

/**
 * Classify display markup without making any claim that two language lines
 * are duplicates. The leading ! is presentation syntax, not identity.
 */
export function classifyBangLine(line: string): BangLineKind | null {
  if (isGloriaOmissionMarker(line)) return 'suppress';
  if (/^\s*!!(?!\!)\s*(?:Secreta|Secret)\s*$/i.test(line)) return 'suppress';
  if (!line.trimStart().startsWith('!') || /^\s*!!!/.test(line)) return null;
  if (isSpecialsControlLine(line)) return 'suppress';
  if (isScriptureCitationLine(line)) return 'verse-ref';
  return 'rubric-text';
}

function normalizedBangLineBody(line: string): string {
  return line
    .slice(1)
    .normalize('NFC')
    .trim()
    .replace(/\s+/gu, ' ')
    .toLocaleLowerCase('en-US');
}

/**
 * Preserve a translated rubric/reference unless its visible body genuinely
 * duplicates the paired line. Controls and non-bang lines are never rendered
 * through the bang-line branch.
 */
export function shouldRenderPairedBangLine(line: string, counterpart?: string): boolean {
  const kind = classifyBangLine(line);
  if (!kind || kind === 'suppress') return false;

  const counterpartKind = counterpart === undefined ? null : classifyBangLine(counterpart);
  if (!counterpartKind || counterpartKind === 'suppress') return true;

  return normalizedBangLineBody(line) !== normalizedBangLineBody(counterpart!);
}


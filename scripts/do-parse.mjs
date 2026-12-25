/**
 * do-parse — parser + directive resolver for the vendored Divinum Officium
 * flat-text corpus (VENDORED/divinum-officium/web/www).
 *
 * Schema handled (see DOCS/CORPUS-SCHEMA.md):
 *   [Section]            section header, optional "(qualifier)" suffix
 *   !citation / !rubric  kept verbatim (reader styles "!" lines)
 *   @path:Section:xform  include directive (path empty = same file);
 *                        s/// replacement escapes are read the way Perl reads them
 *                        and a directive injected by a transform is resolved
 *   &Name / $Name        prayer/macro expansion from Ordo/Prayers.txt
 *   &psalm(N)            psalm inclusion from Psalterium/Psalmorum
 *   [Rank] a;;class;;num;;vide X   rank line with cross-reference
 *
 * Hiccoughs in the corpus (directives whose targets are missing) NEVER break
 * generation: each is resolved via fallbacks and logged through the FillLog
 * (→ DOCS/CORPUS-FILL-LOG.md).
 */

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// ── Fill log ────────────────────────────────────────────────────────
/** Collects every gap-fill / broken-directive event for the audit log. */
export class FillLog {
  constructor() {
    /** @type {{file:string,section:string,directive:string,resolution:string,source:string|null,citation:string|null,preview:string|null}[]} */
    this.entries = [];
  }
  add(entry) {
    this.entries.push(entry);
  }
  toMarkdown() {
    const head = [
      '# CORPUS FILL LOG',
      '',
      'Regenerated on every ingest. Each row is an internal directive in the vendored',
      'Divinum Officium corpus whose target was missing or malformed; generation never',
      'breaks — the content is filled from the listed source (or marked as a placeholder)',
      'and recorded here with its citation.',
      '',
      '| Source file | Section | Broken directive | Resolution | Filled from | Citation | Content (preview) |',
      '| --- | --- | --- | --- | --- | --- | --- |',
    ];
    const rows = this.entries.map((e) =>
      `| ${e.file} | ${e.section} | \`${(e.directive || '').replace(/\|/g, '\\|')}\` | ${e.resolution} | ${e.source ?? '—'} | ${e.citation ?? '—'} | ${(e.preview ?? '—').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 120)} |`,
    );
    return [...head, ...rows, '', `Total: ${this.entries.length} fill(s).`, ''].join('\n');
  }
}

// ── Low-level parsing ───────────────────────────────────────────────

const SECTION_RE = /^\[([^\]]+)\]\s*(?:\((.*)\))?\s*$/;

/**
 * Parse one DO flat-text file into ordered sections.
 * @returns {{name:string, qualifier:string|null, content:string}[]}
 */
export function parseDOFile(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const sections = [];
  let current = null;
  for (const line of lines) {
    const m = line.match(SECTION_RE);
    if (m) {
      if (current) current.content = current.lines.join('\n').replace(/\s+$/, '');
      current = { name: m[1].trim(), qualifier: m[2]?.trim() ?? null, lines: [] };
      sections.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) current.content = current.lines.join('\n').replace(/\s+$/, '');
  for (const s of sections) delete s.lines;
  return sections;
}

/** Parse a [Rank] line: "name;;class;;num;;extra (vide Cnn)". */
export function parseRank(content) {
  const firstLine = (content ?? '').split('\n')[0].trim();
  const fields = firstLine.split(';;');
  const name = fields[0]?.trim() || null;
  const rankClass = fields[1]?.trim() || null;
  const rankNum = Number.parseFloat(fields[2] ?? '') || 0;
  const videMatch = firstLine.match(/(?:vide|ex)\s+((?:Commune\/)?C\d+\w*(?:-\d+)?[a-z]*)/i);
  const vide = videMatch ? (videMatch[1].startsWith('Commune/') ? videMatch[1] : `Commune/${videMatch[1]}`) : null;
  return { name, rankClass, rankNum, vide };
}

/** Extract a "vide Commune/Cnn" reference from [Rule] content. */
export function ruleVide(content) {
  const m = (content ?? '').match(/(?:vide|ex)\s+((?:Commune\/)?C\d+\w*(?:-\d+)?[a-z]*)/i);
  if (!m) return null;
  return m[1].startsWith('Commune/') ? m[1] : `Commune/${m[1]}`;
}

// ── Corpus tree access ──────────────────────────────────────────────

/**
 * CorpusTree — file loader over the vendored DO www tree for one language,
 * with parse caching. Paths are DO-relative ("Tempora/Pent06-0",
 * "Commune/C4b", "Psalterium/Psalmorum/Psalm1") without ".txt".
 */
export class CorpusTree {
  /**
   * @param {string} wwwRoot  e.g. VENDORED/divinum-officium/web/www
   * @param {string} lang     "Latin" | "English" | …
   */
  constructor(wwwRoot, lang) {
    this.root = wwwRoot;
    this.lang = lang;
    /** @type {Map<string, {name:string,qualifier:string|null,content:string}[]|null>} */
    this.cache = new Map();
  }

  /** Absolute candidate paths for a DO-relative path, missa first. */
  candidates(path) {
    return [
      join(this.root, 'missa', this.lang, `${path}.txt`),
      join(this.root, 'horas', this.lang, `${path}.txt`),
    ];
  }

  exists(path) {
    return this.candidates(path).some((p) => existsSync(p));
  }

  /**
   * Parsed sections of a DO file, or null when absent in this language.
   * The same DO-relative path may exist in BOTH missa and horas with
   * different sections (e.g. Tempora/Adv1-0: Mass propers in missa,
   * office lessons in horas) — sections merge, missa winning collisions.
   */
  sections(path) {
    if (this.cache.has(path)) return this.cache.get(path);
    let parsed = null;
    for (const p of this.candidates(path)) {
      if (!existsSync(p)) continue;
      const secs = parseDOFile(readFileSync(p, 'utf8'));
      if (!parsed) {
        parsed = secs;
      } else {
        const have = new Set(parsed.map((s) => s.name));
        for (const s of secs) if (!have.has(s.name)) parsed.push(s);
      }
    }
    this.cache.set(path, parsed);
    return parsed;
  }

  section(path, name) {
    const secs = this.sections(path);
    if (!secs) return null;
    return secs.find((s) => s.name === name) ?? null;
  }

  /** Raw psalm text (verse lines) or null. */
  psalm(num) {
    const p = join(this.root, 'horas', this.lang, 'Psalterium', 'Psalmorum', `Psalm${num}.txt`);
    return existsSync(p) ? readFileSync(p, 'utf8').replace(/^\uFEFF/, '').replace(/\s+$/, '') : null;
  }
}

// ── Prayers (macro targets) ─────────────────────────────────────────

const normKey = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * Build the prayer lookup for one language: missa Ordo/Prayers.txt merged
 * over horas Psalterium/Common/Prayers.txt (missa wins on collision).
 */
export function loadPrayers(wwwRoot, lang) {
  const map = new Map();
  const sources = [
    join(wwwRoot, 'horas', lang, 'Psalterium', 'Common', 'Prayers.txt'),
    join(wwwRoot, 'missa', lang, 'Ordo', 'Prayers.txt'),
  ];
  for (const src of sources) {
    if (!existsSync(src)) continue;
    for (const s of parseDOFile(readFileSync(src, 'utf8'))) {
      map.set(normKey(s.name), s.content);
    }
  }
  return map;
}

// ── Directive resolution ────────────────────────────────────────────

const INCLUDE_RE = /^@([^:\n]*)(?::([^:\n]*))?(?::(.*))?$/;
const MACRO_RE = /^([&$])\s*([\p{L}\p{N} .'’()-]+?)\s*$/u;
const PSALM_MACRO_RE = /^[&$]psalm\((\d+[a-z]?)\)\s*$/i;
/** Deepest nesting of includes and macros before the recursion guard fires. */
const MAX_DEPTH = 6;

/**
 * Expand the replacement of an s/// transform the way Perl reads it.
 * `\n` is a newline and `\t` a tab; `\\` and `\/` are the literal characters.
 * `\u` and `\l` apply upper or lower case to the next character of what
 * follows (a `\d`, `$d` or plain character); `\U` and `\L` start an upper or
 * lower span that `\E` ends. `\1`–`\9` and `$1`–`$9` insert that capture
 * group, or '' when it took no part in the match. `\$` is a dollar sign,
 * any other `\c` is `c`, and a `$` not followed by a digit is `$`.
 *
 * @param {string} replacement  the text between the second and third `/`
 * @param {string[]} groups     capture groups 1…9 of the match ('' for undefined)
 * @returns {string}
 */
export function expandPerlReplacement(replacement, groups = []) {
  let span = null; // 'U' | 'L' | null — the open \U or \L span
  let next = null; // 'u' | 'l' | null — the pending one-character case change
  let out = '';
  const emit = (piece) => {
    if (!piece) return;
    let s = span === 'U' ? piece.toUpperCase() : span === 'L' ? piece.toLowerCase() : piece;
    if (next) s = (next === 'u' ? s[0].toUpperCase() : s[0].toLowerCase()) + s.slice(1);
    next = null;
    out += s;
  };
  for (let i = 0; i < replacement.length;) {
    const ch = replacement[i];
    if (ch === '\\') {
      const c = replacement[i + 1];
      if (c === undefined) { emit('\\'); break; }
      i += 2;
      if (c === 'n') emit('\n');
      else if (c === 't') emit('\t');
      else if (c === '\\') emit('\\');
      else if (c === '/') emit('/');
      else if (c === '$') emit('$');
      else if (c === 'u' || c === 'l') next = c;
      else if (c === 'U') span = 'U';
      else if (c === 'L') span = 'L';
      else if (c === 'E') span = null;
      else if (c >= '1' && c <= '9') emit(groups[Number(c) - 1] ?? '');
      else emit(c);
    } else if (ch === '$') {
      const d = replacement[i + 1];
      if (d >= '1' && d <= '9') { emit(groups[Number(d) - 1] ?? ''); i += 2; }
      else { emit('$'); i += 1; }
    } else {
      emit(ch);
      i += 1;
    }
  }
  return out;
}

/**
 * Apply a third-field transform of an include: a "1-4" line range, one or
 * more s/// substitutions, or a combination ("1 s/19-23/21-26/"). Each
 * substitution runs through a replacer function so the replacement is read
 * by expandPerlReplacement alone, never by JavaScript's own `$` patterns.
 */
export function applyTransform(text, xform, onFail) {
  if (!xform) return text;
  let rest = xform.trim();
  const range = rest.match(/^(\d+)(?:-(\d+))?\s*/);
  if (range) {
    const lines = text.split('\n');
    const a = Number(range[1]) - 1;
    const b = range[2] ? Number(range[2]) : a + 1;
    text = lines.slice(a, b).join('\n');
    rest = rest.slice(range[0].length);
  }
  while (rest.startsWith('s/')) {
    const sub = rest.match(/^s\/((?:[^/\\]|\\.)*)\/((?:[^/\\]|\\.)*)\/([gims]*)\s*/);
    if (!sub) break;
    try {
      text = text.replace(new RegExp(sub[1], sub[3] || undefined), (...args) => {
        const groups = args.slice(1, args.length - 2).map((g) => g ?? '');
        return expandPerlReplacement(sub[2], groups);
      });
    } catch {
      onFail?.(`bad s/// transform: ${rest}`);
    }
    rest = rest.slice(sub[0].length);
  }
  if (rest.trim()) onFail?.(`unrecognized transform tail: ${rest}`);
  return text;
}

/** Record a recursion-guard hit: the text is kept exactly as written. */
function logRecursionGuard(ctx) {
  ctx.fillLog.add({
    file: ctx.filePath, section: ctx.sectionName, directive: '(recursion guard)',
    resolution: 'placeholder', source: null, citation: null, preview: null,
  });
}

/**
 * Resolve directives inside a section's content: @includes, &/$ macros,
 * &psalm(n). Missing targets go through fallbacks and are logged; the
 * function NEVER throws for corpus hiccoughs.
 *
 * @param {object} ctx
 *   tree: CorpusTree, prayers: Map, fillLog: FillLog,
 *   filePath: string, sectionName: string, videPath: string|null,
 *   edges: (rel:'INCLUDES'|'EXPANDS', target:string, directive:string)=>void
 * @returns {{text:string, filled:boolean}}
 */
export function resolveContent(content, ctx, depth = 0) {
  if (depth > MAX_DEPTH) {
    logRecursionGuard(ctx);
    return { text: content, filled: true };
  }
  const out = resolveLines((content ?? '').split('\n'), ctx, depth);
  return { text: out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, ''), filled: out.filled };
}

/**
 * The per-line resolution loop shared by resolveContent and the include
 * branch: one output line per ordinary line, expanded text per directive.
 *
 * @param {string[]} lines
 * @param {object} ctx   see resolveContent
 * @param {number} depth
 * @returns {string[] & {filled: boolean}}  the output lines; `filled` is
 *   true once any line needed a fallback or hit the recursion guard
 */
function resolveLines(lines, ctx, depth) {
  const out = /** @type {string[] & {filled: boolean}} */ ([]);
  out.filled = false;
  if (depth > MAX_DEPTH) {
    logRecursionGuard(ctx);
    out.push(...lines);
    out.filled = true;
    return out;
  }
  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    // &psalm(n)
    const pm = line.match(PSALM_MACRO_RE);
    if (pm) {
      const psalm = ctx.tree.psalm(pm[1]);
      if (psalm !== null) {
        out.push(`!Ps ${pm[1]}`);
        out.push(psalm);
        ctx.edges?.('EXPANDS', `Psalterium/Psalmorum/Psalm${pm[1]}`, line);
      } else {
        out.push(`!Ps ${pm[1]}`);
        out.push(`[Psalmus ${pm[1]} — textus deest]`);
        ctx.fillLog.add({
          file: ctx.filePath, section: ctx.sectionName, directive: line,
          resolution: 'placeholder', source: null, citation: `Ps ${pm[1]}`, preview: null,
        });
        out.filled = true;
      }
      continue;
    }

    // @include
    const inc = line.match(INCLUDE_RE);
    if (inc && line.startsWith('@')) {
      const targetPath = inc[1]?.trim() ? inc[1].trim() : ctx.filePath;
      const wanted = inc[2]?.trim() ? inc[2].trim() : ctx.sectionName;
      const xform = inc[3]?.trim() || null;
      const res = resolveInclude(targetPath, wanted, xform, line, ctx, depth);
      if (xform) {
        // The transform may inject a directive (`s/…/&Gloria/`): resolve the
        // transformed text again as if it were written in the included
        // section, one level deeper.
        const inner = resolveLines(res.text.split('\n'), { ...ctx, filePath: res.path, sectionName: wanted }, depth + 1);
        out.push(inner.join('\n'));
        out.filled = out.filled || inner.filled;
      } else {
        out.push(res.text);
      }
      out.filled = out.filled || res.filled;
      continue;
    }

    // &Name / $Name prayer macro
    const mac = line.match(MACRO_RE);
    if (mac && !line.startsWith('!')) {
      const key = normKey(mac[2]);
      const prayer = ctx.prayers.get(key);
      if (prayer !== undefined) {
        const inner = resolveContent(prayer, { ...ctx, sectionName: `${ctx.sectionName}→${mac[2]}` }, depth + 1);
        out.push(inner.text);
        out.filled = out.filled || inner.filled;
        ctx.edges?.('EXPANDS', `Prayers#${mac[2].trim()}`, line);
      } else {
        // Unknown macro (engine function like &Deusinadjutorium etc.) — keep
        // the marker as an italic rubric rather than losing information.
        out.push(`![${mac[2].trim()}]`);
        ctx.fillLog.add({
          file: ctx.filePath, section: ctx.sectionName, directive: line,
          resolution: 'kept-as-rubric-marker', source: null, citation: null, preview: null,
        });
      }
      continue;
    }

    out.push(rawLine);
  }
  return out;
}

/**
 * Resolve one @include with the V0.7 fallback chain.
 * @returns {{text:string, filled:boolean, path:string}}  `path` is the file
 *   actually included (the requested path when a fallback answered instead)
 */
function resolveInclude(targetPath, wanted, xform, directive, ctx, depth) {
  const tryPaths = [targetPath];
  // Monastic/Cistercian/OP tree references missing from the snapshot fall
  // back to the Roman-tree equivalent (TemporaM/x → Tempora/x, …).
  const roman = targetPath.replace(/^(Tempora|Sancti|Commune)(M|Cist|OP)\//, '$1/');
  if (roman !== targetPath) tryPaths.push(roman);
  if (ctx.videPath && targetPath !== ctx.videPath) tryPaths.push(ctx.videPath);

  for (const p of tryPaths) {
    const sec = ctx.tree.section(p, wanted);
    if (sec) {
      ctx.edges?.('INCLUDES', `${p}#${wanted}`, directive);
      const inner = resolveContent(sec.content, { ...ctx, filePath: p, sectionName: wanted }, depth + 1);
      const text = applyTransform(inner.text, xform, (why) =>
        ctx.fillLog.add({
          file: ctx.filePath, section: ctx.sectionName, directive,
          resolution: `transform-skipped (${why})`, source: p, citation: null, preview: null,
        }),
      );
      if (p !== targetPath) {
        ctx.fillLog.add({
          file: ctx.filePath, section: ctx.sectionName, directive,
          resolution: 'filled-from-commune', source: `${p}#${wanted}`, citation: firstCitation(text), preview: text,
        });
        return { text, filled: true, path: p };
      }
      return { text, filled: inner.filled, path: p };
    }
  }

  // Scripture fallback: directive carries a citation we can serve from the
  // vendored Vulgate / Douay-Rheims (see scripts/scripture.mjs).
  if (ctx.scripture) {
    const cit = ctx.scripture.lookupByHint(`${targetPath}#${wanted}`, ctx.tree.lang);
    if (cit) {
      ctx.fillLog.add({
        file: ctx.filePath, section: ctx.sectionName, directive,
        resolution: 'filled-from-scripture', source: cit.source, citation: cit.citation, preview: cit.text,
      });
      return { text: `!${cit.citation}\n${cit.text}`, filled: true, path: targetPath };
    }
  }

  // Placeholder — never break generation.
  ctx.fillLog.add({
    file: ctx.filePath, section: ctx.sectionName, directive,
    resolution: 'placeholder', source: null, citation: null, preview: null,
  });
  return { text: `![${wanted} — ${targetPath} (textus deest)]`, filled: true, path: targetPath };
}

/** First "!Citation" line of a text, for the fill log. */
export function firstCitation(text) {
  const m = (text ?? '').match(/^!\s*(.+)$/m);
  return m ? m[1].trim() : null;
}

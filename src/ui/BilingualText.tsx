/**
 * BilingualText — shared bilingual renderer (§7.7, CHECKLIST BK.1/BK.2).
 * Extracted from ReaderView's internal TextBlock and generalized:
 *
 *  - `TextLines` is the low-level single-language block (byte-identical DOM
 *    semantics to the old TextBlock: `span[data-line]`, `.xlate-echo` on
 *    echoed lines, annotation quotes as `mark.ann`, `!`-refs as `.verse-ref`).
 *  - `layout='columns'` renders the classic two-pane `.bilingual` grid.
 *  - `layout='interleaved'` (mobile, `useNarrow`) zips the line-parallel
 *    corpus into `.il-pair` rows: Latin first (`.il-la`), its English
 *    directly beneath (`.il-en`); NULL English → Latin-only pair.
 *
 * Echo accepts a line RANGE (`echoLine`..`echoTo`) so the selection-range
 * echo (BK.2) can light every counterpart line; a single-line echo is a
 * one-line range. Dialogue voice markers (V./R./℣./℟./P./S.) are wrapped in
 * `.dialogue-p` / `.dialogue-s` spans via `dialogueClass` (render-only).
 *
 * Annotation highlights are anchored by exact `{lang,line,start,end}` ranges
 * (`marks`), so a highlight marks the ONE passage the user selected — not
 * every identical word. `quotes` (content-string matching) is retained only
 * for sidecar highlights and rangeless legacy annotations.
 *
 * A line may hide stored characters: a verse prefix drawn as a small number,
 * and the initial-letter mark of Mass and Office texts (`initialMarks`,
 * §L.50.2). `data-hidden` and `data-body` on the line let the reader turn
 * screen positions back into stored ones (§L.50.3).
 *
 * `lights` are the hovered word, its phrase and their counterparts (§L.54.3).
 * They sit inside a line's other marks, and take the place of the line echo.
 */

import { Fragment, useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { dialogueClass } from '../core/text/dialogue.ts';
import { INITIAL_MARK } from '../core/text/initialMark.ts';
import type { TextRun } from '../core/text/align.ts';
import type { LineLight } from '../core/text/phrases.ts';
import { classifyBangLine, shouldRenderPairedBangLine, isGloriaOmissionMarker, gloriaMarkerLocation, type GloriaOmissionReason } from '../core/liturgy/massSpecials.ts';
import GloriaOmissionControl from './GloriaOmission.tsx';
import type { AnnotationColor, AnnotationRange } from '../core/annotations/store.ts';
import type { KaraokeHighlightRange } from '../core/tts/types.ts';
import { sanitizeHtml } from '../core/ui/sanitizeHtml.ts';
import { MASS_EMBEDDED_RUBRICS, MASS_ENGLISH_EMBEDDED_RUBRICS } from '../core/liturgy/massRubricTranslations.ts';

/**
 * A margin-note callout rendered just BELOW the line carrying its highlight
 * (in flow — never overlays surrounding text), tied to it with a ✎
 * reference mark. `key` dedupes the Latin/English pair of one annotation in
 * interleaved layout.
 */
export interface NoteCallout {
  key: string;
  lang: 'latin' | 'english';
  line: number;
  html: string;
  color: AnnotationColor;
}

export interface SelectionEcho {
  lang: 'latin' | 'english';
  line: number;
  /** The matching words, as positions in the stored line. */
  runs: TextRun[];
}

/** Leading versicle/response marker (must match dialogue.ts detection). */
const DIALOGUE_MARKER = /^\s*(?:V|℣|P|R|℟|S)\./u;

/** matchMedia width probe driving the interleave switch. SSR-safe. */
export function useNarrow(px = 1100): boolean {
  const query = `(max-width: ${px}px)`;
  const [narrow, setNarrow] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const onChange = () => setNarrow(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return narrow;
}

/** What of a stored line is drawn, and from where (§L.50.2, §L.50.3). */
interface LineLead {
  /** The verse number, when the line begins with "chapter:verse ". */
  verse: string | null;
  /** Stored position where the text begins. */
  body: number;
}

function lineLead(line: string, initialMarks: boolean): LineLead {
  const verse = /^\d+:(\d+)(?=\s)\s/.exec(line);
  const consumed = verse?.[0].length ?? 0;
  const mark = initialMarks ? INITIAL_MARK.exec(line.slice(consumed))?.[0].length ?? 0 : 0;
  return { verse: verse?.[1] ?? null, body: consumed + mark };
}

/** The attributes that keep positions true on a line that hides characters. */
function positionProps(line: string, initialMarks: boolean, noVerseNum = false) {
  const { verse, body } = lineLead(line, initialMarks);
  if (!body) return {};
  const drawn = verse && !noVerseNum ? verse.length + 1 : 0;
  return { 'data-hidden': body - drawn, 'data-body': body };
}

/** A line with nothing left once its initial-letter mark is hidden. */
const isBlankLine = (line: string, initialMarks: boolean) => {
  const rest = initialMarks ? line.replace(INITIAL_MARK, '').trim() : line.trim();
  return !rest || (initialMarks && rest === '~');
};

/** A marked stretch of a line's body and the element drawn around it. */
interface BodyMark extends TextRun {
  draw: (text: ReactNode, key: string) => ReactElement;
}

/** Cuts a stretch of the body at the edges of the hover lights; the word wins over its phrase. */
function litText(body: string, start: number, end: number, phrases: TextRun[], words: TextRun[], quiet: boolean): ReactNode {
  const inside = (list: TextRun[], at: number) => list.some((r) => r.start <= at && at < r.end);
  const edges = [...new Set([start, end, ...[...phrases, ...words].flatMap((r) => [r.start, r.end])])]
    .filter((at) => at >= start && at <= end)
    .sort((x, y) => x - y);
  const pieces = edges.slice(1).map((to, i): ReactNode => {
    const from = edges[i];
    const className = inside(words, from) ? 'hover-word' : inside(phrases, from) ? 'hover-phrase' : null;
    const text = body.slice(from, to);
    return className ? <span className={quiet ? undefined : className} key={`h-${from}`}>{text}</span> : text;
  });
  return pieces.length === 1 ? pieces[0] : pieces;
}

/** The stretches of the body that no mark covers yet. */
function gapsBetween(marks: TextRun[], length: number): TextRun[] {
  const gaps: TextRun[] = [];
  let cursor = 0;
  for (const m of [...marks].sort((x, y) => x.start - y.start)) {
    if (m.start > cursor) gaps.push({ start: cursor, end: m.start });
    cursor = m.end;
  }
  if (cursor < length) gaps.push({ start: cursor, end: length });
  return gaps;
}

/**
 * Render one display line: optional verse number and dialogue-voice span, then
 * the body. Every decoration of the body is first worked out as ranges, and
 * the text is then cut once (§L.54.3).
 *
 * `ranges`, `echo`, `karaoke` and `light` are character offsets of the FULL
 * stored line; `shift` maps them into the drawn `body`. Marks never overlap.
 */
function renderLine(
  line: string,
  quotes: string[],
  lineKey: number,
  ranges?: Pick<AnnotationRange, 'start' | 'end' | 'color' | 'annotationId'>[],
  opts?: { noVerseNum?: boolean; initialMarks?: boolean; karaoke?: TextRun; echo?: TextRun[]; light?: LineLight },
): ReactNode[] {
  const out: ReactNode[] = [];
  // Verse numbering: a leading "Chapter:Verse " (e.g. psalm "98:1 "). The
  // chapter/psalm number is shown ONCE in the section title, so here only the
  // verse number is rendered — as a superscript — and the chapter prefix is
  // dropped (fixes the "98:1 / 98:2 / 98:3 …" repetition). In the interleaved
  // layout the pair shows the number ONCE (Latin is normative): the English
  // half consumes its prefix for coordinate parity but renders no <sup>.
  const lead = lineLead(line, opts?.initialMarks ?? false);
  if (lead.verse && !opts?.noVerseNum) {
    out.push(<sup className="vnum" key={`vn-${lineKey}`}>{lead.verse}</sup>);
    out.push(' ');
  }
  let shift = lead.body;
  let body = line.slice(shift);
  const voice = dialogueClass(body);
  if (voice) {
    const m = body.match(DIALOGUE_MARKER);
    if (m) {
      out.push(
        <span className={voice} key={`v-${lineKey}`}>
          {m[0]}
        </span>,
      );
      body = body.slice(m[0].length);
      shift += m[0].length;
    }
  }
  /** Stored ranges as ranges of the drawn body, in order; hidden characters fall away. */
  const inBody = <R extends TextRun>(list: R[]): R[] =>
    list
      .map((r) => ({ ...r, start: Math.max(0, r.start - shift), end: r.end - shift }))
      .filter((r) => r.end <= body.length && r.end > r.start)
      .sort((a, b) => a.start - b.start);
  // The line being read aloud carries nothing of the hover (§L.45.9, §L.54.3).
  const light = opts?.karaoke ? undefined : opts?.light;
  const litPhrases = light?.phrase ? inBody([light.phrase]) : [];
  const litWords = light ? inBody(light.words) : [];
  /** The body with these marks, and with rubrics in what they leave free. */
  const drawBody = (marks: BodyMark[]): ReactNode[] => {
    const all = [...marks, ...inlineRubrics(body, gapsBetween(marks, body.length))].sort((a, b) => a.start - b.start);
    const text = (from: number, to: number) => litText(body, from, to, litPhrases, litWords, light?.quiet ?? false);
    let cursor = 0;
    for (const m of all) {
      if (m.start > cursor) out.push(<Fragment key={`t-${cursor}`}>{text(cursor, m.start)}</Fragment>);
      out.push(m.draw(text(m.start, m.end), `m-${lineKey}-${m.start}`));
      cursor = m.end;
    }
    if (cursor < body.length) out.push(<Fragment key={`t-${cursor}`}>{text(cursor, body.length)}</Fragment>);
    return out;
  };

  const kStart = opts?.karaoke ? opts.karaoke.start - shift : -1;
  const kEnd = opts?.karaoke ? opts.karaoke.end - shift : -1;
  if (opts?.karaoke && kStart >= 0 && kEnd <= body.length && kEnd > kStart) {
    return drawBody([{
      start: kStart, end: kEnd,
      draw: (text, key) => <mark className="karaoke-word active" data-karaoke="active" key={key}>{text}</mark>,
    }]);
  }
  // The live echo owns its line: highlights are not drawn beneath it.
  if (opts?.echo) {
    return drawBody(inBody(opts.echo).map((r) => ({
      start: r.start, end: r.end,
      draw: (text, key) => <mark className="selection-echo" key={key}>{text}</mark>,
    })));
  }
  const marks: BodyMark[] = [];
  let covered = 0;
  for (const r of inBody(ranges ?? [])) {
    if (r.start < covered) continue; // overlap or duplicate; skip
    marks.push({
      start: r.start, end: r.end,
      draw: (text, key) => <mark className="ann" data-ink={r.color} data-annotation={r.annotationId} key={key}>{text}</mark>,
    });
    covered = r.end;
  }
  for (const q of quotes) {
    if (!q) continue;
    for (const gap of gapsBetween(marks, body.length)) {
      const free = body.slice(gap.start, gap.end);
      for (let at = free.indexOf(q); at >= 0; at = free.indexOf(q, at + q.length)) {
        marks.push({
          start: gap.start + at, end: gap.start + at + q.length,
          draw: (text, key) => <mark className="ann" key={key}>{text}</mark>,
        });
      }
    }
  }
  return drawBody(marks);
}

const embeddedSourcePhrases = new Set([
  ...MASS_EMBEDDED_RUBRICS.map(r => r.latin),
  ...MASS_ENGLISH_EMBEDDED_RUBRICS,
]);
/** Only source-audited parentheses become directions; scripture references,
 * alternative spoken words and editorial parentheses remain prayer text. */
function inlineRubrics(body: string, gaps: TextRun[]): BodyMark[] {
  return gaps.flatMap((gap) =>
    [...body.slice(gap.start, gap.end).matchAll(/\([^()]+\)/g)]
      .filter((m) => embeddedSourcePhrases.has(m[0]))
      .map((m): BodyMark => ({
        start: gap.start + m.index, end: gap.start + m.index + m[0].length,
        draw: (text, key) => <span key={key} className="rubric-text inline-rubric">{text}</span>,
      })),
  );
}
function missingInlineRubrics(latin: string | undefined, english: string | undefined): string[] {
  if (!latin) return [];
  const translated = [...new Set(MASS_EMBEDDED_RUBRICS.filter(r => latin.includes(r.latin)).map(r => r.english))];
  // Existing English glosses remain visible as source text. Supplement only
  // when source English has fewer directions than its Latin counterpart.
  const visible = [...(english ?? '').matchAll(/\([^()]+\)/g)].filter(m => embeddedSourcePhrases.has(m[0])).length;
  return visible >= translated.length ? [] : translated;
}
function InlineEnglishDirections({ latin, english }: { latin?: string; english?: string }) {
  const missing = missingInlineRubrics(latin, english);
  return missing.length ? <span className="rubric-text inline-rubric-translation" lang="en">{`Directions within this passage: ${missing.join(' ')}`}</span> : null;
}

const inRange = (i: number, from?: number, to?: number) =>
  from !== undefined && i >= from && i <= (to ?? from);

const lightFor = (lights: LineLight[] | undefined, lang: 'latin' | 'english' | undefined, line: number) =>
  lights?.find((l) => l.lang === lang && l.line === line);

/** Whether a phrase is lit in this line of either language; the line echo then steps back (§L.54.3). */
const hasLitPhrase = (lights: LineLight[] | undefined, line: number) =>
  Boolean(lights?.some((l) => l.line === line && l.phrase && !l.quiet));

/** Ranges for one line of one language (body-relative `start/end` only). */
function rangesForLine(marks: AnnotationRange[] | undefined, lang: 'latin' | 'english', line: number): { start: number; end: number }[] | undefined {
  if (!marks || !marks.length) return undefined;
  const rs = marks.filter((m) => m.lang === lang && m.line === line);
  return rs.length ? rs : undefined;
}

/**
 * Low-level single-language block — the old ReaderView TextBlock, verbatim
 * DOM semantics, with echo generalized to a line range (`echoLine`..`echoTo`;
 * omitting `echoTo` keeps the historic single-line behavior).
 */
export function TextLines({
  gloriaOmission,
  suppressGloriaMarker,
  counterpartLatin,
  text,
  quotes,
  echoLine,
  echoTo,
  selectionEcho,
  lights,
  lang,
  marks,
  notes,
  karaokeWord,
  initialMarks = false,
}: {
  /** Hide the source's initial-letter marks (Mass and Office texts, §L.50.2). */
  initialMarks?: boolean;
  gloriaOmission?: GloriaOmissionReason | null;
  suppressGloriaMarker?: boolean;
  counterpartLatin?: string | null;
  text: string;
  quotes: string[];
  echoLine?: number;
  echoTo?: number;
  selectionEcho?: SelectionEcho;
  /** Hover lights of both languages; only this block's are drawn. */
  lights?: LineLight[];
  /** Language of this block, used to filter `marks`. Required when `marks` is set. */
  lang?: 'latin' | 'english';
  /** Exact-range annotation marks to render (authoritative highlight anchor). */
  marks?: AnnotationRange[];
  /** Margin-note callouts, rendered in flow just below their line. */
  notes?: NoteCallout[];
  /** Active Kokoro-82M karaoke word highlight range (English lines only). */
  karaokeWord?: KaraokeHighlightRange | null;
}) {
  const lines = text.split('\n');
  const counterpartLines = counterpartLatin?.split('\n') ?? [];
  return (
    <p>
      {lines.map((line, i) => {
        if (gloriaOmission && isGloriaOmissionMarker(line)) {
          return suppressGloriaMarker || i !== lines.findIndex(isGloriaOmissionMarker)
            ? null : <GloriaOmissionControl key={i} reason={gloriaOmission} />;
        }
        const kind = classifyBangLine(line);
        if (kind) {
          if (kind === 'suppress') return null;
          return (
            <span className={kind} key={i}>
              {line.trimStart().slice(1).trimStart()}
            </span>
          );
        }
        if (isBlankLine(line, initialMarks)) return null;
        const echoed = inRange(i, echoLine, echoTo) && !hasLitPhrase(lights, i);
        const lineNotes = lang ? (notes ?? []).filter((n) => n.lang === lang && n.line === i) : [];
        const lineKaraoke =
          lang === 'english' && karaokeWord && karaokeWord.line === i
            ? { start: karaokeWord.start, end: karaokeWord.end }
            : undefined;

        const content = renderLine(line, quotes, i, lang ? rangesForLine(marks, lang, i) : undefined, {
          initialMarks,
          karaoke: lineKaraoke,
          echo: selectionEcho?.line === i ? selectionEcho.runs : undefined,
          light: lightFor(lights, lang, i),
        });

        return (
          <Fragment key={i}>
            <span data-line={i} {...positionProps(line, initialMarks)} className={`${i % 2 ? 'v-odd' : 'v-even'}${echoed ? ' xlate-echo' : ''}`}>
              {content}
              {lineNotes.length > 0 && <sup className="ann-ref" title="Margin note below">✎</sup>}
              {i < lines.length - 1 ? '\n' : ''}
            </span>
            {lang === 'english' && <InlineEnglishDirections latin={counterpartLines[i]} english={line} />}
            {lineNotes.map((n) => (
              <span
                key={n.key}
                className={`ann-callout ck-content c-${n.color}`}
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(n.html) }}
              />
            ))}
          </Fragment>
        );
      })}
    </p>
  );
}

export default function BilingualText({
  gloriaOmission,
  latin,
  english,
  quotes,
  echoLine,
  echoTo,
  layout,
  selectionEcho,
  lights,
  marks,
  notes,
  karaokeWord,
  initialMarks = false,
}: {
  /** Hide the source's initial-letter marks (Mass and Office texts, §L.50.2). */
  initialMarks?: boolean;
  gloriaOmission?: GloriaOmissionReason | null;
  latin: string | null;
  english: string | null;
  quotes?: string[];
  echoLine?: number;
  /** End of the echoed line range (inclusive); defaults to `echoLine`. */
  echoTo?: number;
  layout: 'columns' | 'interleaved';
  selectionEcho?: SelectionEcho;
  lights?: LineLight[];
  /** Exact-range annotation marks, rendered in whichever language/line they fall on. */
  marks?: AnnotationRange[];
  /** Margin-note callouts, rendered in flow just below their line. */
  notes?: NoteCallout[];
  /** Active Kokoro-82M karaoke highlight range on English text. */
  karaokeWord?: KaraokeHighlightRange | null;
}) {
  const q = quotes ?? [];
  const marker = gloriaOmission ? gloriaMarkerLocation(latin, english) : null;

  if (layout === 'columns') {
    return (
      <div className="bilingual">
        <div className="latin" lang="la">
          <span className="lang-tag">Latine</span>
          {latin ? <TextLines gloriaOmission={gloriaOmission} text={latin} quotes={q} echoLine={echoLine} echoTo={echoTo} selectionEcho={selectionEcho?.lang === 'latin' ? selectionEcho : undefined} lights={lights} lang="latin" marks={marks} notes={notes} initialMarks={initialMarks} /> : <p style={{ opacity: 0.5 }}>—</p>}
        </div>
        <div className="english" lang="en">
          <span className="lang-tag">English</span>
          {english ? <TextLines gloriaOmission={gloriaOmission} suppressGloriaMarker={marker?.lang === 'latin'} counterpartLatin={latin} text={english} quotes={q} echoLine={echoLine} echoTo={echoTo} selectionEcho={selectionEcho?.lang === 'english' ? selectionEcho : undefined} lights={lights} lang="english" marks={marks} notes={notes} karaokeWord={karaokeWord} initialMarks={initialMarks} /> : <p style={{ opacity: 0.5 }}>—</p>}
        </div>
      </div>
    );
  }

  // ── Interleaved: zip the line-parallel corpus into Latin-first pairs ──
  const laLines = latin ? latin.split('\n') : [];
  const enLines = english ? english.split('\n') : [];
  const count = Math.max(laLines.length, enLines.length);
  return (
    <div className="bilingual interleaved">
      {Array.from({ length: count }, (_, i) => {
        const la = laLines[i];
        const en = enLines[i];
        const laKind = la !== undefined ? classifyBangLine(la) : null;
        const enKind = en !== undefined ? classifyBangLine(en) : null;
        const laGloria = gloriaOmission && la !== undefined && isGloriaOmissionMarker(la);
        const enGloria = gloriaOmission && en !== undefined && isGloriaOmissionMarker(en);
        const visibleLa = la !== undefined && !isBlankLine(la, initialMarks) && laKind !== 'suppress';
        const visibleEn = en !== undefined && !isBlankLine(en, initialMarks) && enKind !== 'suppress';
        if (!visibleLa && !visibleEn && !laGloria && !enGloria) return null;
        const rubricOnly = (laKind === 'rubric-text' || enKind === 'rubric-text') &&
          (!visibleLa || laKind === 'rubric-text') && (!visibleEn || enKind === 'rubric-text');
        const echoed = inRange(i, echoLine, echoTo) && !hasLitPhrase(lights, i);
        const laSelectionEcho = selectionEcho?.lang === 'latin' && selectionEcho.line === i ? selectionEcho : undefined;
        const enSelectionEcho = selectionEcho?.lang === 'english' && selectionEcho.line === i ? selectionEcho : undefined;
        const laMarks = rangesForLine(marks, 'latin', i);
        const enMarks = rangesForLine(marks, 'english', i);
        // One callout per annotation even when the pair carries both the
        // Latin range and its English counterpart.
        const rowNotes: NoteCallout[] = [];
        let rowKey: string | null = null;
        for (const n of notes ?? []) {
          if (n.line !== i || n.key === rowKey) continue;
          rowKey = n.key;
          rowNotes.push(n);
        }

        return (
          <p className={`il-pair ${i % 2 ? 'v-odd' : 'v-even'}${rubricOnly ? ' rubric-only' : ''}`} key={i}>
            {la !== undefined && (visibleLa || laGloria) &&
              (laGloria && gloriaOmission ? (
                marker?.lang === 'latin' && marker.line === i ? <GloriaOmissionControl reason={gloriaOmission} /> : null
              ) : laKind ? (
                <span className={laKind} lang="la">{la.trimStart().slice(1).trimStart()}</span>
              ) : (
                <span
                  className={`il-la${echoed ? ' xlate-echo' : ''}`}
                  data-line={i}
                  data-lang="la"
                  lang="la"
                  {...positionProps(la, initialMarks)}
                >
                  {renderLine(la, q, i, laMarks, { initialMarks, echo: laSelectionEcho?.runs, light: lightFor(lights, 'latin', i) })}
                  {rowNotes.some((n) => n.lang === 'latin') && <sup className="ann-ref" title="Margin note below">✎</sup>}
                </span>
              ))}
            {en !== undefined && (visibleEn || enGloria) &&
              // Markup parity is not semantic duplication: translated rubrics
              // render; only equal normalized visible bodies render once.
              (enGloria && gloriaOmission ? (
                marker?.lang === 'english' && marker.line === i ? <GloriaOmissionControl reason={gloriaOmission} /> : null
              ) : enKind ? (
                shouldRenderPairedBangLine(en, la)
                  ? <span className={enKind} lang="en">{en.trimStart().slice(1).trimStart()}</span>
                  : null
              ) : (
                <span
                  className={`il-en${echoed ? ' xlate-echo' : ''}`}
                  data-line={i}
                  data-lang="en"
                  lang="en"
                  {...positionProps(en, initialMarks, true)}
                >
                  {renderLine(en, q, i, enMarks, {
                    noVerseNum: true,
                    initialMarks,
                    echo: enSelectionEcho?.runs,
                    light: lightFor(lights, 'english', i),
                    karaoke:
                      karaokeWord && karaokeWord.line === i
                        ? { start: karaokeWord.start, end: karaokeWord.end }
                        : undefined,
                  })}
                  {rowNotes.some((n) => n.lang === 'english') && <sup className="ann-ref" title="Margin note below">✎</sup>}
                </span>
              ))}
            {visibleEn && !enKind && <InlineEnglishDirections latin={la} english={en} />}
            {rowNotes.map((n) => (
              <span
                key={n.key}
                className={`ann-callout ck-content c-${n.color}`}
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(n.html) }}
              />
            ))}
          </p>
        );
      })}
    </div>
  );
}


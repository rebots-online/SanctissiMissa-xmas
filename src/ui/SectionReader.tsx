/**
 * SectionReader — THE bilingual reading surface. One implementation, mounted
 * by every reader (Missal, Divine Office, Sacred Scripture) rather than each
 * view growing its own.
 *
 * Before this existed, `ReaderView` owned the interaction layer, `BibleView`
 * carried a divergent copy of it, and `OfficeView` had a private `OfficeText`
 * with no interaction layer at all — which is precisely why the synchronized
 * hover highlight, the translation flyout, and the selection context menu
 * worked in the Mass and nowhere else (BUGS #2, #10). A third copy would have
 * been the divergence to avoid; this is the row `DOCS/ARCHITECTURE.md` P-B
 * specified and that was never built.
 *
 * What it owns:
 *  - bilingual rendering (columns, or interleaved below the collapse width)
 *  - the hover: the word under the pointer, its phrase and their counterparts
 *    in the other language (§L.54), and the translation box beside them
 *  - the line echo, where no phrase is lit: the corpus is line-parallel
 *  - the phrase echo: an exact character range aligned via `alignPhrase`
 *  - the selection context menu, its dismissal, and the annotate popover
 *  - CL.5 (§H.1): the companion's `[[annotate:<nodeKey>]]` write-command —
 *    a range-anchored annotation only against a live rendered anchor
 *
 * Hosts supply `sections` and optional chrome. They do not re-implement any of
 * the above; a view that does is a defect.
 */

import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  createContext, useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { CorpusDb } from '../core/data/corpusDb.ts';
import type { SidecarDb } from '../core/accompaniment/store.ts';
import { sanitizeHtml } from '../core/ui/sanitizeHtml.ts';

// Loads with the editor chunk only when the annotate popover opens.
const RichTextEditor = lazy(() => import('./richtext/index.ts').then((m) => ({ default: m.RichTextEditor })));
import {
  annotationsFor,
  addAnnotation,
  removeAnnotation,
  type Annotation,
  type AnnotationRange,
} from '../core/annotations/store.ts';
import { shareUrl, shareLandingHash } from '../core/share/shareLink.ts';
import {
  alignSelection,
  alignPhrase,
  loadWordPairs,
  wordRangeAtPoint,
  caretRectAtPoint,
  type WordPairs,
} from '../core/text/align.ts';
import {
  boxContent, holdLight, hoverLights, matchOfRange, otherLang, phraseHit, phrasePieces, phraseSteps, selectionLights,
  type BoxContent, type LineLight, type PhraseHit, type PhrasePair, type PhrasePiece, type ReaderLang,
} from '../core/text/phrases.ts';
import { hasInitialMarks } from '../core/text/initialMark.ts';
import { belongsToSibling, nearestOccurrence, storedPosition } from '../core/annotations/positions.ts';
import BilingualText, { TextLines, useNarrow, type NoteCallout, type SelectionEcho } from './BilingualText.tsx';
import { gloriaMarkerLocation, type GloriaOmissionReason } from '../core/liturgy/massSpecials.ts';
import {
  placeFloatingCallout,
  reconcileCallout,
  type DOMRectLike,
  type FloatingCalloutPlacement,
} from '../core/ui/calloutPlacement.ts';
import { debugEvent } from '../core/diagnostics/store.ts';
import { registerCompanionSurfaceProps } from './MeaningPanel.tsx';
import { useKokoroTts } from '../core/tts/kokoroEngine.ts';
import { activeSpokenSection } from './listenFollow.ts';
import { useBackLayer } from './backLayers.ts';

/**
 * §H.1/CL.5 — App (CL.2) re-dispatches the companion's `[[annotate:…]]`
 * command as this window event with detail `{ kind, value, reply }`. The
 * name follows the `sanctissimissa:*` event convention of guide.ts.
 */
const COMPANION_ANNOTATE = 'sanctissimissa:companion-annotate';

/** The reply's cited phrase — the first quoted span, else ''. */
function companionCitedPhrase(reply: string): string {
  const m = reply.match(/[“"]([^“”"]{1,300})[”"]/);
  return m ? m[1].trim() : '';
}

/** The reply's explanation excerpt for the note body (≤ 300 chars, §H.1). */
function companionNoteExcerpt(reply: string): string {
  return reply.replace(/\s+/g, ' ').trim().slice(0, 300);
}

/** Opening distance the menu keeps below/above the text it acts on. */
const MENU_GAP = 48;
/** Force field: pointer proximity the popup retreats to hold while a selection drag approaches. */
const POINTER_CLEARANCE = 72;
/** Horizontal half-width of the force field beyond the popup's own edges. */
const POINTER_BAND = 48;
/** §L.54.2 — how long the phrases of a long line may be worked on at a stretch. */
const PHRASE_SLICE_MS = 8;
/** What stands in a line without being one of its words. */
const NOT_WORDS = '.vnum, .verse-ref, .rubric-text, .dialogue-p, .dialogue-s, .ann-ref';
/** Same viewport inset the placement utility clamps to. */
const VIEWPORT_MARGIN = 8;

/** Exegesis request raised from the context menu; the host routes it. */
export interface SelectionAction {
  kind: 'meaning' | 'similar' | 'crossrefs';
  term: string;
  nodeKey: string | null;
}

/** §L.44.4 — a host-supplied entry shown at the top of the context menu. */
export interface ReaderContextAction {
  label: string;
  run: () => void;
}

/** One rendered section. Latin and English must be line-parallel. */
export interface ReaderSection {
  /** Unique `data-section` anchor and React key. */
  anchor: string;
  /** Annotation/highlight write anchor and alignment source id. */
  nodeKey: string;
  /**
   * Extra node keys whose existing annotations/highlights also render here.
   * Scripture uses this: a chapter renders as one section, but annotations
   * written against individual verses must keep showing.
   */
  quoteKeys?: string[];
  title: ReactNode;
  /** Right-hand provenance label in the section head. */
  meta?: ReactNode;
  latin: string | null;
  english: string | null;
  /** Extra classes on the `<section>` element. */
  sectionClass?: string;
  /** Only the selected Mass's Kyrie section may carry this reason. */
  gloriaOmission?: GloriaOmissionReason | null;
  /** Rendered between the head and the text. */
  beforeText?: ReactNode;
  /** Rendered after the text, before the annotation list. */
  afterText?: ReactNode;
  /** A bare heading (the Office's rubric entries) — no text, no interaction. */
  headingOnly?: boolean;
}

/** Context handed to a host-supplied extra menu item. */
export interface MenuContext {
  term: string;
  nodeKey: string | null;
  /** Line index within the section, when the selection resolved to one. */
  line: number | null;
  close: () => void;
}

interface Props {
  db: CorpusDb;
  sections: ReaderSection[];
  sidecar?: SidecarDb | null;
  onAction?: (a: SelectionAction) => void;
  /** §L.44.4 — extra entries for the menu's target; absent or [] leaves the menu unchanged. */
  contextActions?: (target: { nodeKey: string | null; line: number | null }) => ReaderContextAction[];
  onCapture?: (capture: { quote: string; quoteAlt?: string; anchor: string | null }) => void;
  /** §L.54.3 — the host shows a box of its own on the line: keep the translation box away. */
  suppressCallout?: boolean;
  /** Host-specific context-menu items, appended after the shared ones. */
  menuExtras?: (ctx: MenuContext) => ReactNode;
  /** Section heads fold their body away. Default true. */
  collapsible?: boolean;
  /** Extra classes on the scroll root (appended to `baseClass`). */
  className?: string;
  /** Root classes replacing the default. The Office nests its reader inside
   *  its own grid, where a second `content` would double the page padding. */
  baseClass?: string;
  /** `data-*` attributes on the scroll root (rubric/role-lens switches). */
  rootData?: Record<string, string>;
  /** Chrome above the sections (export bar, mode switches, back buttons). */
  toolbar?: ReactNode;
  /** The scroll container — hosts need it for focus scrolling and scroll-spy. */
  rootRef?: React.RefObject<HTMLDivElement | null>;
  /** Anchor to unfold before the host scrolls to it; re-applied on nonce change. */
  openAnchor?: string | null;
  openNonce?: number;
}

interface Menu {
  /**
   * What the menu must not cover: the live selection's rectangle, else the
   * caret/word rect under the opening point. Placed above/below this by
   * `placeFloatingCallout`, never on top of it.
   */
  anchor: DOMRectLike;
  /** Assigned after the menu is measured; render hidden until then. */
  placement?: FloatingCalloutPlacement;
  term: string;
  nodeKey: string | null;
  /** The section it opened on; several sections may share one `nodeKey`. */
  section: string | null;
  line: number | null;
  /** Exact stored range of the selection, or of the word under the pointer, that opened this menu. */
  range?: AnnotationRange;
  /** The matching phrase of the other language, when it was ready as the menu opened (§L.54.3). */
  match?: { lang: ReaderLang; pieces: PhrasePiece[] };
}

/** The word under the pointer, by its place in the stored text. */
interface HoverPoint {
  /** The section's `anchor`: in the Office several sections share one `nodeKey`. */
  section: string;
  lang: ReaderLang;
  line: number;
  /** Stored position where the word begins. */
  start: number;
  /** A finger: nothing is drawn on the touched line itself, or Android's selection breaks. */
  touch: boolean;
}

const htmlLang = (lang: ReaderLang) => (lang === 'latin' ? 'la' : 'en');

function Pieces({ pieces }: { pieces: PhrasePiece[] }) {
  return <>{pieces.map((p, i) => (p.strong ? <b key={i}>{p.text}</b> : p.text))}</>;
}

/** §L.54.3 — the translation box: the word, and the phrase that answers to it. */
export function TranslationBox({ word, lang, pieces }: BoxContent) {
  return (
    <>
      <b lang={htmlLang(lang)}>{word}</b>
      <span className="xlate-callout-line" lang={htmlLang(otherLang(lang))}><Pieces pieces={pieces} /></span>
    </>
  );
}

/** §L.54.3 — the menu's second heading; it is not an entry. */
export function MatchHeading({ lang, pieces }: { lang: ReaderLang; pieces: PhrasePiece[] }) {
  return <div className="sel sel-match" lang={htmlLang(lang)}><Pieces pieces={pieces} /></div>;
}

/**
 * What the context menu must not cover. With a live selection that is the
 * whole selection rectangle; otherwise the text box under the point — so the
 * menu opens above/below the passage of interest, never on top of it.
 */
function menuAnchorAt(clientX: number, clientY: number): DOMRectLike {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && sel.toString().trim().length > 0) {
    const r = sel.getRangeAt(0).getBoundingClientRect();
    if (r.right > r.left || r.bottom > r.top) {
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    }
  }
  const r = caretRectAtPoint(clientX, clientY);
  if (r) {
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }
  return { left: clientX, top: clientY, right: clientX, bottom: clientY, width: 0, height: 0 };
}

/** The section element containing the start of the current selection. */
function sectionOfSelection(root: HTMLElement | null): HTMLElement | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !root) return null;
  let el: Node | null = sel.getRangeAt(0).startContainer;
  while (el && el !== root) {
    if (el instanceof HTMLElement && el.dataset.nodekey) return el;
    el = el.parentNode;
  }
  return null;
}

/**
 * Which language pane a node sits in. The interleaved layout stamps
 * `data-lang`; the column layout does not, so fall back to the pane wrapper —
 * without this the phrase echo could never fire in two-column mode.
 */
function langOf(el: HTMLElement): 'latin' | 'english' | null {
  const stamped = el.dataset.lang;
  if (stamped === 'la') return 'latin';
  if (stamped === 'en') return 'english';
  if (stamped === 'latin' || stamped === 'english') return stamped;
  if (el.closest('.latin')) return 'latin';
  if (el.closest('.english')) return 'english';
  return null;
}

/** Non-word characters for selection snapping: anything but Unicode letters,
 *  marks, and the straight/curly apostrophe (Latin elisions keep their word). */
const NON_WORD = /[^\p{L}\p{M}'’]/u;

/**
 * Expand the selection's edges to whole-word boundaries within their own text
 * nodes (the operator's word-at-a-time caret). Returns true when the range
 * was adjusted (the caller lets the resulting selectionchange re-enter).
 */
function snapSelectionToWords(sel: Selection): boolean {
  if (sel.rangeCount === 0 || sel.isCollapsed) return false;
  const range = sel.getRangeAt(0);
  const st = range.startContainer;
  const en = range.endContainer;
  if (st.nodeType !== Node.TEXT_NODE || en.nodeType !== Node.TEXT_NODE) return false;
  const stText = st.textContent ?? '';
  const enText = en.textContent ?? '';
  let s = range.startOffset;
  while (s > 0 && !NON_WORD.test(stText[s - 1] ?? '')) s--;
  let e = range.endOffset;
  while (e < enText.length && !NON_WORD.test(enText[e] ?? '')) e++;
  if (s === range.startOffset && e === range.endOffset) return false;
  try {
    range.setStart(st, s);
    range.setEnd(en, e);
  } catch {
    return false;
  }
  return true;
}

/**
 * Resolve a DOM position to its `{section anchor, line index, language, position in
 * the stored line}` within the reader. Shared by the live drag-echo and the
 * range capture for highlights, so a saved highlight and a live echo use
 * identical coordinates. `root` bounds the walk.
 */
function lineInfoAt(
  root: HTMLElement | null,
  node: Node | null,
  offset: number,
): { section: string; idx: number; lang: 'latin' | 'english' | null; position: number } | null {
  let el: Node | null = node;
  while (el && el !== root) {
    if (el instanceof HTMLElement && el.dataset.line !== undefined) {
      const sec = el.closest('section[data-nodekey]') as HTMLElement | null;
      if (!sec?.dataset.section) return null;
      const lineEl = el.closest('span[data-line]') as HTMLElement | null;
      if (!lineEl) return null;

      // Measure nested selections too (including words inside existing marks).
      const prefix = document.createRange();
      prefix.selectNodeContents(lineEl);
      prefix.setEnd(node!, offset);
      const position = storedPosition(
        prefix.toString().length,
        Number(lineEl.dataset.hidden ?? 0),
        Number(lineEl.dataset.body ?? 0),
      );

      return {
        section: sec.dataset.section,
        idx: Number(el.dataset.line),
        lang: langOf(lineEl),
        position,
      };
    }
    el = el.parentNode;
  }
  return null;
}

/** The stored range between two DOM positions, when both sit in one line of one language. */
function rangeBetween(
  root: HTMLElement | null,
  from: { node: Node; offset: number },
  to: { node: Node; offset: number },
): { section: string; range: AnnotationRange } | null {
  const a = lineInfoAt(root, from.node, from.offset);
  const f = lineInfoAt(root, to.node, to.offset);
  if (!a || !f || !a.lang || a.lang !== f.lang || a.section !== f.section || a.idx !== f.idx) return null;
  const start = Math.min(a.position, f.position);
  const end = Math.max(a.position, f.position);
  return { section: a.section, range: { lang: a.lang, line: a.idx, start, end } };
}

export const PassageContext = createContext<Pick<Annotation,'sourceDate' | 'sourceHour' | 'sourceView'>>({});

/** §L.45.4 — keep the spoken word clear of the fixed player, including in nested readers. */
function revealSpokenWord(section: HTMLElement, force: boolean): void {
  const word = section.querySelector<HTMLElement>('[data-karaoke="active"]');
  const target = word ?? section.querySelector<HTMLElement>('.head');
  if (!target) return;
  const player = document.querySelector('.tts-mini-player')?.getBoundingClientRect();
  // Let even the final word clear the dock when scrolled to the end.
  const tail = section.parentElement?.querySelector<HTMLElement>(':scope > [data-tts-tail]');
  if (tail) tail.style.height = player ? Math.max(0, window.innerHeight - player.top) + 'px' : '0';
  const rect = target.getBoundingClientRect();
  let top = 0;
  let bottom = window.innerHeight;
  if (player && player.left < rect.right && player.right > rect.left) bottom = Math.min(bottom, player.top);
  for (let el = target.parentElement; el; el = el.parentElement) {
    if (!/auto|scroll|hidden|clip/.test(getComputedStyle(el).overflowY)) continue;
    const bounds = el.getBoundingClientRect();
    top = Math.max(top, bounds.top);
    bottom = Math.min(bottom, bounds.bottom);
  }
  if (!force && rect.top >= top + 12 && rect.bottom <= bottom - 12) return;
  const previous = target.style.scrollMarginBottom;
  target.style.scrollMarginBottom = Math.max(0, window.innerHeight - bottom) + 'px';
  target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  target.style.scrollMarginBottom = previous;
}
export default function SectionReader({
  db,
  sections,
  sidecar,
  onAction,
  contextActions,
  onCapture,
  suppressCallout = false,
  menuExtras,
  collapsible = true,
  className,
  baseClass = 'content reader',
  rootData,
  toolbar,
  rootRef,
  openAnchor,
  openNonce,
}: Props) {
  const source = useContext(PassageContext);
  const [menu, setMenu] = useState<Menu | null>(null);
  const hostActions = menu ? contextActions?.({ nodeKey: menu.nodeKey, line: menu.line }) ?? [] : [];
  const [noteFor, setNoteFor] = useState<Menu | null>(null);
  const [noteText, setNoteText] = useState('');
  const [annVersion, setAnnVersion] = useState(0);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const ownRef = useRef<HTMLDivElement>(null);
  const root = rootRef ?? ownRef;
  const menuElRef = useRef<HTMLDivElement>(null);

  /** Below the collapse width the two panes become one interleaved column. */
  const narrow = useNarrow(699);
  const { state: ttsState, controller: tts } = useKokoroTts();
  // §L.45 — one reader owns a reading: the one in which Listen was pressed.
  const passageContext = JSON.stringify([source.sourceView, source.sourceDate, source.sourceHour]);
  const [listening, setListening] = useState<{ anchor: string; context: string } | null>(null);
  const spokenSection = useRef<HTMLElement>(null);
  const [jump, setJump] = useState(0);
  const returnToWord = useCallback(() => setJump(n => n + 1), []);
  const ownsAudio = listening !== null && tts.ownsPassage(returnToWord);
  const activeSection = activeSpokenSection(sections, ownsAudio, listening, passageContext,
    ttsState.activeNodeKey, tts.getActiveEnglishText());

  // §L.45.7 — leaving the screen releases ownership; audio keeps playing.
  useLayoutEffect(() => () => { tts.releasePassage(returnToWord); }, [tts, returnToWord]);

  const activeAnchor = activeSection?.anchor;
  const isFolded = collapsible && activeAnchor !== undefined && collapsed.has(activeAnchor);
  useLayoutEffect(() => {
    if (!ownsAudio) return;
    if (activeAnchor === undefined) {
      // §L.45.3 — the passage changed underneath the reading.
      tts.stop();
      return;
    }
    const force = jump > 0;
    if (isFolded) {
      if (force || ttsState.status === 'playing' || ttsState.status === 'loading') {
        setCollapsed(prev => {
          const next = new Set(prev);
          next.delete(activeAnchor);
          return next;
        });
      }
      return;
    }
    if (force) setJump(0);
    else if (ttsState.status !== 'playing') return;
    if (spokenSection.current) revealSpokenWord(spokenSection.current, force);
  }, [ownsAudio, activeAnchor, isFolded, jump, narrow, tts, ttsState.status, ttsState.currentWordIndex]);

  /** Line echo: a `[from,to]` line range within one section lights up. */
  const [echo, setEcho] = useState<{ section: string; from: number; to: number } | null>(null);
  /** Phrase echo: the words matching the live selection in the other language. */
  const [livePhraseEcho, setLivePhraseEcho] = useState<SelectionEcho | null>(null);
  /** §L.50.4 — the word table; until it has loaded only the source side is marked. */
  const [wordPairs, setWordPairs] = useState<WordPairs | null>(null);
  useEffect(() => {
    let alive = true;
    loadWordPairs().then(
      (pairs) => { if (alive) setWordPairs(pairs); },
      (e) => debugEvent('reader', 'word-pairs.failed', { error: String(e) }, 'warn'),
    );
    return () => { alive = false; };
  }, []);

  /** The word being hovered or touched, and a selection within one line (§L.54.3). */
  const [hoverAt, setHoverAt] = useState<HoverPoint | null>(null);
  const [selected, setSelected] = useState<{ section: string; range: AnnotationRange } | null>(null);
  /** The hovered line's pieces while a press or a selection lasts, and those now on the page. */
  const [held, setHeld] = useState<{ section: string; light: LineLight } | null>(null);
  const drawnOwn = useRef<{ section: string; light: LineLight } | null>(null);
  const endHover = () => {
    const own = drawnOwn.current;
    if (own) setHeld({ section: own.section, light: holdLight(own.light) });
    setHoverAt(null);
  };
  const phraseCache = useRef(new Map<string, { pairs: WordPairs; latin: string; english: string; phrases: PhrasePair[] }>());
  const phraseWork = useRef<{ key: string; timer: number } | null>(null);
  const [, setPhrasesDone] = useState(0);
  const [callout, setCallout] = useState<{
    anchor: DOMRectLike;
    box: BoxContent;
    echo: PhraseHit;
    placement?: FloatingCalloutPlacement;
  } | null>(null);
  /**
   * Pointer type of the gesture in flight, read by the mouseup menu path:
   * touch taps fire compatibility mouse events, so without this a scroll
   * bounce or dismissal tap carrying a stale selection would pop the menu.
   * On touch the menu is long-press (contextmenu) only.
   */
  const lastPointerType = useRef<string>('');
  const calloutElRef = useRef<HTMLDivElement>(null);
  const anchorElRef = useRef<HTMLElement | null>(null);

  const sectionFor = useCallback(
    (anchor: string | null) => sections.find((s) => s.anchor === anchor) ?? null,
    [sections],
  );

  const echoFromEvent = (e: React.SyntheticEvent) => {
    const t = e.target as HTMLElement;
    const line = t.closest?.('span[data-line]') as HTMLElement | null;
    const sec = t.closest?.('section[data-nodekey]') as HTMLElement | null;
    if (line && sec?.dataset.section) {
      const idx = Number(line.dataset.line);
      setEcho({ section: sec.dataset.section, from: idx, to: idx });
    }
  };

  /** The stored line of each language at one index; null where a language has none. */
  const linesAt = (section: string, line: number) => {
    const sec = sectionFor(section);
    return { latin: sec?.latin?.split('\n')[line] ?? null, english: sec?.english?.split('\n')[line] ?? null };
  };

  /** The phrases of a line, when they have been worked out for its present text. */
  const phrasesAt = (section: string, line: number): PhrasePair[] | null => {
    const known = phraseCache.current.get(`${section}|${line}`);
    const { latin, english } = linesAt(section, line);
    return known && known.pairs === wordPairs && known.latin === latin && known.english === english ? known.phrases : null;
  };

  const stopPhraseWork = () => {
    if (phraseWork.current) window.clearTimeout(phraseWork.current.timer);
    phraseWork.current = null;
  };
  useEffect(() => stopPhraseWork, []);

  /**
   * §L.54.2 — work out the phrases of a line, in slices so that a Gospel
   * stored as one line never blocks the page. An ordinary line is ready when
   * this returns.
   */
  const preparePhrases = (section: string, line: number) => {
    const key = `${section}|${line}`;
    const { latin, english } = linesAt(section, line);
    if (!wordPairs || latin === null || english === null || phrasesAt(section, line) || phraseWork.current?.key === key) return;
    stopPhraseWork();
    const steps = phraseSteps(wordPairs, latin, english);
    const work = () => {
      const until = performance.now() + PHRASE_SLICE_MS;
      do {
        const step = steps.next();
        if (step.done) {
          phraseWork.current = null;
          phraseCache.current.set(key, { pairs: wordPairs, latin, english, phrases: step.value });
          setPhrasesDone((n) => n + 1);
          return;
        }
      } while (performance.now() < until);
      phraseWork.current = { key, timer: window.setTimeout(work, 0) };
    };
    work();
  };

  const litSection = selected?.section ?? hoverAt?.section ?? null;
  const litLine = selected?.range.line ?? hoverAt?.line ?? 0;
  useLayoutEffect(() => {
    if (litSection === null) stopPhraseWork();
    else preparePhrases(litSection, litLine);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [litSection, litLine, wordPairs, sections]);

  const litText = litSection === null ? null : linesAt(litSection, litLine);
  const litPhrases = litSection === null ? null : phrasesAt(litSection, litLine);
  const litLatin = litText?.latin ?? null;
  const litEnglish = litText?.english ?? null;
  const hit = useMemo(
    () => (hoverAt && !selected
      ? phraseHit(wordPairs, litPhrases, litLatin, litEnglish, hoverAt.lang, hoverAt.line, hoverAt.start)
      : null),
    [hoverAt, selected, wordPairs, litPhrases, litLatin, litEnglish],
  );

  /** §L.54.3 — what is lit, for the section that holds `litSection`. */
  const selectedMatch = selected && wordPairs && litPhrases && litLatin !== null && litEnglish !== null
    ? matchOfRange(wordPairs, litPhrases, litLatin, litEnglish, selected.range.lang, selected.range) : null;
  const lights = selected
    ? selectedMatch ? selectionLights(selectedMatch, selected.range.lang, selected.range.line) : undefined
    : hit && hoverAt ? hoverLights(hit, hoverAt.touch) : undefined;
  useLayoutEffect(() => {
    const own = !selected && hit && hoverAt && !hoverAt.touch ? hoverLights(hit, false)[0] : null;
    drawnOwn.current = own && hoverAt ? { section: hoverAt.section, light: own } : null;
  }, [selected, hit, hoverAt]);

  const hasSelection = () => {
    const sel = window.getSelection();
    return sel !== null && !sel.isCollapsed;
  };

  /** Lights the word at the pointer; between two words of a line the last one stays lit. */
  const hoverFromEvent = (e: React.PointerEvent | React.MouseEvent, touch: boolean) => {
    const target = e.target as HTMLElement;
    if (hasSelection() || (!touch && e.buttons !== 0) || target.closest?.('.ctx-menu')) {
      endHover();
      return;
    }
    setHeld(null);
    const lineEl = target.closest?.<HTMLElement>('span[data-line]') ?? null;
    if (!lineEl || target.closest(NOT_WORDS)) {
      setHoverAt(null);
      setEcho(null);
      return;
    }
    const at = wordRangeAtPoint(e.clientX, e.clientY);
    const info = at && lineInfoAt(root.current, at.node, at.start);
    const lines = info && linesAt(info.section, info.idx);
    const found = info?.lang && lines
      ? phraseHit(null, null, lines.latin, lines.english, info.lang, info.idx, info.position) : null;
    if (!info || !found) {
      const section = lineEl.closest<HTMLElement>('section[data-nodekey]')?.dataset.section;
      setHoverAt((prev) => (prev && prev.section === section && prev.line === Number(lineEl.dataset.line)
        && prev.lang === langOf(lineEl) ? prev : null));
      return;
    }
    // Stacked lines: the box keeps clear of the whole pair, or it would cover the lit counterpart.
    anchorElRef.current = lineEl.closest<HTMLElement>('.il-pair') ?? lineEl;
    const next: HoverPoint = { section: info.section, lang: found.lang, line: found.line, start: found.word.start, touch };
    setHoverAt((prev) => (prev && prev.section === next.section && prev.lang === next.lang && prev.line === next.line
      && prev.start === next.start && prev.touch === touch ? prev : next));
  };

  /** §L.54.3 — the translation box says what the text shows lit. */
  useLayoutEffect(() => {
    const anchorEl = anchorElRef.current;
    const box = boxContent(hit, litLatin, litEnglish, suppressCallout);
    if (!hit || !box || !anchorEl?.isConnected) {
      setCallout(null);
      return;
    }
    const r = anchorEl.getBoundingClientRect();
    setCallout({
      anchor: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
      box,
      echo: hit,
    });
  }, [hit, suppressCallout, litLatin, litEnglish]);

  /** Measure, then place. Keyed on the echo identity so it terminates. */
  useLayoutEffect(() => {
    if (!callout) return;
    const anchorEl = anchorElRef.current;
    if (!anchorEl || !anchorEl.isConnected) {
      setCallout(null);
      return;
    }
    const r = anchorEl.getBoundingClientRect();
    const anchor = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    const box = { width: calloutElRef.current?.offsetWidth ?? 0, height: calloutElRef.current?.offsetHeight ?? 0 };
    const viewport = {
      left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight,
      width: window.innerWidth, height: window.innerHeight,
    };
    const placement = placeFloatingCallout(anchor, box, viewport);
    setCallout((prev) => (prev ? reconcileCallout(prev, anchor, placement) : null));
  }, [callout?.echo]);

  /** Re-place on resize against the live anchor, never a stored rectangle. */
  useEffect(() => {
    if (!callout?.echo) return;
    const onResize = () => {
      const anchorEl = anchorElRef.current;
      if (!anchorEl || !anchorEl.isConnected) return setCallout(null);
      const r = anchorEl.getBoundingClientRect();
      const anchor = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      const box = { width: calloutElRef.current?.offsetWidth ?? 0, height: calloutElRef.current?.offsetHeight ?? 0 };
      const viewport = {
        left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight,
        width: window.innerWidth, height: window.innerHeight,
      };
      setCallout((prev) => (prev ? reconcileCallout(prev, anchor, placeFloatingCallout(anchor, box, viewport)) : null));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [callout?.echo]);

  /**
   * Measure the open menu (or annotate popover), then place it a generous
   * distance above/below its anchor — never covering the passage it acts on.
   * Re-placed through a ResizeObserver because the popover grows as its
   * editor mounts. Keyed on WHICH surface is open (not on the menu object),
   * so force-field nudges below don't re-trigger placement.
   */
  const openMenuKey = menu ? 'menu' : noteFor ? 'note' : 'none';
  useLayoutEffect(() => {
    const open = menu ?? noteFor;
    const el = menuElRef.current;
    if (!open || !el) return;
    const place = () => {
      const box = { width: el.offsetWidth, height: el.offsetHeight };
      const viewport = {
        left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight,
        width: window.innerWidth, height: window.innerHeight,
      };
      const placement = placeFloatingCallout(open.anchor, box, viewport, MENU_GAP, 'below');
      const settle = (prev: Menu | null) => (prev ? reconcileCallout(prev, open.anchor, placement) : null);
      if (menu) setMenu(settle);
      else setNoteFor(settle);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [openMenuKey]);

  /**
   * Force field: while a selection drag (any pressed pointer) approaches the
   * open popup, it retreats vertically so the text under the drag stays
   * readable. Idle cursor movement never repels — the menu must be easy to
   * reach and click — and a pointer over the popup itself is exempt. The
   * retreat is clamped so the popup never slides back onto its anchor.
   * All popup state is read inside the updaters: this effect runs once per
   * open/close, so closure copies would go stale after the first placement.
   */
  useEffect(() => {
    if (!menu && !noteFor) return;
    const onMove = (e: PointerEvent) => {
      if (e.buttons === 0) return;
      const el = menuElRef.current;
      if (!el) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('.ctx-menu')) return;
      const box = el.getBoundingClientRect();
      if (e.clientX < box.left - POINTER_BAND || e.clientX > box.right + POINTER_BAND) return;
      const push = (prev: Menu | null): Menu | null => {
        if (!prev || !prev.placement) return prev;
        let top: number | null = null;
        if (e.clientY < box.top) {
          if (box.top - e.clientY < POINTER_CLEARANCE) top = e.clientY + POINTER_CLEARANCE;
        } else if (e.clientY > box.bottom) {
          if (e.clientY - box.bottom < POINTER_CLEARANCE) top = e.clientY - POINTER_CLEARANCE - box.height;
        } else {
          return prev;
        }
        if (top === null) return prev;
        // Never retreat onto the anchor text, nor off the viewport.
        const floor = prev.placement.side === 'below' ? prev.anchor.bottom + MENU_GAP : VIEWPORT_MARGIN;
        const ceiling = prev.placement.side === 'below'
          ? window.innerHeight - VIEWPORT_MARGIN - box.height
          : prev.anchor.top - MENU_GAP - box.height;
        top = Math.max(floor, Math.min(ceiling, top));
        if (Math.abs(top - box.top) < 1) return prev;
        return { ...prev, placement: { ...prev.placement, top } };
      };
      setMenu(push);
      setNoteFor(push);
    };
    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
  }, [menu !== null, noteFor !== null]);

  const toggleSection = (anchor: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(anchor)) next.delete(anchor);
      else next.add(anchor);
      return next;
    });

  /** Navigating to a folded section unfolds it before the host scrolls. */
  useEffect(() => {
    if (!openAnchor) return;
    setCollapsed((prev) => {
      if (!prev.has(openAnchor)) return prev;
      const next = new Set(prev);
      next.delete(openAnchor);
      return next;
    });
  }, [openAnchor, openNonce]);

  const closeMenu = useCallback(() => setMenu(null), []);
  useBackLayer('selection-menu', menu !== null, closeMenu);
  useBackLayer('note-box', noteFor !== null, () => setNoteFor(null));

  // Scrolling closes the menu — its coordinates are viewport-fixed.
  useEffect(() => {
    window.addEventListener('scroll', closeMenu, true);
    return () => window.removeEventListener('scroll', closeMenu, true);
  }, [closeMenu]);

  /**
   * SR.4 — the menu must be cancellable. It previously had no dismissal at
   * all, so opening one forced the user to pick something disruptive. ESC and
   * a click outside now both cancel, matching every other context menu.
   */
  useEffect(() => {
    if (!menu && !noteFor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMenu(null);
        setNoteFor(null);
      }
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (menuElRef.current?.contains(t)) return;
      if ((t as HTMLElement)?.closest?.('.ctx-menu')) return;
      setMenu(null);
      setNoteFor(null);
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onDown, true);
    };
  }, [menu, noteFor]);

  /** The words of the other language that match a stored range (§L.50.4). */
  const matchingWords = useCallback((section: string | null, range: AnnotationRange | null | undefined) => {
    const sec = sectionFor(section);
    if (!wordPairs || !sec || !range) return null;
    return alignPhrase(wordPairs, sec, { srcLang: range.lang, idx: range.line, start: range.start, end: range.end });
  }, [sectionFor, wordPairs]);

  /** What a saved highlight records of the other language: only the matching words (§L.50.5). */
  const matchingText = useCallback((section: string | null, range: AnnotationRange | null | undefined) => {
    const aligned = matchingWords(section, range);
    return aligned?.runs.map((r) => aligned.dstLine.slice(r.start, r.end)).join(' … ');
  }, [matchingWords]);

  /**
   * Whole-word selection (operator directive 2026-08-16): while click-dragging,
   * the caret proceeds word-at-a-time — each edge of the live selection
   * expands to the nearest word boundary within its text node. The synthetic
   * selectionchange the snap provokes passes through via the guard.
   */
  const snapGuard = useRef(false);
  useEffect(() => {
    const onSel = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !root.current) {
        snapGuard.current = false;
        setLivePhraseEcho(null);
        setSelected(null);
        return;
      }
      if (snapGuard.current) {
        snapGuard.current = false;
      } else if (snapSelectionToWords(sel)) {
        snapGuard.current = true;
        return; // re-enter on the snapped selection
      }
      endHover();
      const range = sel.getRangeAt(0);
      const within = rangeBetween(
        root.current,
        { node: range.startContainer, offset: range.startOffset },
        { node: range.endContainer, offset: range.endOffset },
      );
      setSelected(within);
      if (within) {
        const { section, range: src } = within;
        setEcho({ section, from: src.line, to: src.line });
        const aligned = matchingWords(section, src);
        setLivePhraseEcho(aligned && { lang: aligned.dstLang, line: src.line, runs: aligned.runs });
        return;
      }

      // Cross-line or cross-language: line echo only.
      const either = lineInfoAt(root.current, range.startContainer, range.startOffset)
        ?? lineInfoAt(root.current, range.endContainer, range.endOffset);
      if (either) setEcho({ section: either.section, from: either.idx, to: either.idx });
      setLivePhraseEcho(null);
    };
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, [matchingWords, root]);

  /** Line index of the current selection within its section, if resolvable. */
  const selectedLine = (): number | null => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    let el: Node | null = sel.getRangeAt(0).startContainer;
    while (el && el !== root.current) {
      if (el instanceof HTMLElement && el.dataset.line !== undefined) return Number(el.dataset.line);
      el = el.parentNode;
    }
    return null;
  };

  /**
   * Resolve the current selection to an exact source range, so a saved
   * highlight anchors the one passage the user picked (not every identical
   * word). Returns null for cross-line and cross-language selections, which
   * fall back to content-string matching.
   */
  const resolveSelectionRange = useCallback((): AnnotationRange | null => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !root.current) return null;
    const range = sel.getRangeAt(0);
    return rangeBetween(
      root.current,
      { node: range.startContainer, offset: range.startOffset },
      { node: range.endContainer, offset: range.endOffset },
    )?.range ?? null;
  }, [root]);

  /**
   * CL.5 (§H.1) — the companion's `[[annotate:<nodeKey>]]` write-command
   * lands here, on the annotation call surface. A range-anchored annotation
   * is created ONLY when the node key matches a live rendered anchor (a
   * `section[data-nodekey]` in this reader); the quote is the reply's cited
   * phrase or the live selection; the note is the reply excerpt (≤ 300
   * chars). This reader also lends its db/sidecar handles to the companion
   * surface bridge so MeaningPanel/JournalSidecar can self-open (§H.1)
   * against the same store instances — no synthetic routing, no re-opens.
   */
  useEffect(() => {
    registerCompanionSurfaceProps({ db, sidecar: sidecar ?? null });
    const onCompanionAnnotate = (e: Event) => {
      const detail = (e as CustomEvent).detail as { kind?: string; value?: string; reply?: string } | null;
      const nodeKey = String(detail?.value ?? '').trim();
      const reply = String(detail?.reply ?? '');
      const attr = nodeKey.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const live = nodeKey ? root.current?.querySelector(`section[data-nodekey="${attr}"]`) ?? null : null;
      if (!nodeKey || !live) {
        debugEvent('companion', 'command.rejected', { surface: 'annotate', reason: 'anchor-not-live', nodeKey }, 'warn');
        return;
      }
      const cited = companionCitedPhrase(reply);
      const selection = window.getSelection()?.toString().trim() ?? '';
      const quote = (cited || selection).slice(0, 300);
      if (!quote) {
        debugEvent('companion', 'command.rejected', { surface: 'annotate', reason: 'no-quote', nodeKey }, 'warn');
        return;
      }
      const range = resolveSelectionRange() ?? undefined;
      addAnnotation({
        nodeKey,
        quote,
        quoteAlt: matchingText(sectionOfSelection(root.current)?.dataset.section ?? null, range),
        range,
        note: companionNoteExcerpt(reply),
        color: 'gold',
      });
      setAnnVersion((v) => v + 1);
      debugEvent('companion', 'annotate.created', { nodeKey, quoteChars: quote.length, ranged: Boolean(range) }, 'info');
    };
    window.addEventListener(COMPANION_ANNOTATE, onCompanionAnnotate);
    return () => window.removeEventListener(COMPANION_ANNOTATE, onCompanionAnnotate);
  }, [db, sidecar, root, resolveSelectionRange, matchingText]);

  /** §L.54.3 — the menu's second heading: only what is ready now, so no entry moves under the finger. */
  const matchFor = (section: string, range: AnnotationRange): Menu['match'] => {
    preparePhrases(section, range.line);
    const phrases = phrasesAt(section, range.line);
    const { latin, english } = linesAt(section, range.line);
    if (!wordPairs || !phrases || latin === null || english === null) return undefined;
    const match = matchOfRange(wordPairs, phrases, latin, english, range.lang, range);
    if (!match) return undefined;
    const lang = otherLang(range.lang);
    return { lang, pieces: phrasePieces(lang === 'latin' ? latin : english, match.phrase, match.words) };
  };

  const openMenuAt = (
    clientX: number,
    clientY: number,
    term: string,
    sectionEl: HTMLElement | null,
    line: number | null,
    range?: AnnotationRange,
  ) => {
    const section = sectionEl?.dataset.section ?? null;
    setMenu({
      match: section && range ? matchFor(section, range) : undefined,
      anchor: menuAnchorAt(clientX, clientY),
      term: term.slice(0, 300),
      nodeKey: sectionEl?.dataset.nodekey ?? null,
      section,
      line,
      range,
    });
  };

  /**
   * SR.5 — right-click with no drag selection targets the word under the
   * cursor (the one the flyout is already reading), instead of doing nothing.
   */
  const onContextMenu = (e: React.MouseEvent) => {
    const sel = window.getSelection()?.toString().trim() ?? '';
    if (sel.length > 0) {
      e.preventDefault();
      openMenuAt(e.clientX, e.clientY, sel, sectionOfSelection(root.current), selectedLine(), resolveSelectionRange() ?? undefined);
      return;
    }
    const at = wordRangeAtPoint(e.clientX, e.clientY);
    if (!at) return;
    const word = at.node.data.slice(at.start, at.end);
    const t = e.target as HTMLElement;
    const sec = t.closest?.('section[data-nodekey]') as HTMLElement | null;
    const lineEl = t.closest?.('span[data-line]') as HTMLElement | null;
    e.preventDefault();
    openMenuAt(
      e.clientX,
      e.clientY,
      word,
      sec,
      lineEl ? Number(lineEl.dataset.line) : null,
      rangeBetween(root.current, { node: at.node, offset: at.start }, { node: at.node, offset: at.end })?.range,
    );
  };

  function alignedAlt(m: Menu): string | undefined {
    const src = sectionFor(m.section);
    if (!src) return undefined;
    return alignSelection({ latin: src.latin, english: src.english }, m.term)?.dstLine ?? undefined;
  }

  /** SR.6 — clipboard with a non-secure-context fallback. */
  async function copyText(text: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return;
      }
    } catch {
      /* fall through to the legacy path */
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } finally {
      document.body.removeChild(ta);
    }
  }

  /**
   * SR.7 — a highlight is an annotation with no note. It stores the matching
   * words as `quoteAlt` for the Annotations list; the reader works out what to
   * mark in the other language afresh from `range` (§L.50.5).
   */
  function highlight(m: Menu, color: Annotation['color'] = 'gold') {
    if (!m.nodeKey) return;
    addAnnotation({
      ...source, sectionAnchor: m.section ?? undefined,
      nodeKey: m.nodeKey,
      quote: m.term,
      quoteAlt: matchingText(m.section, m.range),
      range: m.range,
      note: '',
      color,
    });
    setAnnVersion((v) => v + 1);
  }

  return (
    <div
      className={`${baseClass}${className ? ` ${className}` : ''}`}
      ref={root as React.RefObject<HTMLDivElement>}
      {...rootData}
      onContextMenu={onContextMenu}
      onMouseUp={(e) => {
        // Left-release with a selection also offers the menu — real mouse
        // only. Touch taps fire compatibility mouse events, and on touch the
        // menu belongs to long-press (contextmenu): whole-word selection via
        // the platform, then drag the handles. Touch selection never runs
        // through here, so scrolling bounces and dismissal taps can't pop it.
        if (e.button === 0 && (lastPointerType.current === '' || lastPointerType.current === 'mouse')) {
          const sel = window.getSelection()?.toString().trim();
          if (sel && sel.length > 1) {
            e.preventDefault();
            openMenuAt(e.clientX, e.clientY, sel, sectionOfSelection(root.current), selectedLine(), resolveSelectionRange() ?? undefined);
          }
        }
      }}
      onPointerOver={(e) => {
        if (window.matchMedia('(hover: hover)').matches) echoFromEvent(e);
      }}
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse' && window.matchMedia('(hover: hover)').matches) hoverFromEvent(e, false);
      }}
      onPointerDown={(e) => {
        lastPointerType.current = e.pointerType;
        if (e.pointerType === 'mouse') endHover();
        else {
          echoFromEvent(e);
          hoverFromEvent(e, true);
        }
      }}
      onPointerUp={(e) => {
        lastPointerType.current = e.pointerType;
        if (e.pointerType !== 'mouse') setHoverAt(null);
      }}
      onPointerLeave={(e) => {
        endHover();
        if (e.pointerType === 'mouse' && !hasSelection()) {
          setEcho(null);
          if (e.buttons === 0) setHeld(null);
        }
      }}
      onClick={(e) => {
        echoFromEvent(e);
        if (lastPointerType.current === 'mouse' && window.matchMedia('(hover: hover)').matches) hoverFromEvent(e, false);
      }}
    >
      {toolbar}

      {sections.map((s) => {
        if (s.headingOnly) {
          return (
            <h2 className={`office-heading${s.sectionClass ? ` ${s.sectionClass}` : ''}`} key={s.anchor}>
              {s.title}
            </h2>
          );
        }
        const keys = [s.nodeKey, ...(s.quoteKeys ?? [])];
        const anns = keys.flatMap((k) => annotationsFor(k)).filter((a) => !belongsToSibling(sections, s, a.range, a.quote));
        const highlights = keys.flatMap((k) => sidecar?.forAnchor(k) ?? []);
        // A repaired bilingual projection may move a formerly mispaired row.
        // Never reinterpret an old saved range as a different prayer. Validate
        // its exact quote; relocate only an unambiguous occurrence in this
        // section. The sidecar record remains unchanged.
        const resolveSavedRange = (range: AnnotationRange | undefined, quote: string | undefined): AnnotationRange | undefined => {
          if (!range) return range;
          const lines = (range.lang === 'latin' ? s.latin : s.english)?.split('\n') ?? [];
          // §L.50.3 — Scripture positions saved before the verse number was
          // counted are off by a few characters: move to the saved words.
          if (/^(?:bible|verse):/.test(s.nodeKey)) {
            const start = nearestOccurrence(lines[range.line], quote, range.start);
            return start === null ? range : { ...range, start, end: start + quote!.trim().length };
          }
          if (!s.nodeKey.startsWith('section:') || !rootData?.['data-rubrics']) return range;
          if (!quote?.trim()) return undefined;
          if (lines[range.line]?.slice(range.start, range.end).trim() === quote.trim()) return range;
          const needle = quote.trim();
          const hits: AnnotationRange[] = [];
          for (let line = 0; line < lines.length; line++) {
            let start = lines[line].indexOf(needle);
            while (start >= 0) {
              hits.push({ ...range, line, start, end: start + needle.length });
              start = lines[line].indexOf(needle, start + Math.max(1, needle.length));
            }
          }
          return hits.length === 1 ? hits[0] : undefined;
        };
        // The other side is worked out afresh from the source range; a stored
        // `rangeAlt` or whole-line `quoteAlt` is not drawn (§L.50.5).
        const resolvedAnns = anns.map(a => {
          const range = resolveSavedRange(a.range, a.quote);
          const aligned = range && wordPairs
            ? alignPhrase(wordPairs, s, { srcLang: range.lang, idx: range.line, start: range.start, end: range.end })
            : null;
          const alt: AnnotationRange[] = range && aligned
            ? aligned.runs.map((run) => ({ ...run, lang: aligned.dstLang, line: range.line }))
            : [];
          return { a, range, alt };
        });
        const annMarks: AnnotationRange[] = resolvedAnns.flatMap(({ a, range, alt }) =>
          (range ? [range, ...alt] : []).map(r => ({ ...r, color: a.color, annotationId: a.id })),
        );
        // Noted annotations render as margin-callouts just below their line
        // (both layouts); rangeless legacy notes stay in the section list.
        const noteCallouts: NoteCallout[] = resolvedAnns.flatMap(({ a, range, alt }) => {
          if (!a.note) return [];
          const out: NoteCallout[] = [];
          if (range) out.push({ key: a.id, lang: range.lang, line: range.line, html: a.note, color: a.color });
          if (alt.length) out.push({ key: a.id, lang: alt[0].lang, line: alt[0].line, html: a.note, color: a.color });
          return out;
        });
        // Content-string matching only for sidecar highlights and rangeless
        // annotations (legacy/fallback) — keeps ranged highlights from
        // re-lighting every identical word.
        const wholeLines = new Set([s.latin, s.english].flatMap((t) => t?.split('\n').map((l) => l.trim()) ?? []));
        const isWholeLine = (q: string | null | undefined) => Boolean(q) && wholeLines.has(q!.trim());
        const quotes = [...new Set(
          [...anns.filter((a) => !a.range), ...highlights]
            .flatMap((a) => [a.quote, isWholeLine(a.quoteAlt) && !isWholeLine(a.quote) ? undefined : a.quoteAlt])
            .filter((q): q is string => Boolean(q)),
        )];
        const echoRange = echo?.section === s.anchor ? echo : null;
        const sectionLights = [
          ...(litSection === s.anchor ? lights ?? [] : []),
          ...(held?.section === s.anchor ? [held.light] : []),
        ];
        const sectionEcho = echo?.section === s.anchor ? livePhraseEcho : null;
        void annVersion;
        const folded = collapsible && collapsed.has(s.anchor);
        const isSpeakingThis = activeSection === s;
        const karaokeWord =
          isSpeakingThis && ttsState.activeWord
            ? {
                line: ttsState.activeWord.line,
                start: ttsState.activeWord.start,
                end: ttsState.activeWord.end,
              }
            : null;
        const initialMarks = hasInitialMarks(s.nodeKey);
        const monolingualEnglish = !s.latin && Boolean(s.english);
        const sectionTitleText = typeof s.title === 'string' ? s.title : s.anchor;
        return (
          <section
            className={`reader-section${s.sectionClass ? ` ${s.sectionClass}` : ''}${folded ? ' collapsed' : ''}${isSpeakingThis ? ' tts-speaking' : ''}`}
            key={s.anchor}
            ref={isSpeakingThis ? spokenSection : undefined}
            data-section={s.anchor}
            data-nodekey={s.nodeKey} data-verses={s.quoteKeys?.join(' ')}
          >
            <div
              className="head"
              onClick={collapsible ? () => {
                if (isSpeakingThis && !folded) tts.pause();
                toggleSection(s.anchor);
              } : undefined}
              role={collapsible ? 'button' : undefined}
              aria-expanded={collapsible ? !folded : undefined}
              title={collapsible ? (folded ? 'Unfold section' : 'Fold section away') : undefined}
            >
              {collapsible && <span className="chev">{folded ? '▸' : '▾'}</span>}
              <h3>{s.title}</h3>
              {s.english && (
                <button
                  type="button"
                  className={`tts-listen-btn${isSpeakingThis && ttsState.status === 'playing' ? ' active' : ''}`}
                  aria-label={isSpeakingThis && ttsState.status === 'playing' ? `Pause ${sectionTitleText}` : `Listen to ${sectionTitleText}`}
                  title="Listen in English and follow the highlighted words"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (folded) toggleSection(s.anchor);
                    if (isSpeakingThis) {
                      tts.togglePlayPause();
                    } else if (s.english) {
                      setListening({ anchor: s.anchor, context: passageContext });
                      tts.speakSection({
                        onJumpToPassage: returnToWord,
                        nodeKey: s.nodeKey,
                        title: sectionTitleText,
                        sourceLabel: s.nodeKey.startsWith('book:')
                          ? 'Library'
                          : s.nodeKey.startsWith('ref:')
                            ? 'Mass Reference'
                            : 'Liturgy & Scripture',
                        englishText: s.english,
                      });
                    }
                  }}
                >
                  {isSpeakingThis && ttsState.status === 'playing' ? '❚❚ Listening' : '♪ Listen'}
                </button>
              )}
              {s.meta}
            </div>
            {folded ? null : (
              <>
                {s.beforeText}
                {monolingualEnglish ? (
                  <div className="monolingual-english english" lang="en">
                    <TextLines
                      gloriaOmission={s.gloriaOmission}
                      counterpartLatin={s.latin}
                      text={s.english!}
                      quotes={quotes}
                      echoLine={echoRange?.from}
                      echoTo={echoRange?.to}
                      selectionEcho={sectionEcho?.lang === 'english' ? sectionEcho : undefined}
                      lights={sectionLights}
                      lang="english"
                      marks={annMarks}
                      notes={noteCallouts}
                      karaokeWord={karaokeWord}
                      initialMarks={initialMarks}
                    />
                  </div>
                ) : narrow ? (
                  <BilingualText
                    gloriaOmission={s.gloriaOmission}
                    layout="interleaved"
                    latin={s.latin}
                    english={s.english}
                    quotes={quotes}
                    echoLine={echoRange?.from}
                    echoTo={echoRange?.to}
                    selectionEcho={sectionEcho ?? undefined}
                    lights={sectionLights}
                    marks={annMarks}
                    notes={noteCallouts}
                    karaokeWord={karaokeWord}
                    initialMarks={initialMarks}
                  />
                ) : (
                  <div className="bilingual">
                    <div className="latin" lang="la">
                      <span className="lang-tag">Latine</span>
                      {s.latin ? (
                        <TextLines
                          gloriaOmission={s.gloriaOmission}
                          text={s.latin}
                          quotes={quotes}
                          echoLine={echoRange?.from}
                          echoTo={echoRange?.to}
                          selectionEcho={sectionEcho?.lang === 'latin' ? sectionEcho : undefined}
                          lights={sectionLights}
                          lang="latin"
                          marks={annMarks}
                          notes={noteCallouts}
                          initialMarks={initialMarks}
                        />
                      ) : (
                        <p style={{ opacity: 0.5 }}>—</p>
                      )}
                    </div>
                    <div className="english" lang="en">
                      <span className="lang-tag">English</span>
                      {s.english ? (
                        <TextLines
                          gloriaOmission={s.gloriaOmission}
                          suppressGloriaMarker={gloriaMarkerLocation(s.latin, s.english)?.lang === 'latin'}
                          counterpartLatin={s.latin}
                          text={s.english}
                          quotes={quotes}
                          echoLine={echoRange?.from}
                          echoTo={echoRange?.to}
                          selectionEcho={sectionEcho?.lang === 'english' ? sectionEcho : undefined}
                          lights={sectionLights}
                          lang="english"
                          marks={annMarks}
                          notes={noteCallouts}
                          karaokeWord={karaokeWord}
                          initialMarks={initialMarks}
                        />
                      ) : (
                        <p style={{ opacity: 0.5 }}>—</p>
                      )}
                    </div>
                  </div>
                )}
                {s.afterText}
                {anns.length > 0 && (
                  <div className="ann-list">
                    <div className="ann-heading">ANNOTATIONS</div>
                    {anns.map((a: Annotation) => (
                      <div className={`ann-item${a.note ? '' : ' ann-highlight'}`} key={a.id}>
                        <button
                          title={a.note ? 'Remove annotation' : 'Remove highlight'}
                          onClick={() => { removeAnnotation(a.id); setAnnVersion((v) => v + 1); }}
                        >
                          ×
                        </button>
                        <span className="quote">“{a.quote.slice(0, 90)}”</span>
                        {a.note && <div className="ck-content" dangerouslySetInnerHTML={{ __html: sanitizeHtml(a.note) }} />}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        );
      })}

      {activeSection && !isFolded && <div aria-hidden="true" data-tts-tail="" />}

      {callout && (
        <div
          ref={calloutElRef}
          className="xlate-callout"
          style={{
            left: callout.placement ? callout.placement.left : callout.anchor.left,
            top: callout.placement ? callout.placement.top : callout.anchor.top,
            visibility: callout.placement ? 'visible' : 'hidden',
          }}
          data-side={callout.placement?.side}
        >
          <TranslationBox {...callout.box} />
        </div>
      )}

      {menu && (
        <div
          className="ctx-menu"
          data-back-layer="selection-menu"
          onClickCapture={(e) => {
            // §L.46.5: every entry works from what the menu stored, so the
            // live selection (and Android's handles) can end here.
            if ((e.target as Element).closest('button')) window.getSelection()?.removeAllRanges();
          }}
          ref={menuElRef}
          style={{
            left: menu.placement ? menu.placement.left : menu.anchor.left,
            top: menu.placement ? menu.placement.top : menu.anchor.top,
            visibility: menu.placement ? 'visible' : 'hidden',
          }}
          data-side={menu.placement?.side}
          onMouseUp={(e) => e.stopPropagation()}
        >
          <div className="sel">“{menu.term.slice(0, 80)}{menu.term.length > 80 ? '…' : ''}”</div>
          {menu.match && <MatchHeading {...menu.match} />}
          {hostActions.length > 0 && (
            <div className="ctx-actions">
              {hostActions.map((action) => (
                <button key={action.label} onClick={() => { action.run(); setMenu(null); }}>
                  {action.label}
                </button>
              ))}
            </div>
          )}
          {onAction && (
            <>
              <button onClick={() => { onAction({ kind: 'meaning', term: menu.term, nodeKey: menu.nodeKey }); setMenu(null); }}>
                ✠ Catholic meaning of “{menu.term.slice(0, 24)}{menu.term.length > 24 ? '…' : ''}”
              </button>
              <button onClick={() => { onAction({ kind: 'similar', term: menu.term, nodeKey: menu.nodeKey }); setMenu(null); }}>
                ≈ Similar passages (vector)
              </button>
              <button onClick={() => { onAction({ kind: 'crossrefs', term: menu.term, nodeKey: menu.nodeKey }); setMenu(null); }}>
                🕸 Cross-references (graph)
              </button>
            </>
          )}
          <button onClick={() => { void copyText(menu.term); setMenu(null); }}>
            ⧉ Copy
          </button>
          <button
            onClick={() => {
              // Share-passage landing (operator directive 2026-08-16): the
              // copied link opens the plaque page, whose CTA opens the app
              // here. Destination = the current app position (its hash when
              // one exists, else today's reader).
              const today = new Date();
              const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
              const dest = /^#\/(day|verse|section|acc)\//.test(location.hash) ? location.hash : `#/day/${iso}`;
              const section = sectionFor(menu.section);
              const url = shareUrl(shareLandingHash({
                quote: menu.term,
                quoteAlt: alignedAlt(menu) ?? undefined,
                title: typeof section?.title === 'string' ? section.title : undefined,
                source: section ? section.nodeKey.replace(/^section:/, '') : (menu.nodeKey ?? undefined),
                dest,
              }));
              void copyText(url);
              setMenu(null);
            }}
          >
            ⛓ Share passage
          </button>
          <button onClick={() => { highlight(menu); setMenu(null); }}>
            ▮ Highlight
          </button>
          <div className="mark-palette" aria-label="Highlight colour">
            {(['gold','rose','sky','moss'] as const).map(c => <button key={c} type="button" title={'Highlight in ' + c}
              aria-label={'Highlight in ' + c} onClick={() => { highlight(menu,c); setMenu(null); }}><span data-ink={c}/></button>)}
          </div>
          <button onClick={() => { setNoteFor(menu); setNoteText(''); setMenu(null); }}>
            ✎ Annotate
          </button>
          {onCapture && (
            <button
              onClick={() => {
                onCapture({ quote: menu.term, quoteAlt: alignedAlt(menu), anchor: menu.nodeKey });
                setMenu(null);
              }}
            >
              ✎ Add to Journal/Homily notes
            </button>
          )}
          {menuExtras?.({ term: menu.term, nodeKey: menu.nodeKey, line: menu.line, close: () => setMenu(null) })}
        </div>
      )}

      {noteFor && (
        <div
          className="ctx-menu"
          data-back-layer="note-box"
          ref={menuElRef}
          style={{
            left: noteFor.placement ? noteFor.placement.left : noteFor.anchor.left,
            top: noteFor.placement ? noteFor.placement.top : noteFor.anchor.top,
            visibility: noteFor.placement ? 'visible' : 'hidden',
          }}
          data-side={noteFor.placement?.side}
        >
          <div className="sel">“{noteFor.term.slice(0, 60)}…”</div>
          <div style={{ padding: '4px 8px', width: 320 }}>
            <Suspense fallback={<div aria-busy="true" style={{ minHeight: 96 }} />}>
              <RichTextEditor
                preset="compact"
                placeholder="Margin note…"
                onReady={(editor) => editor.editing.view.focus()}
                onChange={setNoteText}
              />
            </Suspense>
            <div className="jsc-toolbar">
              <button
                className="primary"
                onClick={() => {
                  if (noteFor.nodeKey) {
                    addAnnotation({
                      ...source, sectionAnchor: noteFor.section ?? undefined,
                      nodeKey: noteFor.nodeKey,
                      quote: noteFor.term,
                      quoteAlt: matchingText(noteFor.section, noteFor.range),
                      range: noteFor.range,
                      note: noteText,
                      color: 'gold',
                    });
                    setAnnVersion((v) => v + 1);
                  }
                  setNoteFor(null);
                }}
              >
                Save annotation
              </button>
              <button onClick={() => setNoteFor(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


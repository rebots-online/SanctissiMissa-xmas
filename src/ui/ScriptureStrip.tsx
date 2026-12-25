import { armSound, cancelHoverSound, cue, hoverSound } from '../core/theme/navigationSound.ts';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CorpusDb } from '../core/data/corpusDb.ts';
import { useBackLayer } from './backLayers.ts';
import './scriptureStrip.css';

type Props = { db: CorpusDb; active?: string | null; navigate: (ref: string) => void };
type Book = ReturnType<CorpusDb['getBooks']>[number];

export default function ScriptureStrip({ db, active, navigate }: Props) {
  const books = useMemo(() => db.getBooks(), [db]);
  const nav = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const source = useRef<HTMLButtonElement | null>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);
  const [panel, setPanel] = useState<{ book: Book; left: number; top: number } | null>(null);
  const [chapter, setChapter] = useState<number | null>(null);
  // With a mouse the panel is a hover card that leaves with the pointer.
  useBackLayer('scripture-chapters', panel !== null && !matchMedia('(hover: hover)').matches, () => setPanel(null));
  const [edges, setEdges] = useState([true, false]);
  const book = panel?.book;
  const verses = useMemo(() => {
    if (!book || chapter === null) return [];
    const rows = db.getChapter(book.key, chapter);
    return [...new Set(rows.map(v => Number(v.nodeKey.split('/').pop())).filter(Number.isInteger))].sort((a,b) => a-b);
  }, [db, book, chapter]);

  useEffect(() => {
    document.addEventListener('pointerdown', armSound);
    document.addEventListener('keydown', armSound);
    return () => {
      cancelHoverSound();
      document.removeEventListener('pointerdown', armSound);
      document.removeEventListener('keydown', armSound);
    };
  }, []);

  function measure() {
    const el = track.current;
    if (el) setEdges([el.scrollLeft < 1, el.scrollWidth - el.clientWidth - el.scrollLeft < 1]);
  }
  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    const observer = new ResizeObserver(() => { measure(); setPanel(null); });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    track.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    measure();
  }, [active, books]);
  useEffect(() => {
    if (!panel) return;
    const dismiss = (e: Event) => {
      if (!nav.current?.contains(e.target as Node)) setPanel(null);
    };
    const close = () => setPanel(null);
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      window.removeEventListener('resize', close);
    };
  }, [panel]);

  function reveal(b: Book, el: HTMLButtonElement) {
    window.clearTimeout(hoverTimer.current);
    if (book === b) return;
    source.current = el;
    const r = el.getBoundingClientRect();
    const width = Math.min(392, window.innerWidth - 12);
    setChapter(null);
    setPanel({ book: b, left: Math.max(6, Math.min(r.left + r.width/2 - 70, window.innerWidth - width - 6)),
      top: nav.current!.getBoundingClientRect().bottom - 2 });
  }
  function go(ref: string) {
    cue(ref.split('/').length === 3 ? 'verse' : 'chapter');
    setPanel(null);
    source.current?.focus({ preventScroll: true });
    navigate(ref);
  }
  function arrow(direction: number) {
    return <button type="button" className="scr-step" aria-label={direction < 0 ? 'Earlier books' : 'Later books'}
      disabled={edges[direction < 0 ? 0 : 1]} onClick={() => {
        const el = track.current!;
        el.scrollBy({ left: direction * Math.max(90, el.clientWidth * .76), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }}>{direction < 0 ? '‹' : '›'}</button>;
  }
  function focusFirst(selector: string) {
    requestAnimationFrame(() => nav.current?.querySelector<HTMLButtonElement>(selector)?.focus());
  }
  return <nav className="mapstrip scr-books" ref={nav} aria-label="Books of Scripture"
    onPointerLeave={e => {
      window.clearTimeout(hoverTimer.current);
      if (e.pointerType === 'mouse') setPanel(null);
    }}
    onKeyDown={e => {
      if (e.key === 'Escape' && panel) {
        e.preventDefault();
        setPanel(null);
        source.current?.focus({ preventScroll: true });
      }
    }}>
    {arrow(-1)}
    <div className="scr-track" ref={track} onScroll={() => { measure(); setPanel(null); }}>
      {books.map(b => <button type="button" key={b.key}
        className={'mstation' + (b.testament === 'NT' ? ' seg-faithful' : '') + (active === b.key ? ' active' : '')}
        aria-current={active === b.key ? 'step' : undefined} aria-expanded={book === b}
        onPointerEnter={e => { if (e.pointerType === 'mouse') { reveal(b, e.currentTarget); hoverSound(); } }}
        onPointerLeave={cancelHoverSound}
        onClick={e => {
          cue('book');
          if (book === b && e.detail > 0 && !matchMedia('(hover: hover)').matches) setPanel(null);
          else reveal(b, e.currentTarget);
          if (!e.detail) focusFirst('.scr-chapters button');
        }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            reveal(b, e.currentTarget);
            focusFirst('.scr-chapters button');
          }
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            setPanel(null);
            const next = e.key === 'ArrowLeft' ? e.currentTarget.previousElementSibling : e.currentTarget.nextElementSibling;
            (next as HTMLElement | null)?.focus();
          }
        }}>
        <span className="mdot" /><span>{b.title || b.key}</span>
      </button>)}
    </div>
    {arrow(1)}
    {panel && book && <div className="scr-panel" data-back-layer="scripture-chapters" key={book.key} style={{ left: panel.left, top: panel.top, maxHeight: `min(410px, 100dvh - ${panel.top + 8}px)` }}>
      <header>
        <button type="button" onClick={() => go(book.key)}>{book.title} · All chapters</button>
        <button type="button" aria-label="Close" onClick={() => setPanel(null)}>×</button>
      </header>
      <div className="scr-chapters" aria-label="Chapters" role="group">
        {Array.from({ length: book.chapters }, (_, i) => i + 1).map(n =>
          <button type="button" key={n} aria-expanded={chapter === n}
            onPointerEnter={e => {
              if (e.pointerType !== 'mouse') return;
              hoverSound();
              window.clearTimeout(hoverTimer.current);
              if (chapter === null) setChapter(n);
              else hoverTimer.current = window.setTimeout(() => setChapter(n), 100);
            }}
            onPointerLeave={() => { cancelHoverSound(); window.clearTimeout(hoverTimer.current); }}
            onFocus={() => setChapter(n)}
            onClick={() => { cue('chapter'); setChapter(n); }}
            onKeyDown={e => {
              if (e.key === 'ArrowRight' || e.key === 'Enter') {
                e.preventDefault();
                setChapter(n);
                focusFirst('.scr-verses button');
              }
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault();
                const next = e.key === 'ArrowUp' ? e.currentTarget.previousElementSibling : e.currentTarget.nextElementSibling;
                (next as HTMLElement | null)?.focus();
              }
            }}>Chapter {n} <span aria-hidden="true">›</span></button>)}
      </div>
      {chapter === null && <div className="scr-hint">Choose a chapter to see its verses.</div>}
      {chapter !== null && <div className="scr-verses" key={chapter} role="group" aria-label={'Chapter ' + chapter + ' verses'}
        onKeyDown={e => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            focusFirst('.scr-chapters [aria-expanded=true]');
          }
        }}>
        <button type="button" onClick={() => go(book.key + '/' + chapter)}>Read chapter {chapter}</button>
        {verses.map(v => <button key={v} type="button" aria-label={'Verse ' + v}
          onClick={() => go([book.key, chapter, v].join('/'))}>{v}</button>)}
      </div>}
    </div>}
  </nav>;
}

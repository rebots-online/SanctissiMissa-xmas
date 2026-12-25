import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { useBackLayer } from './backLayers.ts';
import MapFlyout, { type FlyoutData } from './MapFlyout.tsx';

export interface MapAction { label: string; run: () => void }
type Teaching = Omit<FlyoutData, 'x' | 'y'>;

/** Shared pointer, touch, and keyboard teaching/context affordance. */
export function useMapInteraction(teaching: Teaching, actions: MapAction[], activate: () => void, suppressTip = false) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const delay = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const held = useRef(false);
  const [tip, setTip] = useState<FlyoutData | null>(null);
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  function cancel() {
    if (delay.current !== null) window.clearTimeout(delay.current);
    delay.current = null; start.current = null;
  }
  function show() {
    const r = trigger.current?.getBoundingClientRect();
    if (r && !point && !suppressTip) setTip({ ...teaching, x: r.left, y: r.bottom + 6 });
  }
  function open(x?: number, y?: number) {
    const r = trigger.current?.getBoundingClientRect();
    if (!r || !actions.length) return;
    setTip(null);
    setPoint({ x: x ?? r.left, y: y ?? r.bottom });
  }
  function close(restore = false) {
    setPoint(null);
    if (restore) trigger.current?.focus({ preventScroll: true });
    setTip(null);
  }
  useBackLayer('map-menu', point !== null, () => close(true));
  const properKey = JSON.stringify(teaching.propers ?? []);
  useEffect(() => () => cancel(), []);
  useEffect(() => {
    setTip(null); setPoint(null); cancel();
  }, [teaching.title, teaching.subtitle, teaching.about, teaching.incipit?.la, teaching.incipit?.en, properKey, suppressTip]);
  useEffect(() => {
    if (!point) return;
    menu.current?.querySelector('button')?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!menu.current?.contains(target) && !trigger.current?.contains(target)) close();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(true); }
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [point]);
  useEffect(() => {
    const hide = () => { setTip(null); cancel(); };
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, []);
  const handlers: ButtonHTMLAttributes<HTMLButtonElement> & { 'data-press-menu': string } = {
    'data-press-menu': '',
    'aria-describedby': tip ? id : undefined,
    'aria-haspopup': actions.length ? 'menu' : undefined,
    'aria-expanded': point ? true : undefined,
    onPointerEnter: e => { if (e.pointerType !== 'touch' && !e.buttons) show(); },
    onPointerLeave: () => { setTip(null); cancel(); },
    onFocus: e => { if (e.currentTarget.matches(':focus-visible')) show(); },
    onBlur: () => setTip(null),
    onPointerDown: e => {
      held.current = false; cancel();
      if (e.pointerType !== 'touch' || !actions.length) return;
      const { clientX: x, clientY: y } = e;
      start.current = { x, y };
      delay.current = window.setTimeout(() => {
        held.current = true;
        open(x, y);
        cancel();
      }, 500);
    },
    onPointerMove: e => {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel();
    },
    onPointerCancel: cancel,
    onPointerUp: cancel,
    onContextMenu: e => { e.preventDefault(); e.stopPropagation(); cancel(); held.current = true; open(e.clientX, e.clientY); },
    onKeyDown: e => {
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault(); e.stopPropagation(); open();
      } else if (e.key === 'Escape') setTip(null);
    },
    onClick: e => {
      e.stopPropagation();
      if (held.current && e.detail !== 0) { held.current = false; e.preventDefault(); return; }
      held.current = false;
      setTip(null); setPoint(null); activate();
    },
  };
  const layers = <>
    {tip && <MapFlyout {...tip} id={id} />}
    {point && createPortal(
      <div ref={menu} role="menu" aria-label={teaching.title} className="mass-context-menu" data-back-layer="map-menu"
        style={{ left: Math.max(8, Math.min(point.x, window.innerWidth - 228)), top: Math.max(8, Math.min(point.y, window.innerHeight - actions.length * 48 - 20)) }}
        onBlur={e => { if (e.relatedTarget && !menu.current?.contains(e.relatedTarget as Node)) close(); }}
        onKeyDown={e => {
          if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
          e.preventDefault();
          const items = Array.from(menu.current?.querySelectorAll('button') ?? []);
          const i = items.indexOf(document.activeElement as HTMLButtonElement);
          const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
          items[next]?.focus();
        }}>
        {actions.map(action => <button type="button" role="menuitem" key={action.label}
          onClick={e => { e.stopPropagation(); close(true); action.run(); }}>{action.label}</button>)}
      </div>, document.body)}
  </>;
  return { trigger, handlers, layers, hide: () => setTip(null) };
}

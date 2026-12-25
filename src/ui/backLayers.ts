/**
 * §L.46.4 — Back closes what is on top first.
 *
 * A layer is anything that floats over the page, that the person opened, and
 * that can be closed without leaving the page. Every layer calls
 * `useBackLayer`; nothing else in the application handles Back.
 * `tests/backLayers.source.test.ts` fails when a floating element does not.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';

export const BACK_LAYER_NAMES = [
  'explanation', 'of-comparison', 'more-menu', 'date-flyout', 'presentation-tray',
  'route-picker', 'mass-branch', 'map-menu', 'scripture-chapters', 'selection-menu',
  'note-box', 'annotation-menu', 'about-viewer', 'purchase-sheet', 'diagnostics', 'guided-tour',
] as const;
export type BackLayerName = (typeof BACK_LAYER_NAMES)[number];

interface LayerRecord { id: number; name: BackLayerName; index: number; close: () => void }

const OPENING_ENTRY = { view: 'map', panel: false, index: 0 } as const;
const SHIELD_ENTRY = { view: 'map', panel: false, index: 1, shield: true } as const;
/** How long an arrival the module asked for is still recognised as its own. */
const EXPECTED_MS = 500;

let layers: LayerRecord[] = [];
let nextId = 1;
/** Index of the history entry on show, and whether that entry is the shield. */
let current = 0;
let onShield = false;
let expected: { index: number; until: number } | null = null;
let screenRequested = false;

function moveBy(delta: number, arriveAt: number): void {
  expected = { index: arriveAt, until: Date.now() + EXPECTED_MS };
  history.go(delta);
}

function arrive(index: number, shield: boolean): void {
  current = index;
  onShield = shield;
}

function screenChanged(index: number, shield: boolean): void {
  arrive(index, shield);
  for (const layer of layers) if (layer.index > index) layer.index = index;
}

function leaveShieldIfIdle(): void {
  if (onShield && layers.length === 0 && expected === null) moveBy(-1, current - 1);
}

function openLayer(name: BackLayerName, close: () => void): () => void {
  if (current === 0) {
    // Android closes the application from the first entry without telling the
    // page, so the opening screen gets one entry for Back to consume.
    history.pushState(SHIELD_ENTRY, '');
    arrive(SHIELD_ENTRY.index, true);
  }
  const id = nextId++;
  layers.push({ id, name, index: current, close });
  return () => {
    const before = layers.length;
    layers = layers.filter((layer) => layer.id !== id);
    if (layers.length < before && layers.length === 0) setTimeout(leaveShieldIfIdle, 0);
  };
}

/** While `open` is true, Back closes this layer first. Callers do nothing else. */
export function useBackLayer(name: BackLayerName, open: boolean, close: () => void): void {
  const latest = useRef(close);
  useLayoutEffect(() => { latest.current = close; });
  useEffect(() => (open ? openLayer(name, () => latest.current()) : undefined), [name, open]);
}

/** Writes the opening entry. Called once, when the application mounts. */
export function initBackLayers(): void {
  history.replaceState(OPENING_ENTRY, '');
  arrive(0, false);
  expected = null;
  screenRequested = false;
}

/** Adds a history entry for a new screen. */
export function pushScreen(view: string, panel: boolean): void {
  history.pushState({ view, panel, index: current + 1 }, '');
  arrive(current + 1, false);
}

/** Goes back one screen even when a layer is open, for the page's own buttons. */
export function backToPreviousScreen(): void {
  screenRequested = true;
  history.back();
}

/** First statement of the `popstate` handler: true when the screen must not change. */
export function handleBackLayerPop(state: unknown): boolean {
  const entry = (state ?? {}) as { index?: unknown; shield?: unknown };
  const arrived = typeof entry.index === 'number' ? entry.index : 0;
  const shield = entry.shield === true;

  const own = expected !== null && Date.now() <= expected.until && expected.index === arrived;
  expected = null;
  if (own) {
    arrive(arrived, shield);
    return true;
  }

  const requested = screenRequested;
  screenRequested = false;
  const top = layers[layers.length - 1];
  if (!requested && arrived < current && top && top.index >= current) {
    layers = layers.filter((layer) => layer !== top);
    top.close();
    if (onShield && layers.length === 0) arrive(arrived, shield);
    else moveBy(current - arrived, current);
    return true;
  }

  screenChanged(arrived, shield);
  leaveShieldIfIdle();
  return false;
}

/**
 * Whether going back to `state` changes what is on the screen. A panel cannot
 * be reopened by Back, so an entry that remembers one open changes nothing
 * when the same screen is showing without it.
 */
export function popChangesScreen(
  state: { view?: string; panel?: boolean },
  shown: { view: string; panel: boolean },
): boolean {
  return (state.view ?? 'map') !== shown.view || (shown.panel && !state.panel);
}

/**
 * §L.46.4 — Back closes what is on top first. The real module runs against a
 * history that behaves like the browser's: moves arrive later as `popstate`,
 * and a push drops the entries ahead of it.
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {
  backToPreviousScreen, handleBackLayerPop, initBackLayers, popChangesScreen, pushScreen, useBackLayer, type BackLayerName,
} from '../src/ui/backLayers.ts';

const wait = (ms = 15) => new Promise((resolve) => setTimeout(resolve, ms));

class BrowserHistory {
  entries: unknown[] = [null];
  at = 0;
  left = false;
  onpop: (state: unknown) => void = () => {};
  get state() { return this.entries[this.at]; }
  pushState(state: unknown) { this.entries = [...this.entries.slice(0, this.at + 1), structuredClone(state)]; this.at++; }
  replaceState(state: unknown) { this.entries[this.at] = structuredClone(state); }
  back() { this.go(-1); }
  forward() { this.go(1); }
  go(delta: number) {
    setTimeout(() => {
      const to = this.at + delta;
      if (to < 0) { this.left = true; return; }
      if (to >= this.entries.length || delta === 0) return;
      this.at = to;
      this.onpop(this.state);
    }, 1);
  }
}

/** Runs one `useBackLayer` call the way React does, without a page. */
function mount(name: BackLayerName, close: () => void) {
  const refs: { current: unknown }[] = [];
  let effect: { deps: unknown[]; cleanup: void | (() => void) } | null = null;
  const internals = (React as unknown as Record<string, { ReactCurrentDispatcher: { current: unknown } }>)
    .__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED;
  // Stands in for a component: React calls it once per render.
  function Window({ open }: { open: boolean }) { useBackLayer(name, open, close); return null; }
  const render = (open: boolean) => {
    let hook = 0;
    const queued: (() => void)[] = [];
    const before = internals.ReactCurrentDispatcher.current;
    internals.ReactCurrentDispatcher.current = {
      useRef: (initial: unknown) => (refs[hook++] ??= { current: initial }),
      useLayoutEffect: (run: () => void) => { run(); },
      useEffect: (run: () => void | (() => void), deps: unknown[]) => {
        if (effect && deps.every((d, i) => Object.is(d, effect!.deps[i]))) return;
        queued.push(() => { effect?.cleanup?.(); effect = { deps, cleanup: run() }; });
      },
    };
    try { Window({ open }); } finally { internals.ReactCurrentDispatcher.current = before; }
    queued.forEach((run) => run());
  };
  return render;
}

let page: BrowserHistory;
let view: string;
let panel: boolean;
const closed: string[] = [];

/** A window: `open()` and `shut()` are the person's own taps. */
function layer(name: BackLayerName) {
  const api = { isOpen: false, open() { api.isOpen = true; render(true); }, shut() { api.isOpen = false; render(false); } };
  const render = mount(name, () => { closed.push(name); api.shut(); });
  render(false);
  return api;
}
function goTo(next: string, withPanel = false) { view = next; panel = withPanel; pushScreen(next, withPanel); }
async function back() { page.back(); await wait(); }

beforeEach(async () => {
  await wait();
  page = new BrowserHistory();
  (globalThis as { history?: unknown }).history = page;
  view = 'map'; panel = false; closed.length = 0;
  initBackLayers();
  page.onpop = (state) => {
    if (handleBackLayerPop(state)) return;
    const st = state as { view: string; panel: boolean };
    view = st.view; panel = st.panel;
  };
});

for (const screen of ['map', 'reader']) {
  test(`one window open on ${screen}: Back closes it and nothing else`, async () => {
    if (screen !== 'map') goTo(screen);
    const w = layer('explanation');
    w.open();
    await back();
    assert.equal(w.isOpen, false);
    assert.equal(view, screen);
    await back();
    if (screen === 'map') assert.equal(page.left, true); else assert.equal(view, 'map');
  });

  test(`two windows on ${screen} close newest first`, async () => {
    if (screen !== 'map') goTo(screen);
    const a = layer('mass-branch'); const b = layer('explanation');
    a.open(); b.open();
    await back();
    assert.deepEqual([a.isOpen, b.isOpen, view], [true, false, screen]);
    await back();
    assert.deepEqual([a.isOpen, b.isOpen, view, page.left], [false, false, screen, false]);
    assert.deepEqual(closed, ['explanation', 'mass-branch']);
  });

  test(`Close on ${screen} leaves no extra Back press`, async () => {
    if (screen !== 'map') goTo(screen);
    const w = layer('of-comparison');
    w.open(); await wait(); w.shut(); await wait();
    await back();
    if (screen === 'map') assert.equal(page.left, true); else assert.equal(view, 'map');
  });

  test(`a menu entry that changes the screen from ${screen}: Back returns there, once`, async () => {
    if (screen !== 'map') goTo(screen);
    const menu = layer('map-menu');
    menu.open(); await wait();
    menu.shut(); goTo('reference'); await wait();
    assert.equal(view, 'reference');
    await back();
    assert.equal(view, screen);
    await back();
    if (screen === 'map') assert.equal(page.left, true); else assert.equal(view, 'map');
  });

  test(`a menu replaced by a window on ${screen} needs one Back`, async () => {
    if (screen !== 'map') goTo(screen);
    const menu = layer('selection-menu'); const box = layer('note-box');
    menu.open(); await wait();
    menu.shut(); box.open(); await wait();
    await back();
    assert.deepEqual([menu.isOpen, box.isOpen, view, page.left], [false, false, screen, false]);
    assert.deepEqual(closed, ['note-box']);
    await back();
    if (screen === 'map') assert.equal(page.left, true); else assert.equal(view, 'map');
  });

  test(`a drawer left open on ${screen} closes only after Back has returned there`, async () => {
    if (screen !== 'map') goTo(screen);
    const drawer = layer('diagnostics');
    drawer.open(); await wait();
    goTo('bible'); await wait();
    await back();
    assert.deepEqual([view, drawer.isOpen], [screen, true]);
    await back();
    assert.deepEqual([view, drawer.isOpen, page.left], [screen, false, false]);
  });
}

test("the meaning panel's Close closes the panel although a drawer is open", async () => {
  goTo('reader');
  goTo('reader', true);
  const drawer = layer('presentation-tray');
  drawer.open();
  backToPreviousScreen(); await wait();
  assert.deepEqual([view, panel, drawer.isOpen], ['reader', false, true]);
  await back();
  assert.deepEqual([view, drawer.isOpen], ['reader', false]);
});

test("the browser's Forward closes nothing", async () => {
  goTo('reader'); goTo('bible');
  await back();
  const w = layer('scripture-chapters');
  w.open();
  page.forward(); await wait();
  assert.deepEqual([view, w.isOpen, closed], ['bible', true, []]);
});

test('Back on the opening screen with nothing open leaves the application', async () => {
  await back();
  assert.equal(page.left, true);
});

test('two quick Back presses close the window, then go back one screen', async () => {
  goTo('reader'); goTo('bible');
  const w = layer('scripture-chapters');
  w.open();
  page.back(); await wait(150); page.back(); await wait();
  assert.deepEqual([w.isOpen, view], [false, 'reader']);
});

test('a pop that changes nothing on screen does not silence the next screen', () => {
  // Back onto the entry of a panel the reader already closed with its button.
  assert.equal(popChangesScreen({ view: 'reader', panel: true }, { view: 'reader', panel: false }), false);
  assert.equal(popChangesScreen({ view: 'map', panel: false }, { view: 'map', panel: false }), false);
  assert.equal(popChangesScreen({ view: 'reader', panel: false }, { view: 'reader', panel: true }), true);
  assert.equal(popChangesScreen({ view: 'map', panel: false }, { view: 'reader', panel: false }), true);
});

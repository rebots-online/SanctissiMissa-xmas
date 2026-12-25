import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// §L.61.4: the strings are a closed set.
const P1 = 'SanctissiMissa stopped unexpectedly and has reopened. If this happens when you press Listen, sound is not working in this copy of the app.';
const T1 = 'SanctissiMissa stopped. Please close it and open it again.';

test('§L.61.2 the notice asks the application once and shows P1 with Dismiss', () => {
  const source = read('src/ui/PageRestartNotice.tsx');
  assert.ok(source.includes(`'${P1}'`), 'P1 is the signed string');
  assert.ok(source.includes("invoke<boolean>('page_restart_notice')"));
  assert.ok(source.includes('isTauri()'));
  assert.ok(source.includes('className="page-restart-notice" role="alert"'));
  assert.ok(source.includes('<button type="button" onClick={() => setShown(false)}>Dismiss</button>'));
  // A line, not a window, menu or drawer: no back layer.
  assert.equal(source.includes('useBackLayer'), false);
  assert.equal(source.includes('data-back-layer'), false);
});

test('§L.61.2 the notice is the first child of the root element', () => {
  const app = read('src/App.tsx');
  const root = app.lastIndexOf('<div className="app"');
  assert.ok(root > 0);
  const after = app.slice(root);
  const firstChild = after.slice(after.indexOf('>') + 1).trimStart();
  assert.ok(firstChild.startsWith('<PageRestartNotice />'), firstChild.slice(0, 60));
  assert.equal(app.split('<PageRestartNotice />').length, 2, 'rendered once');
});

test('§L.61.2 the line is full width with the voice banner colours and padding', () => {
  const css = read('src/styles.css');
  const rule = /\.page-restart-notice \{([^}]*)\}/.exec(css)?.[1] ?? '';
  const banner = /\.voice-gate-banner \{([^}]*)\}/.exec(read('src/ui/library/library.css'))?.[1] ?? '';
  const value = (block: string, name: string) => new RegExp(`(?:^|[;\\s])${name}:\\s*([^;]+);`).exec(block)?.[1].trim();
  assert.equal(value(rule, 'width'), '100%');
  for (const name of ['background', 'color', 'padding']) {
    assert.ok(value(banner, name), `${name} in the banner`);
    assert.equal(value(rule, name), value(banner, name), name);
  }
});

test('§L.61.2 the application registers the watcher, the state and the command', () => {
  const lib = read('src-tauri/src/lib.rs');
  assert.ok(lib.includes('mod page_watch;'));
  assert.ok(lib.includes('.manage(page_watch::PageWatch::default())'));
  assert.ok(lib.includes('.setup(page_watch::watch)'));
  assert.ok(lib.includes('page_watch::page_restart_notice'));
  const watch = read('src-tauri/src/page_watch.rs');
  assert.ok(watch.includes(`"${T1}"`), 'T1 is the signed string');
  assert.ok(watch.includes('connect_web_process_terminated'));
  assert.ok(watch.includes('get_webview_window("main")'));
  assert.ok(/\[target\.'cfg\(target_os = "linux"\)'\.dependencies\]\s*\nwebkit2gtk = "2\.0"/.test(read('src-tauri/Cargo.toml')));
});

/**
 * §L.46.4, "The test that catches a missed window": every element that floats
 * over the page either closes with Back (`useBackLayer`) or is on the closed
 * list below with the reason why not. Its limit: an element made to float only
 * by a style computed at run time is not seen.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { BACK_LAYER_NAMES } from '../src/ui/backLayers.ts';

const ROOT = resolve(import.meta.dirname, '..');
const SRC = join(ROOT, 'src');
const MISSED = 'This window does not close with the Back button: call useBackLayer or add it to NOT_A_LAYER with a reason.';

const HINT = 'a hover or focus hint; it vanishes by itself';
const ALWAYS_THERE = 'a button or label that is always there';
const TOUR_DRAWING = "drawing around the tour's target";
const CHATBOT = 'the chatbot, which Lite does not include';
const NOT_A_LAYER: Record<string, string> = {
  'map-flyout': HINT, 'xlate-callout': HINT, 'reference-of-callout': HINT,
  'inspector-overlay': 'the meaning and journal panel; already a screen of its own in the history',
  'lost-passage': 'belongs to the passage screen; Back already does what its only button does',
  'annx-menu-scrim': 'the backdrop of the annotation menu',
  'inspector-open-btn': ALWAYS_THERE, 'tray-handle': ALWAYS_THERE, 'sam-update-chip': ALWAYS_THERE, 'version-tag': ALWAYS_THERE,
  'tts-mini-player': 'the audio player; Back must not stop the reading (L.45)',
  'orientation-offer': 'the application showed it, it does not cover the page, and Back must not answer it for the person',
  'tour-spotlight': TOUR_DRAWING, 'tour-spotlight-cutout': TOUR_DRAWING, 'tour-spotlight-halo': TOUR_DRAWING,
  'jsc-toast': 'a passing message', 'sm-splash': 'the start-up picture',
  'chat-badge': CHATBOT, 'chat-panel': CHATBOT, 'model-picker-content': CHATBOT, 'model-picker-menu': CHATBOT,
};
const CHATBOT_FILES = ['ChatView.tsx', 'ChatBadge.tsx', 'ModelPicker.tsx'];
/** The two chatbot-only panel hosts that build a fixed style object in code. */
const FIXED_IN_CODE = ['src/ui/JournalSidecar.tsx', 'src/ui/MeaningPanel.tsx'];

const files = (readdirSync(SRC, { recursive: true }) as string[]).map((f) => join(SRC, f));
const name = (file: string) => relative(ROOT, file).replaceAll('\\', '/');
const parse = (file: string, text: string) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const code = files.filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.d.ts')).map((f) => parse(name(f), readFileSync(f, 'utf8')));

function visit(node: ts.Node, each: (node: ts.Node) => void): void {
  each(node);
  ts.forEachChild(node, (child) => visit(child, each));
}
const lineOf = (node: ts.Node) => node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;

/** Class sets of the selectors whose rule makes the matched element float. */
const floatingSelectors: string[][] = [];
for (const file of files.filter((f) => f.endsWith('.css'))) {
  const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, selectors, body] of css.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
    const z = Number(/(?:^|[;\s])z-index:\s*(-?\d+)/.exec(body)?.[1] ?? 0);
    if (!/(?:^|[;\s])position:\s*fixed/.test(body) && !(/(?:^|[;\s])position:\s*absolute/.test(body) && z >= 50)) continue;
    for (const selector of selectors.replace(/:(?:not|has|where|is)\([^)]*\)/g, '').split(',')) {
      const subject = selector.trim().split(/[\s>+~]+/).pop() ?? '';
      if (subject.includes('::')) continue;
      const classes = [...subject.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
      if (classes.length > 0) floatingSelectors.push(classes);
    }
  }
}

function literals(node: ts.Node): string[] {
  const words: string[] = [];
  visit(node, (n) => {
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n)) words.push(...n.text.split(/\s+/).filter(Boolean));
  });
  return words;
}

type Tag = ts.JsxOpeningElement | ts.JsxSelfClosingElement;
function attribute(tag: Tag, wanted: string): ts.JsxAttribute | undefined {
  return tag.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === wanted);
}
const isFixed = (p: ts.Node): boolean => ts.isPropertyAssignment(p) && p.name.getText().replace(/['"]/g, '') === 'position'
  && ts.isStringLiteralLike(p.initializer) && p.initializer.text === 'fixed';

/** The JSX tag an expression stands for, through parentheses, `&&`, `? :` and a const. */
function tagsOf(expression: ts.Node, source: ts.SourceFile): Tag[] {
  if (ts.isParenthesizedExpression(expression)) return tagsOf(expression.expression, source);
  if (ts.isJsxElement(expression)) return [expression.openingElement];
  if (ts.isJsxSelfClosingElement(expression)) return [expression];
  if (ts.isBinaryExpression(expression)) return tagsOf(expression.right, source);
  if (ts.isConditionalExpression(expression)) return [...tagsOf(expression.whenTrue, source), ...tagsOf(expression.whenFalse, source)];
  if (!ts.isIdentifier(expression)) return [];
  const found: Tag[] = [];
  visit(source, (n) => {
    if (ts.isVariableDeclaration(n) && n.name.getText() === expression.text && n.initializer) found.push(...tagsOf(n.initializer, source));
  });
  return found;
}

function floatingElements(source: ts.SourceFile): Tag[] {
  const portals = new Set<Tag>();
  const tags: Tag[] = [];
  visit(source, (n) => {
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) tags.push(n);
    if (ts.isCallExpression(n) && /(^|\.)createPortal$/.test(n.expression.getText())) tagsOf(n.arguments[0], source).forEach((t) => portals.add(t));
  });
  return tags.filter((tag) => {
    if (portals.has(tag) || tag.tagName.getText() === 'dialog' || attribute(tag, 'aria-modal')) return true;
    const role = attribute(tag, 'role');
    if (role && literals(role).some((r) => ['dialog', 'alertdialog', 'menu'].includes(r))) return true;
    const style = attribute(tag, 'style');
    let fixed = false;
    if (style) visit(style, (n) => { fixed ||= isFixed(n); });
    if (fixed) return true;
    const className = attribute(tag, 'className');
    if (!className?.initializer) return false;
    const own = new Set(literals(className));
    const computed = !ts.isStringLiteral(className.initializer);
    return floatingSelectors.some((classes) => classes.every((c) => own.has(c)) || (computed && classes.some((c) => own.has(c))));
  });
}

function missedWindows(source: ts.SourceFile): string[] {
  return floatingElements(source).filter((tag) => {
    const layer = attribute(tag, 'data-back-layer')?.initializer;
    if (layer && ts.isStringLiteral(layer) && (BACK_LAYER_NAMES as readonly string[]).includes(layer.text)) return false;
    const className = attribute(tag, 'className');
    return !(className && literals(className).some((c) => Object.hasOwn(NOT_A_LAYER, c)));
  }).map((tag) => `${source.fileName}:${lineOf(tag)} <${tag.tagName.getText()} ${attribute(tag, 'className')?.getText() ?? ''}> ${MISSED}`);
}

test('every floating element closes with Back or is on the list with a reason', () => {
  assert.deepEqual(code.flatMap(missedWindows), []);
});

test('the scan still sees windows: an unregistered one is reported', () => {
  const sample = parse('sample.tsx', `
    export const A = () => <div className="fine"><dialog className="new-window" /></div>;
    export const B = ({ x }) => <div className={\`ctx-menu \${x}\`} />;
    const panel = <section>hello</section>;
    export const C = () => createPortal(panel, document.body);
    export const D = () => <div style={{ position: 'fixed' }} />;
    export const E = () => <div role="menu" data-back-layer="map-menu" />;
    export const F = () => <div role="menu" data-back-layer="no-such-name" />;`);
  const reported = missedWindows(sample);
  assert.deepEqual(reported.map((r) => Number(/:(\d+)/.exec(r)![1])), [2, 3, 4, 6, 8]);
  assert.ok(reported.every((r) => r.endsWith(MISSED)));
});

test('each layer name has an element and exactly one useBackLayer call', () => {
  const calls: string[] = [];
  const elements = new Set<string>();
  for (const source of code) visit(source, (n) => {
    if (ts.isCallExpression(n) && n.expression.getText() === 'useBackLayer') calls.push(...literals(n.arguments[0]));
    if (ts.isJsxAttribute(n) && n.name.getText() === 'data-back-layer') literals(n).forEach((l) => elements.add(l));
  });
  assert.deepEqual(calls.sort(), [...BACK_LAYER_NAMES].sort());
  assert.deepEqual([...elements].sort(), [...BACK_LAYER_NAMES].sort());
});

test('every class on the list still exists', () => {
  const used = new Set(code.flatMap((source) => {
    const words: string[] = [];
    visit(source, (n) => { if (ts.isJsxAttribute(n) && n.name.getText() === 'className') words.push(...literals(n)); });
    return words;
  }));
  assert.deepEqual(Object.keys(NOT_A_LAYER).filter((c) => !used.has(c)), []);
});

test('nothing but backLayers.ts and the one onPop in App.tsx handles Back', () => {
  const found: string[] = [];
  for (const source of code) {
    if (source.fileName === 'src/ui/backLayers.ts') continue;
    visit(source, (n) => {
      if (ts.isPropertyAccessExpression(n) && /(^|\.)history$/.test(n.expression.getText()) && ['back', 'go', 'pushState'].includes(n.name.text)) {
        found.push(`${source.fileName}:${lineOf(n)} ${n.getText()}`);
      }
      if (ts.isCallExpression(n) && /addEventListener$/.test(n.expression.getText()) && literals(n.arguments[0]).includes('popstate')) {
        found.push(`${source.fileName} popstate ${n.arguments[1].getText()}`);
      }
      if (ts.isPropertyAccessExpression(n) && n.name.text === 'onpopstate') found.push(`${source.fileName}:${lineOf(n)} onpopstate`);
    });
  }
  assert.deepEqual(found, ['src/App.tsx popstate onPop']);
});

test('no other code builds a fixed style object', () => {
  const found = new Set<string>();
  for (const source of code) visit(source, (n) => {
    if (!isFixed(n)) return;
    let up: ts.Node = n;
    while (up.parent && !ts.isJsxAttribute(up)) up = up.parent;
    if (!ts.isJsxAttribute(up)) found.add(source.fileName);
  });
  assert.deepEqual([...found].sort(), FIXED_IN_CODE);
});

test('the chatbot stays out of what main.tsx can reach', () => {
  const reached = new Set<string>();
  const follow = (file: string) => {
    if (reached.has(file) || !existsSync(file)) return;
    reached.add(file);
    const text = readFileSync(file, 'utf8');
    if (!/\.tsx?$/.test(file)) return;
    visit(parse(file, text), (n) => {
      const spec = (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) ? n.moduleSpecifier
        : ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword ? n.arguments[0] : undefined;
      if (spec && ts.isStringLiteralLike(spec) && spec.text.startsWith('.')) follow(resolve(dirname(file), spec.text));
    });
  };
  follow(join(SRC, 'main.tsx'));
  assert.ok(reached.has(join(SRC, 'ui', 'SectionReader.tsx')), 'the walk no longer reaches the application');
  assert.deepEqual([...reached].filter((f) => CHATBOT_FILES.some((c) => f.endsWith(c))).map(name), []);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { APP_LINKS } from '../src/core/model/appLinks.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const about = read('src/content/about.ts');
const privacy = read('public/privacy-policy.html');
const architecture = read('DOCS/ARCHITECTURE.md');
const signed = architecture.slice(architecture.indexOf('### L.58 '), architecture.indexOf('### L.71 '));

/** The text of one quoted block of §L.58, from its italic heading to the next one. */
function quoted(from: string, to: string): string {
  const block = signed.slice(signed.indexOf(from), signed.indexOf(to));
  return block.split('\n').filter(line => line.startsWith('>')).map(line => line.replace(/^> ?/, '')).join('\n').trim();
}

test('About says the signed words, slot by slot', () => {
  const slots = about.replaceAll('${APP_LINKS.sourceCodeLabel}', APP_LINKS.sourceCodeLabel);
  for (const [name, next] of [['*Purpose*', '*Acknowledgements*'], ['*Acknowledgements*', '*Privacy*'], ['*Privacy*', '*License*'], ['*License*', '**Privacy page**']]) {
    const text = quoted(name, next);
    assert.ok(text.length > 100, name);
    assert.ok(slots.includes(text), `${name} differs from §L.58`);
  }
});

test('About makes none of the earlier claims and names the services it uses', () => {
  for (const gone of ['does not transmit any data', 'proprietary', 'nothing references outside']) assert.ok(!about.includes(gone), gone);
  for (const named of ['Bookstore', 'RevenueCat', 'Hugging Face']) assert.ok(about.includes(named), named);
});

test('the source address is written once in src and used by About and the loading screen', () => {
  const holders: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|tsx|css|html|md)$/.test(name) && readFileSync(path, 'utf8').includes('github.com/rebots-online/sanctissimissa-lite')) holders.push(name);
    }
  };
  walk(new URL('../src', import.meta.url).pathname);
  assert.deepEqual(holders, ['appLinks.ts']);
  assert.equal(APP_LINKS.sourceCode, `https://${APP_LINKS.sourceCodeLabel}`);
  assert.match(read('src/ui/AboutView.tsx'), /href=\{APP_LINKS\.sourceCode\}/);
  assert.match(read('src/ui/SplashScreen.tsx'), /\{APP_LINKS\.sourceCodeLabel\}/);
});

test('the privacy page is the signed text, without analytics', () => {
  assert.doesNotMatch(privacy, /firebase|analytics/i);
  for (const named of ['RevenueCat', 'Hugging Face']) assert.ok(privacy.includes(named), named);
  const plain = privacy.replace(/<[^>]+>/g, '').replaceAll('&amp;', '&');
  const paragraphs = quoted('**Privacy page**', '**Supersedes**').split('\n').filter(Boolean);
  assert.equal(paragraphs.length, 11);
  for (const paragraph of paragraphs) {
    const [, heading, text] = /^\*\*(.+?)\.\*\* (.*)$/.exec(paragraph)!;
    assert.ok(privacy.includes(`<h2>${heading}</h2>`), heading);
    assert.ok(plain.includes(text), heading);
  }
});

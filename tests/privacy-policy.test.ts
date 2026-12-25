import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { APP_LINKS } from '../src/core/model/appLinks.ts';

test('published privacy policy is included and linked from About', () => {
  const html = readFileSync(new URL('../public/privacy-policy.html', import.meta.url), 'utf8');
  assert.match(html, /<title>Privacy Policy[^<]*SanctissiMissa<\/title>/);
  assert.match(html, /Effective date:<\/strong> 2026-04-03/);
  assert.match(html, /App identifier:<\/strong> mba\.robin\.helloword/);
  assert.match(html, /<\/html>\s*$/);
  assert.equal(APP_LINKS.privacyPolicy, 'https://sanctissimissa.online/privacy-policy.html');
  const about = readFileSync(new URL('../src/ui/AboutView.tsx', import.meta.url), 'utf8');
  assert.match(about, /href=\{APP_LINKS\.privacyPolicy\}[^>]*>Privacy Policy<\/a>/);
});

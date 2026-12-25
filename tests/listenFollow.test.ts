import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { activeSpokenSection } from '../src/ui/listenFollow.ts';

const ctx = JSON.stringify(['mass', '2026-12-24', undefined]);
const sections = [
  { anchor: 'introit', nodeKey: 'k1', english: 'Lift up your gates.' },
  { anchor: 'introit-again', nodeKey: 'k1', english: 'Lift up your gates.' },
  { anchor: 'title', nodeKey: 'k2', english: 'Heading', headingOnly: true },
];
const listening = { anchor: 'introit', context: ctx };

test('§L.45.3 only the owning reader, anchor, context, key and text select the active section', () => {
  assert.equal(activeSpokenSection(sections, true, listening, ctx, 'k1', 'Lift up your gates.'), sections[0]);
  assert.equal(activeSpokenSection(sections, false, listening, ctx, 'k1', 'Lift up your gates.'), undefined);
  assert.equal(activeSpokenSection(sections, true, null, ctx, 'k1', 'Lift up your gates.'), undefined);
  assert.equal(activeSpokenSection(sections, true, listening, JSON.stringify(['mass', '2026-12-25', undefined]), 'k1', 'Lift up your gates.'), undefined);
  assert.equal(activeSpokenSection(sections, true, listening, ctx, 'other', 'Lift up your gates.'), undefined);
  assert.equal(activeSpokenSection(sections, true, listening, ctx, 'k1', 'Different text.'), undefined);
  assert.equal(activeSpokenSection(sections, true, { anchor: 'title', context: ctx }, ctx, 'k2', 'Heading'), undefined);
});

test('§L.45.1 two sections sharing a corpus key: only the one listened to is active', () => {
  const second = activeSpokenSection(sections, true, { anchor: 'introit-again', context: ctx }, ctx, 'k1', 'Lift up your gates.');
  assert.equal(second, sections[1]);
});

test('§L.45.9 the selection echo is not drawn on the line carrying the word highlight', () => {
  // .tsx cannot be loaded by the node test runner; assert the two source guards (as bilingualRubrics does).
  const source = readFileSync('src/ui/BilingualText.tsx', 'utf8');
  assert.equal(source.split('hasSelectionEcho && selectionEcho && !lineKaraoke').length - 1, 1);
  assert.equal(source.split('enSelectionEcho && karaokeWord?.line !== i ? (').length - 1, 1);
  assert.equal(/\{enSelectionEcho \? \(/.test(source), false);
});

test('§L.45 reader wiring: ownership drives the speaking state and leaving releases without stopping', () => {
  const source = readFileSync('src/ui/SectionReader.tsx', 'utf8');
  assert.ok(source.includes('const isSpeakingThis = activeSection === s;'));
  assert.equal(source.includes('ttsState.activeNodeKey === s.nodeKey'), false);
  assert.ok(source.includes('useLayoutEffect(() => () => { tts.releasePassage(returnToWord); }, [tts, returnToWord]);'));
  assert.ok(source.includes('onJumpToPassage: returnToWord,'));
  assert.ok(source.includes('title="Listen in English and follow the highlighted words"'));
  assert.equal(source.includes('sm.tts.follow'), false);
});

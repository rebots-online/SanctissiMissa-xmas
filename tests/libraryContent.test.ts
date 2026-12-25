import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { editionSections, resolveReadingAnchor, validateEditionContent } from '../src/core/library/content.ts';

const included = JSON.parse(readFileSync('content/library/included.json', 'utf8')) as {
  editions: { editionId: string; sha256: string; content: unknown }[];
};

test('included Haydock edition validates and projects cleanly into monolingual ReaderSections', () => {
  const haydock = validateEditionContent(included.editions[0].content);
  assert.equal(haydock.editionId, 'haydock-commentary-en');
  assert.equal(haydock.catalogueId, 'C002');
  const sections = editionSections(haydock);
  assert.ok(sections.length >= 5);
  assert.equal(sections[0].latin, null, 'Monolingual English edition must not fabricate Latin text');
  assert.ok(sections[0].english && sections[0].english.includes('In the beginning'));
  assert.deepEqual(resolveReadingAnchor(haydock, 'john-1', 'john-1-14'), {
    kind: 'book',
    editionId: 'haydock-commentary-en',
    sectionId: 'john-1',
    blockId: 'john-1-14',
  });
});

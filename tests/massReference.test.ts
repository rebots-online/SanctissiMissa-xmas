import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allReferenceArticles,
  articleById,
  articleForStation,
  articleToReaderSections,
  REFERENCE_COMPARISON_PARAGRAPHS,
  referenceComparisonLines,
  searchReferenceArticles,
  validateMassReferenceCorpus,
} from '../src/core/reference/massReference.ts';
import { MASS_ORDO } from '../src/core/model/massOrdo.ts';

test('Mass Reference corpus validates with 37 articles covering all 31 MASS_ORDO stations', () => {
  const check = validateMassReferenceCorpus();
  assert.equal(check.ok, true, `Validation errors: ${check.errors.join('; ')}`);
  const all = allReferenceArticles();
  assert.equal(all.length, 37);

  const intros = all.filter((a) => a.group === 'introduction');
  assert.equal(intros.length, 6);

  for (const st of MASS_ORDO) {
    const art = articleForStation(st.id);
    assert.ok(art, `Missing Mass Reference article for station ${st.id}`);
    assert.equal(art.stationId, st.id);
  }
});

test('Ite, missa est article enforces 1960 Codex Rubricarum §507 (AAS 52) dismissal rule', () => {
  const ite = articleForStation('ite');
  assert.ok(ite);
  const fullText = `${ite.summary} ${ite.body.join(' ')}`;
  assert.match(fullText, /507/);
  assert.match(fullText, /Ite, missa est is the usual dismissal/i);
  assert.match(fullText, /Benedicamus Domino is used only when a liturgical procession/i);
  assert.match(fullText, /Requiescant in pace/i);
});

test('Mass Reference search and SectionReader projection work with comparison toggle', () => {
  const hits = searchReferenceArticles('lavabo');
  assert.ok(hits.some((a) => a.stationId === 'lavabo'));

  const canon = articleById('station-canon');
  assert.ok(canon);
  const sections = articleToReaderSections(canon);
  assert.equal(sections.length, 2);
  assert.equal(sections[0].latin, null);
  assert.ok(sections[0].english && sections[0].english.includes('Roman Canon'));
  assert.equal(sections[1].nodeKey, 'ref:station-canon/ordinary-form');

  assert.equal(validateMassReferenceCorpus().ok, true);
  assert.equal(Object.keys(REFERENCE_COMPARISON_PARAGRAPHS).length, 37);
  assert.deepEqual(referenceComparisonLines(canon), [0, 4]);
});

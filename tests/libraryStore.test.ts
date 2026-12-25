import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIBRARY_STATE_SETTING_KEY, LibraryStore, type LibrarySettingsBackend } from '../src/core/library/store.ts';

function memoryBackend(initial: Record<string, string> = {}, failPersist = false): LibrarySettingsBackend & { fail: boolean } {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    fail: failPersist,
    getSetting(k) { return map.get(k) ?? null; },
    setSetting(k, v) { map.set(k, v); },
    async persist() {
      if (this.fail) throw new Error('Simulated disk failure');
    },
  };
}

test('LibraryStore recovers cleanly from corrupt JSON and rolls back failed persists', async () => {
  const backend = memoryBackend({ [LIBRARY_STATE_SETTING_KEY]: '{broken-json' });
  const store = new LibraryStore(backend);
  assert.deepEqual(store.installedList(), []);

  await store.markInstalled({
    editionId: 'haydock-commentary-en',
    workId: 'work-c002',
    catalogueId: 'C002',
    title: 'Haydock Catholic Bible Commentary',
    author: 'George Leo Haydock',
    version: '1.0.0',
    sha256: 'a'.repeat(64),
    byteLength: 1024,
    access: 'free',
    installedAt: '2026-12-06T12:00:00.000Z',
    source: 'included',
  });
  const bm = await store.addBookmark({
    editionId: 'haydock-commentary-en',
    sectionId: 'john-1',
    label: 'Last Gospel note',
    excerpt: 'In the beginning was the Word',
  });
  assert.equal(store.bookmarksFor('haydock-commentary-en').length, 1);

  // Removing installed edition preserves bookmarks and progress
  await store.setProgress({
    editionId: 'haydock-commentary-en',
    sectionId: 'john-1',
    percent: 60,
    updatedAt: '2026-12-06T12:05:00.000Z',
  });
  await store.removeInstalled('haydock-commentary-en');
  assert.equal(store.getInstalled('haydock-commentary-en'), null);
  assert.equal(store.bookmarksFor('haydock-commentary-en')[0].id, bm.id);
  assert.equal(store.getProgress('haydock-commentary-en')?.percent, 60);

  // Rollback when persist throws
  backend.fail = true;
  await assert.rejects(() => store.removeBookmark(bm.id), /Simulated disk failure/);
  assert.equal(store.bookmarksFor('haydock-commentary-en').length, 1);
});

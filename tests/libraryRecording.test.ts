import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LibraryMediaStore } from '../src/core/library/media.ts';
import { LibraryStore } from '../src/core/library/store.ts';
import { RecordingController } from '../src/core/library/recording.ts';

test('RecordingController saves local voice memo blob + metadata and deletes both cleanly', async () => {
  const store = new LibraryStore(null);
  const media = new LibraryMediaStore();
  const controller = new RecordingController({
    store,
    media,
    adapter: {
      isSupported: () => true,
      async start() {
        return {
          async stop() {
            return {
              blob: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' }),
              mimeType: 'audio/webm',
              durationSec: 4.2,
            };
          },
          cancel() {},
        };
      },
    },
  });

  await controller.startRecording();
  assert.equal(controller.isRecording(), true);
  const saved = await controller.stopAndSave({
    editionId: 'haydock-commentary-en',
    sectionId: 'john-1',
    title: 'Homily reflection on John 1:14',
  });
  assert.equal(controller.isRecording(), false);
  assert.equal(store.recordingsFor('haydock-commentary-en').length, 1);
  assert.equal((await media.getRecordingBlob(saved.id))?.size, 4);

  await controller.deleteRecording(saved.id);
  assert.equal(store.recordingsFor('haydock-commentary-en').length, 0);
  assert.equal(await media.getRecordingBlob(saved.id), null);
});

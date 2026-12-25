/**
 * Lets `for await` read a stream where the web view cannot do it itself.
 *
 * The package that turns text into sounds unpacks its data with `for await`
 * over a stream, in a step nobody waits for. An older web view (Android 13's
 * version 109, for one) has no such reading: the step fails unseen and the
 * text step never answers, so Listen stays on "Preparing the reading…".
 *
 * The worker imports this module before any other, because the package
 * unpacks as soon as it is loaded.
 */
interface IterableStream {
  getReader(): ReadableStreamDefaultReader<unknown>;
  [Symbol.asyncIterator]?: () => AsyncGenerator<unknown, void, undefined>;
}

const streams = ReadableStream.prototype as unknown as IterableStream;

if (!streams[Symbol.asyncIterator]) {
  Object.defineProperty(streams, Symbol.asyncIterator, {
    configurable: true,
    writable: true,
    async *value(this: IterableStream) {
      const reader = this.getReader();
      let finished = false;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) { finished = true; return; }
          yield value;
        }
      } catch (error) {
        finished = true;
        throw error;
      } finally {
        // Leaving the loop early ends the stream, as the built-in reading does.
        if (!finished) await reader.cancel();
        reader.releaseLock();
      }
    },
  });
}

export {};

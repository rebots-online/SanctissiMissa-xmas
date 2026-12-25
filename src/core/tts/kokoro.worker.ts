import { AutoTokenizer, env, RawAudio, StyleTextToSpeech2Model, Tensor } from '@huggingface/transformers';
import { KokoroTTS, type GenerateOptions } from 'kokoro-js';
import { KOKORO_REPO, KOKORO_REVISION, type KokoroVoiceId } from './kokoroAssets.ts';
import wasmUrl from '../../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import wasmModuleUrl from '../../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs?url';

// Dedicated worker: Transformers configuration and inference never interfere with
// another model or the reader thread. All model and voice bytes arrive verified
// from the shared store; no CDN model or voice download can occur in this worker.
const voices = new Map<string, Float32Array>();
class SharedKokoro extends KokoroTTS {
  // Adapt public Kokoro generate_from_ids to use our verified voice bytes instead
  // of upstream's unpinned browser-cache/main-branch voice download.
  override async generate_from_ids(input_ids: Tensor, { voice = 'af_heart', speed = 1 }: GenerateOptions = {}) {
    const embeddings = voices.get(voice);
    if (!embeddings) throw new Error('Verified Kokoro voice not loaded: ' + voice);
    const start = 256 * Math.min(Math.max((input_ids.dims.at(-1) ?? 2) - 2, 0), 509);
    const { waveform } = await this.model({
      input_ids,
      style: new Tensor('float32', embeddings.slice(start, start + 256), [1, 256]),
      speed: new Tensor('float32', [speed], [1]),
    });
    return new RawAudio(waveform.data as Float32Array, 24000);
  }
}

let engine: SharedKokoro | null = null;
type Request =
  | { id: number; kind: 'init'; assets: Record<string, ArrayBuffer> }
  | { id: number; kind: 'voice'; voice: KokoroVoiceId; bytes: ArrayBuffer }
  | { id: number; kind: 'generate'; text: string; voice: KokoroVoiceId };
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Request>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};
scope.onmessage = async ({ data }) => {
  try {
    if (data.kind === 'init') {
      if (!env.backends.onnx.wasm) throw new Error('ONNX WASM backend unavailable');
      env.backends.onnx.wasm.numThreads = 1;
      env.backends.onnx.wasm.proxy = false;
      env.backends.onnx.wasm.wasmPaths = {
        wasm: new URL(wasmUrl, self.location.href).href,
        mjs: new URL(wasmModuleUrl, self.location.href).href,
      };
      env.allowLocalModels = true;
      env.allowRemoteModels = false; // Only verified bytes; no network fallback.
      env.useBrowserCache = false;
      env.useFSCache = false;
      env.useCustomCache = true;
      const files = data.assets;
      env.customCache = {
        async match(key: string) {
          const prefix = `https://huggingface.co/${KOKORO_REPO}/resolve/${KOKORO_REVISION}/`;
          const localPrefix = `${env.localModelPath.replace(/\/$/, '')}/${KOKORO_REPO}/`;
          const name = key.startsWith(prefix) ? key.slice(prefix.length) : key.startsWith(localPrefix) ? key.slice(localPrefix.length) : null;
          if (name === null) return undefined;
          const file = files[name];
          if (!file) return new Response(null, { status: 404 });
          return new Response(file, { headers: { 'Content-Length': String(file.byteLength) } });
        },
        async put() { throw new Error('Unexpected network model cache write'); },
      } as unknown as typeof env.customCache;
      // Load from the verified in-memory cache. Neither from_pretrained call uses
      // main or an unpinned model identifier.
      const [model, tokenizer] = await Promise.all([
        StyleTextToSpeech2Model.from_pretrained(KOKORO_REPO, { device: 'wasm', dtype: 'q8', revision: KOKORO_REVISION, local_files_only: true }),
        AutoTokenizer.from_pretrained(KOKORO_REPO, { revision: KOKORO_REVISION, local_files_only: true }),
      ]);
      engine = new SharedKokoro(model, tokenizer);
      for (const name of Object.keys(files)) delete files[name];
      scope.postMessage({ id: data.id, ok: true });
    } else if (data.kind === 'voice') {
      voices.set(data.voice, new Float32Array(data.bytes));
      scope.postMessage({ id: data.id, ok: true });
    } else {
      if (!engine) throw new Error('Kokoro inference engine is not initialized');
      const audio = await engine.generate(data.text, { voice: data.voice, speed: 1 });
      if (audio.sampling_rate !== 24000 || !audio.audio.length) throw new Error('Kokoro produced no valid PCM audio');
      const samples = audio.audio.slice();
      scope.postMessage({ id: data.id, ok: true, samples, sampleRate: audio.sampling_rate }, [samples.buffer]);
    }
  } catch (error) {
    scope.postMessage({ id: data.id, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
};

import { invoke, isTauri } from '@tauri-apps/api/core';
import type { SharedModelFile } from '../storage/sharedAssets.ts';

/** §L.47.2: the application (desktop, Android) makes the sound natively; a browser does not. */
export function usesNativeKokoro(): boolean {
  return isTauri();
}

/** §L.47.12: where the full-precision model is the faster choice. */
export function prefersFullModel(): boolean {
  return usesNativeKokoro() || (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated === true;
}

async function call<T>(command: string, request: unknown): Promise<T> {
  try {
    return await invoke<T>(command, { request });
  } catch (reason) {
    throw new Error(String(reason));
  }
}

export function loadNative(file: SharedModelFile): Promise<{ threads: number; loadMs: number }> {
  return call('kokoro_native_control', { op: 'load', model: { repo: file.repo, path: file.path, sha256: file.sha256, byteLength: file.byteLength } });
}

export async function unloadNative(): Promise<void> {
  await call('kokoro_native_control', { op: 'unload' });
}

/** 24 kHz mono signed 16-bit samples for one piece (§L.47.3). */
export async function synthesizeNative(ids: number[], style: Float32Array): Promise<Int16Array> {
  const reply = await call<ArrayBuffer | number[]>('kokoro_native_synthesize', { ids, style: Array.from(style), speed: 1 });
  const samples = reply instanceof ArrayBuffer ? new Int16Array(reply) : new Int16Array(Uint8Array.from(reply).buffer);
  if (!samples.length) throw new Error('Invalid Kokoro waveform');
  return samples;
}

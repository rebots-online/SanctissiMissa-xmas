import type { Server } from 'node:http';
import type { Embedder, OllamaClient, StartProgram } from './lib.mjs';

export function createAdminStudioServer(opts?: {
  repoRoot?: string;
  ollama?: OllamaClient;
  fetchImpl?: typeof fetch;
  /** Stand-ins for the programs a run starts, in tests. */
  start?: StartProgram;
  embedder?: Embedder;
}): Server;

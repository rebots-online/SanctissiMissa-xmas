import type { Server } from 'node:http';
import type { OllamaClient } from './lib.mjs';

export function createAdminStudioServer(opts?: {
  repoRoot?: string;
  ollama?: OllamaClient;
}): Server;

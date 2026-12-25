export function stamp(options: {
  mode: 'run' | 'raise';
  now?: number;
  wait?: (ms: number) => void;
  lock?: { major: number; minor: number; build: number } | null;
  io?: {
    readFileSync: typeof import('node:fs').readFileSync;
    writeFileSync: (...args: unknown[]) => void;
    existsSync: typeof import('node:fs').existsSync;
  };
}): { version: string; versionCode: number; versionCodeFloor: number };

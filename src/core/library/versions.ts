const TRIPLE_RE = /^(\d+)\.(\d+)\.(\d+)$/;

export function parseVersionTriple(version: string): [number, number, number] {
  const m = TRIPLE_RE.exec(version.trim());
  if (!m) throw new Error(`Invalid edition version triple: ${version}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function compareVersionTriples(a: string, b: string): number {
  const pa = parseVersionTriple(a);
  const pb = parseVersionTriple(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

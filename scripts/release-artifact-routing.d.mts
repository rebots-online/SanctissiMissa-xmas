export const GIT_BLOB_LIMIT: number;
export type Artifact = { filename: string; size_bytes: number };
export function routeArtifact(size: number): 'git' | 'release';
export function writeOversizeIgnores(directory: string, artifacts: Artifact[]): void;
export function verifyManifest(manifest: unknown, directory: string): Promise<{file: string; filename: string; route: 'git' | 'release'}[]>;
export function publishOversize(manifestPath: string, repo: string): Promise<void>;

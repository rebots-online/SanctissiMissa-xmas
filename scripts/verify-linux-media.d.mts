export const MEDIA_PLUGIN_DIR: string;
export const REQUIRED_MEDIA_PLUGINS: readonly string[];
export const OUTPUT_MEDIA_PLUGINS: readonly string[];
export function missingMediaPlugins(names: readonly string[]): string[];
export function listMediaPlugins(appImage: string, exec?: (file: string, args: string[], options: object) => unknown): string[];

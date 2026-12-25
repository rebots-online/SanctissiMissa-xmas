/** Known executable model manifests. A digest index is storage metadata, not an engine. */
import type { SharedModelFile } from '../storage/sharedAssets.ts';

export interface RegisteredModelDescriptor {
  id: string;
  label: string;
  engineId: string;
  purpose: 'tts' | 'chat' | 'embedding';
  languages: readonly string[];
  source: { repo: string; revision: string };
  files: readonly SharedModelFile[];
  /** Optional selectable resources, acquired only for the selected voice. */
  voices?: Readonly<Record<string, SharedModelFile>>;
}
export type RegisteredModelAvailability = 'checking' | 'installed' | 'available' | 'incompatible' | 'permission' | 'unavailable';

export function compatibleModels(models: readonly RegisteredModelDescriptor[], engineId: string, purpose: RegisteredModelDescriptor['purpose'], language: string) {
  return models.filter(model => model.engineId === engineId && model.purpose === purpose && model.languages.includes(language));
}

export function requiredModelFiles(model: RegisteredModelDescriptor, voiceId?: string): readonly SharedModelFile[] {
  const voice = voiceId ? model.voices?.[voiceId] : undefined;
  return voice ? [...model.files, voice] : model.files;
}

import type { PublishedEditionRecord } from './types.ts';

export const STUDY_LIBRARY_ALL_KEY = 'study_library_all';

export function canAccessEdition(
  edition: PublishedEditionRecord,
  activeEntitlements: readonly string[],
): boolean {
  if (edition.access === 'free' || edition.catalogueId === 'C002') {
    return true;
  }
  if (!edition.entitlementKey) return false;
  return (
    activeEntitlements.includes(edition.entitlementKey) ||
    activeEntitlements.includes(STUDY_LIBRARY_ALL_KEY)
  );
}

/**
 * §L.45.3 — the one section a reader may show as "being read". Only the reader
 * that started the reading (`owns`) can have one, and only for the anchor and
 * passage context in which Listen was pressed.
 */
export function activeSpokenSection<T extends { anchor: string; nodeKey: string; english?: string | null; headingOnly?: boolean }>(
  sections: readonly T[],
  owns: boolean,
  listening: { anchor: string; context: string } | null,
  context: string,
  activeNodeKey: string | null,
  activeEnglish: string,
): T | undefined {
  if (!owns || !listening || listening.context !== context) return undefined;
  return sections.find(s => !s.headingOnly && s.anchor === listening.anchor &&
    s.nodeKey === activeNodeKey && s.english === activeEnglish);
}

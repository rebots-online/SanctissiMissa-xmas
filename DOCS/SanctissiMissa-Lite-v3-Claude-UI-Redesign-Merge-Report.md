# SanctissiMissa Lite v3.2.50828 — Claude’s UI redesign and merge

**Date** 2026-12-12 Toronto · **Scope** Lite reader, Mass map and guided tour · **Application commit** [735ec31](https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05/commit/735ec31f580bdd370e716f98647beedea219839a) · **Build instructions** [BUILD-V3.md](BUILD-V3.md)

## What changed

| UI change | What made it into Lite | Claude commit |
|---|---|---|
| Mass map | A new invitation above the map opens **My Journal**. It does not create a passage link. | `279f1c6` |
| Tour sequence | **Your journal** comes first, followed by Holy Mass, Missal Reader, Scripture, Divine Office and Settings. | `279f1c6` |
| Starting the tour | The startup offer is off by default. **Settings → Start guided tour** starts or restarts it. | `d674e39` |
| Ending the tour | **Done** saves completion. It replaces the earlier **Ask next time** and **Don’t ask again** choices. | `517668d` → `86ddc02` |
| Companion separation | The guided tour works independently of chatbot commands, which are disabled in Lite. | `b68aaab` |

## What the merge preserved

The two branches shared `5cc611b`, which made About available while the database loads. Claude’s five later commits ended at `279f1c6`. The integration branch at `6b522a4` already contained the reader changes and build tooling. Only `src/App.tsx` overlapped. Relative to Claude’s version, the combined file drops the AudioMiniPlayer import, its mount and a blank line. The reader retains the removal of Listen and its active playback wiring. Dormant speech source remains.

The repository helper `scripts/build-integration.sh` now selects `735ec31f580bdd370e716f98647beedea219839a`. Previously downloaded helpers pinned to `0fd3564` will still build the earlier UI. Use the updated repository helper.

## Limits

This is a source merge. No new build, device test, deployment or Play submission was performed. The journal invitation opens the journal view. The tour’s description of returning to a passage does not establish that saved highlights navigate correctly or that HelloWord v2 annotations migrate. Neither was implemented by these five commits.

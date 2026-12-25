# SanctissiMissa Lite · Offline journey review

Project owner Robin · Design and verification Codex · 2026-12-15
Design branch `design/stitch-journeys-20261215` · Signed §K at 07c52e7c · ledger c713e6db
Sources 56355ba4 and e98f8592 · Manifest 73d26f09 · Revised prototype 3b3e3a30

Open [SanctissiMissa-Stitch.html](./SanctissiMissa-Stitch.html) locally in a browser. Use Journeys to choose a starting point, the screen and layout menus to inspect an export, and Back to restore context. The [Figma index](https://www.figma.com/design/abFMUBsqrqYKGfFF0MEINc?node-id=2-2) links each journey to its expected return path. The original HTML is the visual source.

## Review results

All 22 layouts rendered in Chromium with networking disabled at the specified 390, 820 or 1440 CSS pixel width. Document width matched viewport width in each export. A representative route ran for each journey. The annotation check covered all four colours and three sources. Green opened Philippians 4:7 in Scripture. Yellow, Blue and Pink opened the Introit, John 1:23 and Vespers. A second navigation from Yellow to Scripture and back recovered the same highlighted phrase and filtered list. The desktop Settings test switched to Dark, opened Missal Reader, returned, and switched back to Light. A separate reload check verified the stored mode. The preview substitutes a local library icon for the migrated Settings export’s invalid icon text at render time.

| Path | Goal | Starting action | Observed preview result |
| --- | --- | --- | --- |
| [J1](https://www.figma.com/design/abFMUBsqrqYKGfFF0MEINc?node-id=2-12) | Follow today’s Mass | Missal Reader → Introit | Read the day’s proper |
| [J2](https://www.figma.com/design/abFMUBsqrqYKGfFF0MEINc?node-id=2-37) | Find my place | Missal Reader → active Introit tab → marked text | Confirm the active part and return to the phrase |
| [J3](https://www.figma.com/design/abFMUBsqrqYKGfFF0MEINc?node-id=2-62) | Choose a station | Holy Mass → Introitus | Open the Introit in the Missal |
| [J4](https://www.figma.com/design/abFMUBsqrqYKGfFF0MEINc?node-id=2-87) | Change the day | Feast title → Next day / previous day | Confirm a celebration |
| [J5](https://www.figma.com/design/abFMUBsqrqYKGfFF0MEINc?node-id=2-112) | Pray an Hour | Divine Office → Vesperæ → Psalms | Read the first antiphon |
| [J6](https://www.figma.com/design/abFMUBsqrqYKGfFF0MEINc?node-id=2-137) | Look up a citation | Introit → Philippians 4:4–6 | Open the highlighted verse in Scripture and return |
| [J7](https://www.figma.com/design/abFMUBsqrqYKGfFF0MEINc?node-id=2-162) | Open a resource | More → Mass Reference | Consult the reference |
| [J8](https://www.figma.com/design/abFMUBsqrqYKGfFF0MEINc?node-id=2-187) | Write beside the text | Journal → New note → Save entry | Open the linked passage |
| [J9](https://www.figma.com/design/abFMUBsqrqYKGfFF0MEINc?node-id=2-212) | Draft a homily | Homily Writer → Insert quote | Keep the source in the draft |
| [J10](https://www.figma.com/design/abFMUBsqrqYKGfFF0MEINc?node-id=2-237) | Open an edition | Bookstore → Haydock → Read | Open the available edition |
| [J11](https://www.figma.com/design/abFMUBsqrqYKGfFF0MEINc?node-id=2-262) | Continue a book | My Library → Open Reader | Resume at page 42 |
| [J12](https://www.figma.com/design/abFMUBsqrqYKGfFF0MEINc?node-id=2-287) | Return to a highlight | Annotations → Yellow → Open in the reader | Dominus enim prope est. |
| [J13](https://www.figma.com/design/abFMUBsqrqYKGfFF0MEINc?node-id=2-312) | Read in a dim church | Settings → Dark → Missal | Read with less glare |

## Limits and reproducibility

The review file contains the unmodified HTML sources as strings. The viewer compiles each source’s styling in advance, supplies local fonts and images, and replaces external scripts with its own click handlers at render time. The source documents still match manifest.json. The viewer uses the source celebration and example library. Changing dates demonstrates the next and previous day selector with a single fully represented Mass. Text entry lasts for this page session. This exercise did not validate every inactive source control, all Office hours, commerce, source data, device persistence, the production app, or a release. Do not copy sample text or prices to production.

The first complete migrated preview was 71b3b8f6. The updated version with the stationary pulsing header (3b3e3a30) is 2,816,175 bytes. Verify with `sha256sum SanctissiMissa-Stitch.html` against `c0bf7025a535049be5ffeecd9bb5e006b32285f2d3c43df1520eb805114b4813`. Keep this review file out of application bundles.

## Application checks · 2026-12-16

Owner Robin · Executor Codex · Branch design/stitch-journeys-20261215 · §K.5–6 · through 3e15be3e. The following checks used a browser running the React sources with local bootstrap data. They do not certify a native package.

- 90b4afa8 / ca8ce22f. The map retained its position and fit at 390, 699, 700, 820, 1099, 1100 and 1440 CSS px. The phone navigation reached all 13 views.
- fa9fd906 / 78778b06. On 2026-11-29 select “Ad te levávi ánimam meam” in Introitus, highlight in gold, add a comment, open in context, verify focused mark, go back, write a separate journal entry, save, open Homily Writer, insert passage, then insert reflection. The citation and reflection were separate after saving. On reload, the draft retained both. The private comment was absent. Opening the source returned to the same date and words.
- Calendar calculation only. For each year 1900–2100, getWeekKey on getAdvent1 minus seven days produced Pent24-0, and Advent began at Adv1-0. The bootstrap dataset substituted the first Sunday's Introit on 2026-12-13. Repeat with the full corpus and verify the Gaudete text before shipping.
- 3e15be3e. TypeScript passed. Restore was disabled with no store configured. Only the live SanctissiMissa RevenueCat Google Play app should be used. Verify offers and signed entitlement reconciliation on Android. No live purchase or restore was executed here. Native APK, AAB, symbols and Play publication remain outstanding.

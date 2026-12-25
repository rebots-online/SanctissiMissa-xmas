# SanctissiMissa Lite · Stitch journey review

Use the original HTML. The 14 phone files include More, the two tablet layouts cover the Mass map and reader, and the six desktop files cover reading, Scripture, Bookstore, Journal, Homily Writer and Settings. They are 22 views of 13 destinations and a navigation sheet. Do not redraw them or synthesize more layouts to meet a count.

The original source package is commit [56355ba4](https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05/commit/56355ba4b208060bd5522cd767f9a6d5be726740). The design system is in [original/DESIGN.md](original/DESIGN.md), the 13 acceptance paths in [JOURNEYS.md](JOURNEYS.md), and the file hashes in [manifest.json](manifest.json). The [MIGRATED COPY in Stitch](https://stitch.google.com/projects/4226623906115001140) lists 22 screens. The missing [desktop Settings](settings.desktop.html) was recovered via View Code on screen 21. The prior 21 HTML files remain from the original export. Two spot checks on the live board, desktop Scripture and phone Settings, matched the corresponding originals in body text and element count. The 24 local source files match the manifest by Git blob and SHA-256.

## Reading and returning

| Entry | Action | Result and return |
| --- | --- | --- |
| Missal | Choose Introit or a Mass station | Focus the part and retain the selected celebration. Omitted parts do not appear as prayers to recite. |
| Introit | Select the citation | Read Philippians 4, then return to the same text. |
| More → Annotations | Yellow → Open in the reader | Reveal “Dominus enim prope est.” in the Introit, then return to the filtered list. |
| More → Annotations | Green, blue or pink | Reveal the Epistle, John 1:23 or the first Vespers antiphon respectively. |
| Introit | Choose the marked words | Write beside the selection, save, then open the source from Journal. |
| Calendar | Choose a date | Show its celebration before entering Mass or the Office. Keep the original date on cancel. |
| Office | Choose Vespers | Open the Incipit, then Psalms. |
| Homily Writer | Insert a quotation | Include the source reference next to the draft. |
| Bookstore | Open Haydock | Show edition detail, then Read. Continue from My Library without another purchase. |
| Settings | Choose Dark on phone or desktop | Read the same part with reduced luminance. |

## Scope

This is pre-implementation design evidence. The recorded splash signoff covers SM.1 only. The proposed architecture amendment is subject to review. No app checklist, production implementation or release is approved by these design files. The original specimens include sample content, inactive anchors, external font and CSS references and inconsistent navigation. Keep interactions and offline asset resolution separate from the originals. Use existing production data, recovery paths and actual entitlement state in the shipped app.

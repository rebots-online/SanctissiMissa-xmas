# User journeys and static check — UI refresh 2026-12-15

Static check of the refreshed screens against the journeys the product must
serve. "Static" means read from the designs and the current source
(`src/App.tsx`, `src/styles.css`); nothing here was measured on a device.

## Current behaviour the refresh replaces (from the source)
- One breakpoint at 1100. Below it the 232px rail collapses to a 64px icon
  rail (`.app[data-rail='icons']`). On a 390px phone that rail keeps 16% of
  the width for navigation at all times and leaves 326px for the Mass text.
- All 13 destinations are one flat list with emoji icons
  (`NAV` and `UTIL_NAV` in `src/App.tsx`).
- There is no phone-specific navigation and no tablet-specific layout.

## Journeys
| # | Journey | Device | Path in the refreshed design | Taps |
|---|---|---|---|---|
| J1 | Follow today's Mass | phone | open app → Missal tab (today preselected) → tap a part in the part strip | 1 to reach any part |
| J2 | Find my place after looking away | phone | active part is underlined in the strip; proper parts have filled dots | 0 |
| J3 | See the whole Mass and where the propers fall | phone/tablet | Mass tab → Holy Mass map → tap a station → Missal at that part | 2 |
| J4 | Change the day (vigil, tomorrow) | all | header date button (phone), rail day dot (tablet), rail day card (desktop) → date sheet | 2 |
| J5 | Pray an Hour of the Office | phone | Office tab → hour chips → text | 2 |
| J6 | Look up a Scripture passage cited in the Mass | phone | tap the reference beside a part title → Scripture at that passage | 1 |
| J7 | Reach a less-used destination | phone | More tab → grouped sheet → destination | 2 |
| J8 | Write a journal entry tied to a passage | desktop | Journal → new entry; linked-passage chip keeps the source | 2 |
| J9 | Draft a homily from the day's readings | desktop | Homily Writer → readings in the study pane beside the editor | 1 |
| J10 | Browse and open a book | all | Bookstore → featured hero or shelf spine → detail → Read | 3 |
| J11 | Continue a book I own | all | My Library → Continue reading card | 2 |
| J12 | Review my notes | all | Annotations → filter by source → open in context | 2 |
| J13 | Read in a dim church | phone | Settings → Appearance → Dark (or follows system) | 3, once |

## Findings from the check
1. **Phone navigation was missing from the drafts.** Only the Missal Reader
   had a phone draft. A bottom tab bar with five tabs replaces the icon rail on
   phones; the text column gains the full width (390px instead of 326px).
2. **The "More" sheet had not been drawn.** Eight destinations plus Settings
   and Help & About are reachable only through it, so it is a required screen.
3. **Changing the day on a phone had one control only.** The date button opens
   a sheet that must also carry previous-day and next-day buttons, since the
   desktop day card is not present on a phone.
4. **No tablet layout existed.** Tablet keeps the icon rail (there is room)
   and uses the width for Latin and English side by side.
5. **Touch targets.** Every control in the drafts is 44px or larger; the
   current rail buttons and emoji icons are not.
6. **Emoji icons are replaced by stroke icons**, so the rail reads the same on
   Android, Windows and Linux.
7. **Specimen data.** Calendar days, feast colours, journal entries and
   commentary in the drafts are placeholders; production data comes from the
   calendar engine, the corpus and the user's own notes.
8. **Catalogue.** 5 of 61 works are published; the Bookstore shows the
   remaining 56 as "in preparation" and never as purchasable.

## Screen list
Each screen is frozen at the device sizes where its layout differs.
See `manifest.json` for files, Stitch screen IDs and hashes.

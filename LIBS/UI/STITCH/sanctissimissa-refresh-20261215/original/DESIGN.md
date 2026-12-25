# SanctissiMissa UI Refresh — DESIGN.md (design-system spec)

Product: SanctissiMissa, a 1962 Roman Missal, Divine Office and Scripture
companion. Primary use is a PHONE or TABLET held while assisting at Mass, in a
dim church, one-handed. Desktop is used mainly for journaling, homily writing
and exegesis. Every screen is responsive across the three device classes below.

## 1. Character
Parchment and ink. Quiet, bookish, liturgical. No gradients, no glass, no
emoji, no drop shadows heavier than a hairline. Content (the prayers) is the
interface; chrome recedes. Rubrics are red, as in a printed missal.

## 2. Colour tokens
Light (default):
- background `#f4eee0` (parchment)
- card / reading surface `#fcf9f1` (vellum)
- hairline `#e2d7bf`
- ink (primary text) `#221c14`
- soft text `#4a4034`
- faint text / labels `#6f6452`
- rubric red `#9c2733` (rubrics, versicle marks, psalm references only)
- navigation surface `#241e17` (dark rail and bottom bar)
- navigation text `#d9cdb8`, muted `#a89b84`, active text `#ffffff`
- brand gold `#e9c46a` (wordmark), gold mark `#d9a520`
Dark (for dim churches; same layout, swapped tokens):
- background `#17130e`, card `#201a13`, hairline `#3a3024`, ink `#efe6d4`,
  soft `#cfc3ad`, faint `#a3977f`, rubric `#e8959a`

Seasonal accent — one accent colour follows the liturgical colour of the day
and is used for the active state, the day dot and primary buttons only:
violet `#5d3a80`, rose `#94435b`, white/gold `#a97e13`, green `#3f6b3a`,
red `#9c2733`, black `#3a3530`. Text on accent is `#ffffff`.
Accent tint for selected rows: accent at 10% opacity.

## 3. Typography
- Reading and headings: EB Garamond (fallback Georgia, serif).
  Latin text 19px/1.5 weight 500; English text 17px/1.5 weight 400 in soft
  text colour; screen title 24–30px weight 600; section title 20px weight 600.
- Interface: Inter (fallback system-ui). Labels 13–14px weight 500;
  overlines 11px weight 600, uppercase, letter-spacing 0.08em.
- Never italic for body. Minimum text size 12px; reading text never below 17px.
- Fonts must be bundled for offline use.

## 4. Shape, spacing, touch
- Radius: 8px controls, 10–12px cards. Hairline borders 1px `#e2d7bf`.
- Spacing scale: 4, 8, 12, 16, 24, 32.
- Every tappable target is at least 44×44px. Icons are 20–22px stroke icons,
  stroke width 1.6, round caps, no fill. No emoji anywhere.
- Reading column max width 680px; never full-bleed text on wide screens.

## 5. Navigation — the thirteen destinations
Worship: Holy Mass, Missal Reader, Mass Reference, Perpetual Calendar,
Divine Office, Sacred Scripture. Library: Bookstore, My Library.
Study: Journal, Homily Writer, Annotations. Utility: Settings, Help & About.

## 6. Responsive rules (three device classes)
PHONE (width < 700):
- Dark bottom tab bar, 56px tall, five tabs: Mass, Missal, Office, Scripture,
  More. Active tab white, others `#bdb09a`.
- "More" opens a bottom sheet listing the other destinations in the groups of
  §5 (Mass Reference, Perpetual Calendar, Bookstore, My Library, Journal,
  Homily Writer, Annotations, Settings, Help & About), 48px rows with icons.
- Top header: feast or screen title in EB Garamond 22px, one line of context
  beneath (rank chip, date, season), and at most two 44px icon buttons.
- Under the header on Mass/Missal/Office: a horizontally scrolling strip of
  the parts (Introit, Kyrie, Collect, Epistle, Gradual, Gospel, Credo, …).
  A filled dot marks a part proper to the day, a hollow dot an ordinary part;
  the active part has an accent underline.
- Latin and English are interleaved paragraph by paragraph in one column.
- Single column everywhere. Panels that sit beside content on desktop become
  full-screen sheets.
TABLET (700–1099):
- Dark icon rail on the left, 64px wide, icons only with tooltips; the day
  control sits at the bottom of the rail as a dot that opens the date sheet.
- Reader shows Latin and English side by side in two columns.
- Lists and detail use a two-pane layout (list 320px, detail fills).
DESKTOP (≥ 1100):
- Dark navigation rail, 232px, with the wordmark, grouped destinations with
  overline group headings, the day card (previous day, date, next day, feast
  name, season and vestment colour), Settings, Help & About, and the version.
- Content area: page header, then content; an optional right-hand study pane
  (360px) for notes, commentary or journal.

## 7. Components
- Day card: accent dot + date, feast name, "season · vestment colour".
- Rank chip: small pill, accent tint background, accent text ("1st class").
- Part strip / part list: see §6.
- Prayer block: Latin title (EB Garamond 20px 600), English label and
  scripture reference on the same line in faint Inter 13px, then paragraphs.
- Book spine (Bookstore): vertical spine in cloth colours for works ready to
  read, plain paper spines for works in preparation; a featured-work hero
  with title, author, a two-line description and one primary button.
- Shelf row: overline category heading and a horizontal run of spines.
- Editor (Journal, Homily Writer): title field, toolbar of 44px icon buttons,
  writing column 680px, linked-passage chips above the text.
- Settings row: label, one-line explanation, control on the right; grouped
  under overline headings.
- Empty states say what the screen is for and offer one action.

## 8. Fixed strings
- Wordmark: SanctissiMissa
- Splash motto: AD MAJOREM GLORIAM DEI  (this exact word order)
- Navigation labels exactly as in §5.

## 9. Rules for specimens
Sample feast names, dates, prices, catalogue entries, journal text and
progress figures in generated screens are specimens only. No invented features:
a screen shows only the destinations and controls named in the prompt.

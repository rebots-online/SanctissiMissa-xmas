/**
 * ABOUT_CONTENT — operator-editable long-form About page content (BD.1).
 * Origin story, purpose, acknowledgements, and privacy sections. Each slot
 * accepts prose of any length; AboutView renders as a normal scrollable
 * workspace without modal height/width caps.
 *
 * `origin` is NOT authored here. It is the operator's own account, held in the
 * tracked file `content/origin-story.md` and imported verbatim at build time.
 * There is deliberately no fallback string: if the file goes missing the build
 * fails loudly, which is the only acceptable behaviour for a first-person
 * account — a placeholder would silently publish fabricated biography.
 */

import originStory from '../../content/origin-story.md?raw';
import { APP_LINKS } from '../core/model/appLinks.ts';

export const ABOUT_CONTENT = {
  origin: originStory.trim(),

  purpose: `
The mission of SanctissiMissa is to provide priests, seminarians, and laity with a comprehensive digital tool for the Traditional Latin Mass and Divine Office. The application supports:

* Full Missal Reader with bilingual Latin-English text and rubrical color indications
* Perpetual calendar computed on demand using Butcher's Easter algorithm and 1962 precedence rules
* Divine Office with the complete eight-hour cycle
* Sacred Scripture browser with verse-level navigation and liturgical citation cross-references
* Word search: select a word in the text to find where else it appears
* Journal and Homily Planner for liturgical preparation and accompaniment
* Theme system with multiple visual families and light/dark modes

The texts come with the app and can be read without a connection. All scripture gap-fills come from vendored Clementine Vulgate (Latin) and Douay-Rheims (English) texts.
  `.trim(),

  acknowledgements: `
This project stands on the shoulders of many contributors:

* **László Kiss** — Divinum Officium (MIT), vendored in VENDORED/divinum-officium/ as the base corpus. Ingest-time gap-fill and cross-translation mean the shipped corpus is a derivative of Kiss's work, not a mirror of it.
* **The Tauri team** — Cross-platform application framework
* **The React and Vite communities** — Modern frontend tooling
* **sql.js** — SQLite compiled to WebAssembly
* **Kokoro, eSpeak NG and ONNX Runtime** — The voice you hear in Listen
* **CKEditor** — The editor for notes, journal and homilies
* **All translators and rubricists** — Whose work makes the Traditional Latin Mass accessible

Special thanks to the monastic communities and scholars who have preserved and transmitted the liturgical tradition through centuries of change.
  `.trim(),

  privacy: `
What you write stays with you. The app has no account, no advertising and no usage tracking.

* **On your device** — Notes, highlights, journal entries, homilies and voice memos are kept on this device. The app does not send them anywhere. If your phone's own backup is on, it may include them.
* **Without a connection** — The Mass, the Office and the Bible come with the app.

The app uses the internet for these things:

* **Bookstore** — Opening the Bookstore fetches the list of books from our server. Like any server, it sees your internet address.
* **Purchases** — Google Play, or our web checkout, takes the payment. RevenueCat keeps the purchase record. Our server checks it under a random number, not your name, so that your books can be downloaded and restored.
* **Listen** — If you choose to download a voice, it comes from Hugging Face.
* **Web version** — The pages themselves come from our website.
  `.trim(),

  license: `
Copyright © 2026 Robin L. M. Cheung, MBA. All rights reserved.

The source code is at ${APP_LINKS.sourceCodeLabel}. The liturgical corpus is a derivative work built on Divinum Officium (László Kiss, MIT-licensed): extended at ingest from the Clementine Vulgate and Douay–Rheims and re-realized as a graph + vector SQLite database. The application identifier is mba.robin.helloword.
  `.trim(),
};

export default ABOUT_CONTENT;

# The Catechism of the Council of Trent (Donovan, Baltimore): read-gate measurement and hand pass, December 11, 2026

Hosted on December 11, 2026 from the Internet Archive scan `thecatechismofth00donouoft` (Lucas Brothers, Baltimore (catalogued 1829)), `pd-date` (first published 1566), at 99.54% of 203,871 words read. The batch-01 measurement on Unlimited-OCR-2 (cached by the runner) scored 99.48% (1,061 unread forms), just under the 99.5% gate. It reached the gate on the CPU: the debris pass (316 lines) did not change the count, and 23 forms checked on the page crops did. The local text model was not needed, so no vision job is required. This record is the hosting pass. It used the CPU only; no GPU lock was taken.

## What was done

1. The cached OCR-2 lines were combined with the archive.org OCR and Tesseract by the usual per-line rule (`tools/transcribe_scan.py`, spec in `spec.json`, run record `ia-thecatechismofth00donouoft.json`).
2. **Debris.** A scan of the chosen lines for `^`, `*`, `|`, `[ ]`, `{ }`, `_`, digits inside words and ornament rows. Rules applied only where a sample of crops had been checked: a `^` or `{` inside a word is dropped or read as the letter it replaced, and a token made only of ornament marks is dropped. 316 lines carry a hand fix.
3. **Checked names and words.** The largest unread forms, mostly abbreviated Latin authorities in the footnotes ("consec.", "citatur", "Ench.", "Pog.") and a few words ("prohibitory", "mandatory", "affirmatory"), were checked on the page crops and kept as printed. 23 forms, each looked at on at least one crop and the commonest on two.

## What the read rate does not show

The read gate counts words the vocabulary does not know. It does not see a misread that spells another real word, or words lost to a large initial capital. The printed footnotes are many and are mostly abbreviated Latin authorities (for example "de consec. dist. 4"). They are kept as [Note: ...] paragraphs; a few hundred unread tokens remain there, most of them fragments of words split across lines in the notes. The Latin Praxis Catechismi (leaves 394 to 405) and the general index (leaves 406 to 418) are not part of the transcription. Not a manual proofread.

# Primary Sources

- **Local PDF:** `/Users/danielmichael/Desktop/completecatechis00deharich.pdf` — *A Complete Catechism of the Catholic Religion*, translated from the German of the Rev. Joseph Deharbe, S.J., by the Rev. John Fander; Sixth American Edition, conformed to the *Codex Juris Canonici*, edited by Rev. James J. Fox, D.D., and Rev. Thomas McMillan, C.S.P. (New York: Schwartz, Kirwin & Fauss, 1924; Imprimatur: John M. Farley, Archbishop of New York, April 21, 1908).
- **Archive.org Full Text:** `https://archive.org/details/completecatechis00deharich` (`completecatechis00deharich_djvu.txt`).
- **Collation Pipeline:** `tools/parse_catechism.py` cleans OCR artifacts, reflows paragraphs, classifies Questions (`q`), Answers (`a`), Explanations (`p`), Applications (`app`), and Examination Questions (`exam`), and outputs hierarchical Markdown under `corpus/` and sharded `<400 KB` JSON chunks under `data/content/`.

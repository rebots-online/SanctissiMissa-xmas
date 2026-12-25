# Deharbe’s *Complete Catechism*

Digitized, collated, and structured edition of **Fr. Joseph Deharbe, S.J.’s *A Complete Catechism of the Catholic Religion*** (Sixth American Edition, 1924, conformed to the *Codex Juris Canonici*), paired with a **Cursus-styled Lesson-Plan Project Management Toolkit** and an interactive **Anatomy Isometric Instrument Plate**.

**Live Site:** `https://dmic7995.github.io/Deharbe-Catechism/`

---

## Repository Structure

```text
Deharbe-Catechism/
├── index.html                              # Lesson-Plan Toolkit, Reader & Apparatus SPA
├── DESIGN.md                               # Cursus + Impeccable + Apple HIG + Anatomy spec
├── .nojekyll                               # Direct static serving on GitHub Pages
├── corpus/                                 # Hierarchical Markdown breakdown (86 files)
│   ├── 00-front-matter/                    # Preface, Teaching of the Catechism, Abbreviations
│   ├── 01-history-of-revealed-religion/    # Adam to Moses, Christ, Church History, Popes
│   ├── 02-part-i-on-faith/                 # Faith in General & 12 Articles of the Creed
│   ├── 03-part-ii-the-commandments/        # Charity, Ten Commandments, Church Precepts, Sin, Virtue
│   ├── 04-part-iii-the-means-of-grace/     # Grace, Seven Sacraments, Prayer, Sacramentals
│   └── 05-recapitulation/                  # Recapitulation of Christian Doctrine
├── data/
│   ├── catechism_meta.json                 # Edition metadata & totals (86 sections, 1,100 Qs)
│   ├── sections.json                       # Lesson-plan index, Q&A counts, study times
│   ├── status.json                         # Collation & verification manifest
│   └── content/                            # Sharded <400 KB JSON chunks for fast loading
│       ├── part-00-history.json
│       ├── part-01-faith.json
│       ├── part-02-commandments.json
│       └── part-03-grace.json
├── assets/
│   ├── styles.css                          # Rubricated Liturgical Printing Light/Dark CSS
│   ├── app.js                              # Lesson-plan state, Undo toast, Reader & Theme sync
│   └── anatomy/
│       └── catechetical-triplex-plate.html # Fig 1: Catechetical Triplex Indexer (Anatomy)
├── sources/
│   └── README.md                           # Primary PDF & archive.org source notes
└── tools/
    ├── parse_catechism.py                  # OCR cleanup, Q&A parser & corpus/JSON generator
    ├── verify_catechism.py                 # Integrity, schema & <500 KB chunk verifier
    └── build_anatomy_plate.mjs             # Builds the Anatomy isometric SVG instrument plate
```

---

## Verification

```bash
python3 tools/verify_catechism.py
node tools/build_anatomy_plate.mjs
```

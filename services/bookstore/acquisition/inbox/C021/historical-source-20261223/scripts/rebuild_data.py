#!/usr/bin/env python3
"""
Rebuilds catechism.tar.gz from the existing source JSON, applying normalization
rules so the public Part/Article/Section/Paragraph hierarchy matches how a
reader would actually navigate the Roman Catechism.

Normalizations:
  1. Pops articles[0] ("Introduction") off each Part, hoists to part.introduction.
  2. Renumbers remaining articles 1..N.
  3. For each non-Intro article: renames sections[0].title to "Introduction"
     (preserving its paragraphs), stores the original all-caps heading on
     article.heading. Sections are renumbered to keep the 1..N sequence.
  4. For Part 1 (The Creed): synthesizes article.title from the quoted text
     inside the old section[0] heading, e.g.
       'ARTICLE I : "I BELIEVE IN GOD, THE FATHER ALMIGHTY..."'
     becomes title="I Believe in God, the Father Almighty, Creator of Heaven
     and Earth" (title-cased with standard stop-words lowercased).

Usage:
    python3 scripts/rebuild_data.py
"""

from __future__ import annotations

import json
import os
import re
import tarfile
from io import BytesIO

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
TAR_PATH = os.path.join(REPO_ROOT, "catechism.tar.gz")
JSON_NAME = "catechism.json"

# Words kept lowercase in title-case unless they're the first word.
STOPWORDS = {
    "a", "an", "the",
    "and", "or", "but", "nor", "as", "if",
    "of", "in", "on", "at", "to", "for", "with", "from", "by", "into", "upon",
}

QUOTED_HEADING_RE = re.compile(
    r'^ARTICLE\s+[IVXLC]+\s*:\s*"(.+?)"?$',
    re.IGNORECASE,
)


def load_source_json() -> list[dict]:
    with tarfile.open(TAR_PATH, "r:gz") as tar:
        member = tar.getmember(JSON_NAME)
        f = tar.extractfile(member)
        assert f is not None
        return json.load(f)


def write_tarball(parts: list[dict]) -> None:
    payload = json.dumps(parts, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    buf = BytesIO(payload)
    info = tarfile.TarInfo(name=JSON_NAME)
    info.size = len(payload)
    info.mode = 0o644
    with tarfile.open(TAR_PATH, "w:gz") as tar:
        tar.addfile(info, buf)


def title_case(text: str) -> str:
    """Book-style title case: capitalize words except common stop-words.
    First and last word always capitalized. Handles hyphenated words and
    preserves internal punctuation. Special-cases the pronoun 'I'."""
    text = text.strip()
    # Strip stray trailing single-quote or double-quote characters that show
    # up in some source headings (e.g., 'SUFFERED UNDER PONTIUS PILATE... DEAD, AND BURIED\'').
    text = text.rstrip("'\" ")
    tokens = text.split()
    out: list[str] = []
    last = len(tokens) - 1
    for i, raw in enumerate(tokens):
        # Split a token into (leading_punct, core, trailing_punct).
        m = re.match(r'^([\(\["\']*)(.*?)([\.,;:!\?\)\]"\']*)$', raw)
        if not m:
            out.append(raw.lower())
            continue
        lead, core, trail = m.groups()
        core_l = core.lower()
        # 'I' as a standalone pronoun stays uppercase.
        if core_l == "i":
            cased = "I"
        elif i != 0 and i != last and core_l in STOPWORDS:
            cased = core_l
        else:
            # Capitalize each hyphen-separated piece (e.g., "well-known" → "Well-Known").
            cased = "-".join(
                (p[:1].upper() + p[1:].lower()) if p else p
                for p in core_l.split("-")
            )
        out.append(f"{lead}{cased}{trail}")
    return " ".join(out)


def extract_creed_title(heading: str) -> str | None:
    """Pulls the quoted creed-article text out of a Part 1 section heading."""
    m = QUOTED_HEADING_RE.match(heading.strip())
    if not m:
        return None
    return title_case(m.group(1))


def normalize_part(part: dict) -> dict:
    part_number = part["partNumber"]
    articles = part["articles"]

    # Step 1+2: split off the leading Introduction article and renumber.
    if not articles or articles[0]["title"] != "Introduction":
        raise RuntimeError(
            f"Part {part_number}: expected articles[0] to be 'Introduction', got "
            f"{articles[0]['title']!r}"
        )
    intro_article = articles[0]
    real_articles = articles[1:]

    introduction = {"sections": intro_article["sections"]}

    new_articles: list[dict] = []
    for new_idx, art in enumerate(real_articles, start=1):
        original_heading = art["sections"][0]["title"] if art["sections"] else ""

        # Step 4: derive a real article title for Part 1.
        if part_number == 1:
            extracted = extract_creed_title(original_heading)
            if extracted is None:
                raise RuntimeError(
                    f"Part 1: failed to extract creed title from heading: "
                    f"{original_heading!r}"
                )
            new_title = extracted
        else:
            new_title = art["title"]

        # Step 3: drop/rename the duplicated first section.
        new_sections: list[dict] = []
        if art["sections"]:
            first = dict(art["sections"][0])
            first["title"] = "Introduction"
            first["sectionNumber"] = 1
            new_sections.append(first)
            for j, sec in enumerate(art["sections"][1:], start=2):
                sec = dict(sec)
                sec["sectionNumber"] = j
                new_sections.append(sec)

        new_articles.append({
            "title": new_title,
            "heading": original_heading,
            "articleNumber": new_idx,
            "sections": new_sections,
        })

    return {
        "title": part["title"],
        "partNumber": part_number,
        "introduction": introduction,
        "articles": new_articles,
    }


def verify(parts: list[dict]) -> None:
    """Sanity checks. Raises on any anomaly."""
    assert len(parts) == 4, f"expected 4 parts, got {len(parts)}"
    expected_titles = {
        1: "The Creed",
        2: "The Sacraments",
        3: "The Ten Commandments",
        4: "The Lord's Prayer",
    }
    for p in parts:
        assert p["title"] == expected_titles[p["partNumber"]], (
            f"Part {p['partNumber']}: title drift, got {p['title']!r}"
        )
        assert "introduction" in p and p["introduction"]["sections"], (
            f"Part {p['partNumber']}: missing introduction"
        )
        nums = [a["articleNumber"] for a in p["articles"]]
        assert nums == list(range(1, len(nums) + 1)), (
            f"Part {p['partNumber']}: article numbers non-contiguous: {nums}"
        )
        for a in p["articles"]:
            assert a["title"] and not re.fullmatch(r"Article \d+", a["title"]), (
                f"Part {p['partNumber']} A{a['articleNumber']}: "
                f"title still a placeholder: {a['title']!r}"
            )
            sec_nums = [s["sectionNumber"] for s in a["sections"]]
            assert sec_nums == list(range(1, len(sec_nums) + 1)), (
                f"Part {p['partNumber']} A{a['articleNumber']}: "
                f"section numbers non-contiguous: {sec_nums}"
            )
            if a["sections"]:
                assert a["sections"][0]["title"] == "Introduction", (
                    f"Part {p['partNumber']} A{a['articleNumber']}: "
                    f"section[0] not renamed: {a['sections'][0]['title']!r}"
                )


def main() -> None:
    parts = load_source_json()
    normalized = [normalize_part(p) for p in parts]
    verify(normalized)
    write_tarball(normalized)

    # Summary
    total_articles = sum(len(p["articles"]) for p in normalized)
    total_sections = sum(
        len(s.get("sections", [])) for p in normalized for s in [p["introduction"]]
    ) + sum(len(a["sections"]) for p in normalized for a in p["articles"])
    total_paragraphs = (
        sum(
            len(sec["paragraphs"])
            for p in normalized
            for sec in p["introduction"]["sections"]
        )
        + sum(
            len(sec["paragraphs"])
            for p in normalized
            for a in p["articles"]
            for sec in a["sections"]
        )
    )

    print(f"Rebuilt {TAR_PATH}")
    print(f"  Parts:             {len(normalized)}")
    print(f"  Articles:          {total_articles}")
    print(f"  Sections (+intro): {total_sections}")
    print(f"  Paragraphs:        {total_paragraphs}")
    print()
    for p in normalized:
        print(f"Part {p['partNumber']}: {p['title']}")
        print(f"  Introduction: {len(p['introduction']['sections'])} sections")
        for a in p["articles"]:
            print(f"  Article {a['articleNumber']}: {a['title']!r}")


if __name__ == "__main__":
    main()

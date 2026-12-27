"""Render the portfolio and poetry archive without a runtime fetch or build dependency."""

import argparse
import json
import re
from html import escape
from pathlib import Path
from string import Template
from textwrap import indent

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT / "content"
POETRY = CONTENT / "poetry"


def template(name):
    return Template((ROOT / "templates" / f"{name}.html").read_text(encoding="utf-8"))


def read_poem(slug):
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
        raise ValueError(f"Invalid poem slug: {slug}")
    raw = (POETRY / f"{slug}.md").read_text(encoding="utf-8")
    notice, _, body = raw.partition("-->\n\n")
    title, _, text = body.rstrip("\n").partition("\n\n")
    if not notice.startswith("<!--\n") or not title.startswith("# ") or not text:
        raise ValueError(f"Expected a notice, title and stanzas in {slug}.md")
    return escape(title[2:]), text.split("\n\n")


def paragraph(entry, key, spaces):
    if not entry.get(key):
        return ""
    return "\n" + " " * spaces + f'<p class="poem-{key}">{escape(entry[key], quote=False)}</p>'


def render():
    profile = json.loads((CONTENT / "profile.json").read_text(encoding="utf-8"))
    profile = {key: escape(value) for key, value in profile.items()}
    profile["bio"] = indent(profile["bio"], " " * 12)
    entries = json.loads((POETRY / "index.json").read_text(encoding="utf-8"))
    card = template("poem-card")
    article = template("poem")
    links, cards, articles = [], [], []
    for entry in entries:
        slug = entry["slug"]
        title, stanzas = read_poem(slug)
        lines = sum(len(stanza.splitlines()) for stanza in stanzas)
        links.append(f'            <a href="#{slug}">{title}</a>')
        cards.append(
            card.substitute(
                slug=slug,
                title=title,
                count=f"{len(stanzas)} saknong · {lines} taludtod",
                excerpt=escape(stanzas[0].splitlines()[0], quote=False),
            )
        )
        paragraphs = [
            f'              <pre class="poem-stanza">{escape(stanza, quote=False)}</pre>'
            for stanza in stanzas
        ]
        articles.append(
            article.substitute(
                slug=slug,
                heading_id=escape(entry["heading_id"]),
                title=title,
                meta=paragraph(entry, "meta", 16),
                note=paragraph(entry, "note", 12),
                stanzas="\n".join(paragraphs),
            )
        )
    return {
        ROOT / "index.html": template("index").substitute(
            **profile, cards="".join(cards).rstrip(),
        ),
        ROOT / "poetry/index.html": template("poetry").substitute(
            links="\n".join(links), articles="\n".join(articles).rstrip(),
        ),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Fail if the HTML is outdated.")
    args = parser.parse_args()
    for path, output in render().items():
        if args.check:
            if not path.exists() or path.read_text(encoding="utf-8") != output:
                raise SystemExit(f"Outdated {path.relative_to(ROOT)}. Run scripts/render-content.py.")
        else:
            path.write_text(output, encoding="utf-8")


if __name__ == "__main__":
    main()

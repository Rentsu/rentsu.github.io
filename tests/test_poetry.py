"""Regression checks for the published poetry markup and theme integration."""
import json
import subprocess
import sys
import unittest
from pathlib import Path

from lxml import html

ROOT = Path(__file__).resolve().parents[1]
POETRY = ROOT / "content/poetry"
NOTICE = "Not covered by the repository MIT code license. See LICENSE Scope."


class PoetryArchive(unittest.TestCase):
    def test_generated_pages_are_current(self):
        subprocess.run(
            [sys.executable, str(ROOT / "scripts/render-content.py"), "--check"],
            check=True,
        )

    def test_poems_and_portfolio_links(self):
        home = html.parse(str(ROOT / "index.html"))
        archive = html.parse(str(ROOT / "poetry/index.html"))
        entries = json.loads((POETRY / "index.json").read_text(encoding="utf-8"))
        slugs = [entry["slug"] for entry in entries]
        self.assertEqual(len(slugs), len(set(slugs)))
        self.assertEqual(set(slugs), {path.stem for path in POETRY.glob("*.md")})
        self.assertEqual(archive.xpath("//article/@id"), slugs)
        for slug in slugs:
            with self.subTest(poem=slug):
                source = (POETRY / f"{slug}.md").read_text(encoding="utf-8")
                header, heading, *stanzas = source.rstrip("\n").split("\n\n")
                self.assertIn(NOTICE, header)
                self.assertTrue(heading.startswith("# "))
                title = heading[2:]
                reader = archive.xpath(f'//article[@id="{slug}"]')[0]
                self.assertIn(NOTICE, "".join(c.text for c in reader.xpath("./comment()")))
                self.assertEqual(reader.xpath("./header//h2")[0].text_content(), title)
                self.assertEqual(reader.xpath(".//pre/text()"), stanzas)
                self.assertEqual(len(reader.xpath(".//button[@data-copy-poem]")), 1)
                self.assertEqual(
                    archive.xpath(f'//aside//a[@href="#{slug}"]/text()'), [title]
                )
                links = home.xpath(f'//*[@id="poetry"]//a[@href="poetry/#{slug}"]')
                self.assertEqual(len(links), 1)
                self.assertIn(title, links[0].text_content())
                self.assertEqual(
                    links[0].xpath('.//span[@class="poetry-card-excerpt"]/text()'),
                    [stanzas[0].splitlines()[0]],
                )

    def test_shared_appearance(self):
        archive = ROOT / "poetry/index.html"
        self.assertTrue(archive.is_file())
        page = html.parse(str(archive))
        home = html.parse(str(ROOT / "index.html"))
        self.assertEqual(
            page.xpath('//select[@data-theme-picker]/option/@value'),
            home.xpath('//select[@data-theme-picker]/option/@value'),
        )
        self.assertEqual(len(page.xpath('//select[@data-theme-picker]/option')), 9)
        self.assertTrue(page.xpath('//script[starts-with(@src, "../theme.js")]'))
        self.assertTrue(page.xpath('//link[starts-with(@href, "../themes.css")]'))


if __name__ == "__main__":
    unittest.main()

"""Regression checks for the published poetry markup and theme integration."""
from pathlib import Path
import unittest

from lxml import html

ROOT = Path(__file__).resolve().parents[1]
POEMS = {
    "araw-ng-aking-buhay": (
        "Araw ng Aking Buhay",
        ["Isang araw ka'y ganda,\nDumating na himala,\n"
         "Lulubog rin lang pala,\nLumisang ala-ala."],
    ),
    "dapithaya": (
        "Ganda ng Isang Hiraya sa Dapithaya",
        [
            "Hindi dahil kulang sa biyaya,\nKundi pinili kong magparaya;\n"
            "Ngunit makasama siya'y aking pithaya,\nSubalit batid kong ito'y isang hiraya.",
            "Isang araw ka'y ganda,\nDumating na himala,\n"
            "Lulubog rin lang pala,\nLumisang ala-ala.",
            "Ngunit sa bawat dapithaya,\nLiwanag mo'y dama pa,\n"
            "Sa pusong minsang nagdusa,\nGanda mo'y di kukupas pa.",
        ],
    ),
    "ang-buwan-ang-mundo-at-ang-araw": (
        "Ang Buwan, Ang Mundo, at Ang Araw",
        [
            "Ako ang buwang umiikot sa mundo,\nSiya ang mundong sa araw nakatuon;\n"
            "Ngunit gaya ng buwang lumalayo,\nLalayo rin ako sa paglipas ng panahon.",
            "At darating din ang araw,\nNa ang dating buwa'y hindi na matatanaw;\n"
            "Hindi dahil nawala ang kanyang kinang,\nKundi natuto na siyang lumisan.",
        ],
    ),
}


class PoetryArchive(unittest.TestCase):
    def test_portfolio_links(self):
        home = html.parse(str(ROOT / "index.html"))
        sections = home.xpath('//*[@id="poetry"]')
        self.assertEqual(len(sections), 1, "Portfolio must list Poetry Archive")
        for slug, (title, _) in POEMS.items():
            links = sections[0].xpath(f'.//a[@href="poetry/#{slug}"]')
            self.assertEqual(len(links), 1)
            self.assertIn(title, links[0].text_content())

    def test_exact_poems(self):
        archive = ROOT / "poetry/index.html"
        self.assertTrue(archive.is_file(), "Reader page must exist")
        page = html.parse(str(archive))
        for slug, (title, stanzas) in POEMS.items():
            with self.subTest(poem=slug):
                reader = page.xpath(f'//article[@id="{slug}"]')[0]
                self.assertEqual(reader.xpath('./header//h2')[0].text_content(), title)
                self.assertEqual(
                    [p.text_content() for p in reader.xpath('.//pre[@class="poem-stanza"]')],
                    stanzas,
                )
                self.assertEqual(len(reader.xpath('.//button[@data-copy-poem]')), 1)
        self.assertIn("Grade 10 / 4th Year High School", page.getroot().text_content())
        self.assertIn('"Dapithaya" = Dapithapon + Pithaya', page.getroot().text_content())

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

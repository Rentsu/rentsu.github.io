import assert from "node:assert/strict";
import { fallbackDestination } from "../route-fallback.mjs";

const origin = "https://rentsu.github.io";
const cases = [
  ["/poet", "/poetry/"],
  ["/poet/", "/poetry/"],
  ["/poe", "/poetry/"],
  ["/poetr", "/poetry/"],
  ["/poem", "/poetry/"],
  ["/poems/", "/poetry/"],
  ["/PoEtRy", "/poetry/"],
  ["/poetry-archive", "/poetry/"],
  ["/poertY", "/poetry/"],
  ["/poet?source=shared#dapithaya", "/poetry/?source=shared#dapithaya"],
  ["/arcade", "/Renzy-Arcade/"],
  ["/renzy-arcade/", "/Renzy-Arcade/"],
  ["/Renzy-Arcade/", null],
  ["/poetry/", null],
  ["/poetry/#dapithaya", null],
  ["/missing-page", null],
  ["/poet/missing", null],
  ["/%zz", null],
  ["/poet?next=https://example.com", "/poetry/?next=https://example.com"]
];

for (const [input, expected] of cases) {
  const url = new URL(origin + input);
  assert.equal(fallbackDestination(url), expected, input);
}

assert.equal(fallbackDestination(new URL("https://example.com/unknown")), null);
console.log("PASS", cases.length + 1, "URL recovery assertions");

import assert from "node:assert/strict";
import { poemText, writePoem } from "../poetry/reader.mjs";

const title = "Ang Buwan, Ang Mundo, at Ang Araw";
const stanzas = ["Una,\nIkalawa;", "Ikatlo,\nIkaapat."];
const expected = title + "\n\n" + stanzas.join("\n\n");

assert.equal(poemText(title, stanzas), expected);
let received;
assert.equal(await writePoem(expected, {
  writeText: async text => { received = text; }
}, () => { throw new Error("Unexpected fallback"); }), true);
assert.equal(received, expected);

let fallbacks = 0;
const fallback = text => {
  assert.equal(text, expected);
  fallbacks++;
  return true;
};
assert.equal(await writePoem(expected, undefined, fallback), true);
assert.equal(await writePoem(expected, {
  writeText: async () => { throw new Error("Denied"); }
}, fallback), true);
assert.equal(fallbacks, 2);
assert.equal(await writePoem(expected, undefined, () => false), false);
assert.equal(await writePoem(expected, undefined, () => {
  throw new Error("Unavailable");
}), false);
console.log("PASS 8 clipboard and stanza formatting assertions");

import { readFile, writeFile } from "node:fs/promises";
import { collect, makeRequester, validSnapshot } from "../github-data.mjs";

const file = new URL("../data/github-projects.json", import.meta.url);
let previous = null;
try {
  previous = JSON.parse(await readFile(file, "utf8"));
} catch {
  // First run: no local snapshot yet.
}

// Do not publish a degraded snapshot if GitHub is temporarily unavailable.
const snapshot = await collect(makeRequester(fetch, process.env.GH_TOKEN || ""), previous, true);
if (!validSnapshot(snapshot) || snapshot.partial) {
  throw new Error("Incomplete snapshot; keeping previous data.");
}
await writeFile(file, JSON.stringify(snapshot, null, 2) + "\n");
console.log(`Refreshed ${snapshot.repositories.length} public projects.`);

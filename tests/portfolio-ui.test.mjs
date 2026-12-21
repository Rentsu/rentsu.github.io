import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesProject, compareProjects } from "../portfolio-ui.mjs";

const a = { name: "Renzy Arcade", title: "Arcade", description: "Offline games",
  technologies: ["Java", "Rust"], order: 0, updated: 100, stars: 3 };
const b = { name: "Connect Four", title: "Engine", description: "Bitboards",
  technologies: ["Rust", "Java"], order: 1, updated: 200, stars: 1 };
const c = { name: "Web", title: "Portfolio", description: "", technologies: ["HTML"],
  order: 2, updated: NaN, stars: NaN };

test("case-insensitive multi-word search and technology filter", () => {
  assert.equal(matchesProject(a, "offline RUST", "java"), true);
  assert.equal(matchesProject(a, "missing"), false);
  assert.equal(matchesProject(b, "engine", "Rust"), true);
  assert.equal(matchesProject(c, "", "Rust"), false);
  assert.equal(matchesProject(c, "   "), true);
});

test("stable featured ordering, recent and stars sort unknown values last", () => {
  const order = sort => [c, b, a].sort((x, y) => compareProjects(x, y, sort)).map(x => x.name);
  assert.deepEqual(order("featured"), ["Renzy Arcade", "Connect Four", "Web"]);
  assert.deepEqual(order("recent"), ["Connect Four", "Renzy Arcade", "Web"]);
  assert.deepEqual(order("stars"), ["Renzy Arcade", "Connect Four", "Web"]);
  assert.deepEqual(order("name"), ["Connect Four", "Renzy Arcade", "Web"]);
});

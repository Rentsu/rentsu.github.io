"use strict";

const vm = require("node:vm");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../theme.js"), "utf8");
let saved = null;
let checks = 0;

function page(fallback, blocked) {
  const root = { dataset: { defaultTheme: fallback } };
  const picker = {
    value: "",
    addEventListener(name, listener) {
      this.change = listener;
    }
  };
  const meta = {};
  const hooks = {};
  vm.runInNewContext(source, {
    document: {
      documentElement: root,
      querySelector() { return meta; },
      querySelectorAll() { return [picker]; },
      addEventListener(name, listener) { hooks[name] = listener; }
    },
    localStorage: {
      getItem() {
        if (blocked) throw new Error("Storage unavailable");
        return saved;
      },
      setItem(key, value) {
        if (blocked) throw new Error("Storage unavailable");
        saved = value;
      }
    },
    window: {
      addEventListener(name, listener) { hooks[name] = listener; }
    }
  });
  hooks.DOMContentLoaded();
  return { root, picker, meta, hooks };
}

function check(actual, expected) {
  assert.equal(actual, expected);
  checks++;
}

let current = page("daylight");
check(current.root.dataset.theme, "daylight");
check(page("arcade").root.dataset.theme, "arcade");
for (const theme of ["arcade", "daylight", "dapithaya", "lunar"]) {
  current.picker.value = theme;
  current.picker.change();
  check(current.root.dataset.theme, theme);
  check(current.picker.value, theme);
  check(saved, theme);
  check(page("arcade").root.dataset.theme, theme);
}
current.hooks.storage({ key: "rentsu.appearance", newValue: "daylight" });
check(current.root.dataset.theme, "daylight");
saved = "invalid";
check(page("arcade").root.dataset.theme, "arcade");
current = page("daylight", true);
check(current.root.dataset.theme, "daylight");
current.picker.value = "lunar";
current.picker.change();
check(current.root.dataset.theme, "lunar");

console.log("PASS", checks, "web theme assertions");

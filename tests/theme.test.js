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
const themes = {
  arcade: "#0d0f12",
  daylight: "#f7f9f5",
  dapithaya: "#201924",
  lunar: "#101c33",
  cyber: "#0d0a1f",
  horizon: "#0b1220",
  crimson: "#faf4e8",
  volt: "#080f1f",
  pulse: "#141218"
};
for (const theme of Object.keys(themes)) {
  current.picker.value = theme;
  current.picker.change();
  check(current.root.dataset.theme, theme);
  check(current.picker.value, theme);
  check(saved, theme);
  check(current.meta.content, themes[theme]);
  check(page("arcade").root.dataset.theme, theme);
  check(page("daylight").root.dataset.theme, theme);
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

const css = fs.readFileSync(path.join(__dirname, "../themes.css"), "utf8");
const cssIds = [...css.matchAll(/:root\[data-theme="([^"]+)"\]/g)].map(m => m[1]);
assert.deepEqual(cssIds, Object.keys(themes));
checks++;
for (const file of ["../index.html", "../Renzy-Arcade/index.html"]) {
  const html = fs.readFileSync(path.join(__dirname, file), "utf8");
  const picker = html.match(/<select\b[^>]*\bdata-theme-picker\b[^>]*>([\s\S]*?)<\/select>/);
  assert.ok(picker, "Missing theme picker in " + file);
  const ids = [...picker[1].matchAll(/<option value="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(ids, Object.keys(themes));
  checks++;
}
console.log("PASS", checks, "web theme assertions");

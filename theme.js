"use strict";

(function () {
  const key = "rentsu.appearance";
  const root = document.documentElement;
  const colors = {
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
  const fallback = root.dataset.defaultTheme;

  function valid(value) {
    return Object.prototype.hasOwnProperty.call(colors, value);
  }

  function apply(value) {
    const theme = valid(value) ? value : fallback;
    root.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = colors[theme];
    for (const picker of document.querySelectorAll("[data-theme-picker]")) {
      picker.value = theme;
    }
  }

  let saved;
  try {
    saved = localStorage.getItem(key);
  } catch (error) {
    // Appearance still works when storage is disabled.
  }
  apply(saved);

  document.addEventListener("DOMContentLoaded", function () {
    apply(root.dataset.theme);
    for (const picker of document.querySelectorAll("[data-theme-picker]")) {
      picker.addEventListener("change", function () {
        if (!valid(picker.value)) return;
        apply(picker.value);
        try {
          localStorage.setItem(key, picker.value);
        } catch (error) {
          // Keep the current theme for this page.
        }
      });
    }
  });

  window.addEventListener("storage", function (event) {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
})();

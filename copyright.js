"use strict";

for (const endYear of document.querySelectorAll("[data-copyright-year]")) {
  endYear.textContent = Math.max(Number(endYear.textContent), new Date().getFullYear());
}

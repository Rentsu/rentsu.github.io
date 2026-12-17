"use strict";
const filterButtons = document.querySelectorAll("[data-filter]");
const gameCards = document.querySelectorAll("[data-category]");
const count = document.getElementById("game-count");
for (const button of filterButtons) {
  button.addEventListener("click", function () {
    const selected = button.dataset.filter;
    let visible = 0;
    for (const item of filterButtons) {
      item.setAttribute("aria-pressed", String(item === button));
    }

    for (const card of gameCards) {
      card.hidden = selected !== "All" && card.dataset.category !== selected;
      if (!card.hidden) visible++;
    }

    count.textContent = visible + (visible === 1 ? " game" : " games");
  });
}

const menu = document.querySelector(".menu-toggle");
const navigation = document.getElementById("nav-links");

function closeMenu() {
  menu.setAttribute("aria-expanded", "false");
  navigation.classList.remove("open");
}

menu.addEventListener("click", function () {
  const expanded = menu.getAttribute("aria-expanded") === "true";
  if (expanded) {
    closeMenu();
  } else {
    menu.setAttribute("aria-expanded", "true");
    navigation.classList.add("open");
  }
});

navigation.addEventListener("click", function (event) {
  if (event.target.closest("a")) closeMenu();
});

document.addEventListener("keydown", function (event) {
  if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
    closeMenu();
    menu.focus();
  }
});

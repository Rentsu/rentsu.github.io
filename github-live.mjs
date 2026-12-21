import { collect, makeRequester, newestSnapshot, repoUrl, repositoryLanguages, validSnapshot } from "./github-data.mjs";

import { initPortfolio, initNavigation } from "./portfolio-ui.mjs";

const CACHE_KEY = "rentsu.github-projects.v1";
const LIVE_TTL = 10 * 60 * 1000;
const SNAPSHOT_URL = "./data/github-projects.json";
// A GITHUB_TOKEN snapshot commit does not trigger a Pages rebuild. Reading
// the public branch directly keeps its cache current without a deploy token.
const RAW_SNAPSHOT_URL = "https://raw.githubusercontent.com/Rentsu/rentsu.github.io/main/data/github-projects.json";
const grid = document.querySelector("#github-projects");
const status = document.querySelector("#github-sync-status");
const summary = document.querySelector("#github-summary");
const languageList = document.querySelector("#github-languages");
const languageStatus = document.querySelector("#github-languages-status");

const updatePortfolio = initPortfolio(grid);
initNavigation();

let current = null;
let running = false;
let memoryCache = null;
let refreshTimer = null;

function element(tag, classes, value) {
  const node = document.createElement(tag);
  if (classes) node.className = classes;
  if (value !== undefined) node.textContent = value;
  return node;
}

function readCache() {
  try {
    const value = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (validSnapshot(value?.snapshot) || value?.snapshot === null) {
      const checkedAt = value.checkedAt ?? Date.parse(value.snapshot?.generatedAt);
      if (Number.isFinite(checkedAt) && checkedAt > (memoryCache?.checkedAt ?? 0)) {
        memoryCache = { ...value, checkedAt };
      }
    }
  } catch {
    // Use the in-memory cache when localStorage is unavailable.
  }
  return memoryCache;
}

function saveCache(snapshot, live) {
  memoryCache = { snapshot, live, checkedAt: Date.now() };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(memoryCache));
  } catch {
    // Private browsing or storage limits must not break the portfolio.
  }
}

function scheduleRefresh() {
  clearTimeout(refreshTimer);
  if (document.visibilityState !== "visible") return;
  const age = Date.now() - (readCache()?.checkedAt ?? 0);
  const delay = age >= 0 ? Math.max(0, LIVE_TTL - age) : LIVE_TTL;
  refreshTimer = setTimeout(() => sync(), delay);
}

async function snapshotFrom(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: "no-cache" });
    if (!response.ok) return null;
    const snapshot = await response.json();
    return validSnapshot(snapshot) ? snapshot : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const number = value => Number.isSafeInteger(value) && value >= 0;
function localDate(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return null;
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(value));
}

function safeLink(url, repo, section) {
  try {
    const parsed = new URL(url);
    const prefix = new URL(repoUrl(repo.name)).pathname + "/" + section + "/";
    return parsed.protocol === "https:" && parsed.hostname === "github.com" &&
      parsed.pathname.toLowerCase().startsWith(prefix.toLowerCase()) ? parsed.href : null;
  } catch {
    return null;
  }
}

function createCard(repo) {
  const li = element("li", "github-generated");
  li.dataset.repository = repo.name;
  const card = element("article", "project-card auto-project");
  const content = element("div", "project-content");
  const heading = element("div", "project-heading");
  const title = element("div");
  title.append(element("h3", "", repo.name.replace(/-/g, " ")),
    element("p", "project-type", repo.language || "Repository"));
  heading.append(title);
  const footer = element("div", "project-footer");
  const source = element("a", "button primary", "Source code ↗");
  source.href = repoUrl(repo.name);
  footer.append(source);
  content.append(heading, element("p", "project-description", repo.description || "Public GitHub repository."),
    element("ul", "tech-list"), footer);
  card.append(content);
  li.append(card);
  return li;
}

function updateCard(li, repo) {
  const content = li.querySelector(".project-content");
  const description = content.querySelector(".project-description");
  if (!li.dataset.fallbackDescription) li.dataset.fallbackDescription = description.textContent.trim();
  description.textContent = repo.description || li.dataset.fallbackDescription;

  const languages = content.querySelector(".tech-list");
  if (Array.isArray(repo.languages) && repo.languages.length) {
    // Keep hand-authored stack tags and merge detected languages.
    const existing = new Set(Array.from(languages?.children || [], item => item.textContent.trim().toLowerCase()));
    for (const language of repo.languages.slice(0, 5).filter(value => typeof value === "string")) {
      if (!existing.has(language.toLowerCase())) {
        const tag = element("li", "github-language", language);
        languages?.append(tag);
        existing.add(language.toLowerCase());
      }
    }
  }
  const meta = element("div", "project-live-meta");
  const add = (value, classes = "") => meta.append(element("span", classes, value));
  const link = (label, href) => {
    if (!href) return add(label);
    const a = element("a", "", label + " ↗");
    a.href = href;
    meta.append(a);
  };
  if (repo.sourceVersion?.version || repo.sourceVersion?.build) {
    const parts = [repo.sourceVersion.version, repo.sourceVersion.build ? "Build " + repo.sourceVersion.build : null]
      .filter(Boolean);
    add("Source " + parts.join(" · "), "live-version");
  } else if (repo.tag) {
    add("Tag " + repo.tag, "live-version");
  }
  if (repo.release?.tag) {
    link((repo.release.prerelease ? "Pre-release " : "Release ") + repo.release.tag,
      safeLink(repo.release.url, repo, "releases"));
    if (number(repo.release.downloads)) add(repo.release.downloads.toLocaleString() + " release downloads");
  }
  if (number(repo.stars)) add(repo.stars.toLocaleString() + (repo.stars === 1 ? " star" : " stars"));
  if (number(repo.forks)) add(repo.forks.toLocaleString() + (repo.forks === 1 ? " fork" : " forks"));
  const updated = localDate(repo.pushedAt);
  if (updated) add("Updated " + updated);
  if (repo.ci?.status) {
    link("Last CI: " + repo.ci.status.replace(/_/g, " "), safeLink(repo.ci.url, repo, "actions"));
  }
  if (repo.detailsStale && repo.detailsAt) add("Some details cached");
  content.querySelector(".project-live-meta")?.remove();
  if (meta.childNodes.length) content.insertBefore(meta, content.querySelector(".project-footer"));
}

function renderLanguages(repositories) {
  if (!languageList || !languageStatus) return;
  const languages = repositoryLanguages(repositories);
  languageList.replaceChildren(...languages.map(language => element("li", "", language)));
  const complete = repositories.every(repo => repo.languagesComplete === true);
  languageStatus.textContent = languages.length
    ? (complete ? "" : "Some language data may be incomplete.")
    : "No repository languages available.";
  languageStatus.hidden = !languageStatus.textContent;
}

function render(snapshot, source) {
  if (!validSnapshot(snapshot)) return;
  current = snapshot;
  // Reuse generated cards across refreshes to retain UI identity and focus.
  grid.querySelectorAll(".github-language").forEach(node => node.remove());
  const byName = new Map(snapshot.repositories.map(repo => [repo.name.toLowerCase(), repo]));
  for (const li of grid.querySelectorAll("[data-repository]")) {
    const key = li.dataset.repository.toLowerCase();
    const repo = byName.get(key);
    // Both live and previously saved public catalogs omit excluded projects.
    if (!repo && li.classList.contains("github-generated")) {
      li.remove();
      continue;
    }
    li.hidden = !repo;
    if (repo) {
      updateCard(li, repo);
      byName.delete(key);
    }
  }
  for (const repo of byName.values()) {
    const li = createCard(repo);
    updateCard(li, repo);
    grid.append(li);
  }
  const repos = snapshot.repositories;
  renderLanguages(repos);
  updatePortfolio(snapshot);
  const fields = [repos.length + (repos.length === 1 ? " public project" : " public projects")];
  if (repos.every(repo => number(repo.stars))) fields.push(repos.reduce((sum, repo) => sum + repo.stars, 0).toLocaleString() + " stars");
  if (repos.every(repo => number(repo.forks))) fields.push(repos.reduce((sum, repo) => sum + repo.forks, 0).toLocaleString() + " forks");
  summary.textContent = fields.join(" · ");
  const checked = new Intl.DateTimeFormat("en", {
    dateStyle: "medium", timeStyle: "short"
  }).format(new Date(snapshot.generatedAt));
  status.textContent = source === "live"
    ? "Live from GitHub · " + checked + (snapshot.partial ? " · Some details unavailable or cached" : "")
    : "Saved GitHub data · " + checked;
}

async function sync() {
  if (running) return;
  running = true;
  try {
    const cache = readCache();
    const cacheAge = cache ? Date.now() - cache.checkedAt : Infinity;
    if (cacheAge >= 0 && cacheAge < LIVE_TTL) {
      if (cache.snapshot) {
        render(cache.snapshot, "cached");
        if (!cache.live) status.textContent += " · Live service unavailable";
        else if (cache.snapshot.partial) status.textContent += " · Some details unavailable or cached";
      } else {
        status.textContent = "Live GitHub data unavailable. Showing curated projects.";
        renderLanguages([]);
      }
      return;
    }

    const saved = newestSnapshot(current, cache?.snapshot, await snapshotFrom(SNAPSHOT_URL));
    if (saved) render(saved, "cached");
    status.textContent = "Checking GitHub for updates…";
    const remote = await snapshotFrom(RAW_SNAPSHOT_URL);
    const previous = newestSnapshot(saved, remote);
    if (previous && previous !== current) render(previous, "cached");
    try {
      const snapshot = await collect(makeRequester(), previous);
      render(snapshot, "live");
      saveCache(snapshot, true);
    } catch {
      if (previous) {
        render(previous, "cached");
        saveCache(previous, false);
        status.textContent += " · Live service unavailable";
      } else {
        saveCache(null, false);
        status.textContent = "Live GitHub data unavailable. Showing curated projects.";
        renderLanguages([]);
      }
    }
  } finally {
    running = false;
    scheduleRefresh();
  }
}

if (grid && status && summary) {
  sync();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") sync();
    else clearTimeout(refreshTimer);
  });
}

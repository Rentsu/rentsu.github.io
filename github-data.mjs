// Shared by the browser and the dependency-free snapshot generator.
export const OWNER = "Rentsu";
export const SCHEMA = 1;
export const DETAILS_TTL = 6 * 60 * 60 * 1000;
const API = "https://api.github.com";
const validName = /^[A-Za-z0-9_.-]{1,100}$/;

export function repoUrl(name) {
  return `https://github.com/${OWNER}/${encodeURIComponent(name)}`;
}

export function eligible(repo) {
  return repo?.private === false && repo.archived === false && repo.fork === false &&
    repo.owner?.login?.toLowerCase() === OWNER.toLowerCase() &&
    typeof repo.name === "string" && validName.test(repo.name) &&
    repo.name.toLowerCase() !== OWNER.toLowerCase();
}

const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const text = value => typeof value === "string" ? value : "";
const date = value => typeof value === "string" && Number.isFinite(Date.parse(value))
  ? value : null;

export function readmeVersion(markdown) {
  for (const line of text(markdown).split(/\r?\n/).slice(0, 30)) {
    // Version declarations only: do not mistake dependency versions for releases.
    if (!/^\s*(?:#{1,6}\s+|\*\*)\s*(?:Build\s+\d+|v?\d+\.\d+)/i.test(line)) continue;
    const version = line.match(/(?:^|[^\w.])(v?\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z.-]+)?)(?![\w.])/i);
    const build = line.match(/\bBuild\s+(\d+)\b/i);
    if (version || build) return {
      version: version ? "v" + version[1].replace(/^v/i, "") : null,
      build: build ? build[1] : null
    };
  }
  return null;
}

function githubLink(url, name, path) {
  if (typeof url !== "string") return null;
  try {
    const parsed = new URL(url);
    const prefix = `/${OWNER}/${name}/${path}/`.toLowerCase();
    return parsed.protocol === "https:" && parsed.hostname === "github.com" &&
      parsed.pathname.toLowerCase().startsWith(prefix) ? parsed.href : null;
  } catch {
    return null;
  }
}

export function makeRequester(fetcher = fetch, token = "") {
  let limited = false;
  return async (path, format = "json", missing = false) => {
    if (limited) throw new Error("GitHub rate limited; wait before refreshing.");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const headers = {
        Accept: format === "text" ? "application/vnd.github.raw+json" : "application/vnd.github+json"
      };
      // The browser never receives a token. Only the optional Node runner does.
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetcher(API + path, { headers, signal: controller.signal });
      if (missing && response.status === 404) return null;
      if (!response.ok) {
        if (response.status === 403 || response.status === 429) limited = true;
        const error = new Error(`GitHub HTTP ${response.status}`);
        error.status = response.status;
        throw error;
      }
      return format === "text" ? await response.text() : await response.json();
    } finally {
      clearTimeout(timer);
    }
  };
}

export function validSnapshot(snapshot) {
  return snapshot?.schema === SCHEMA && snapshot.owner === OWNER &&
    date(snapshot.generatedAt) !== null && Array.isArray(snapshot.repositories) &&
    snapshot.repositories.every(repo => repo && typeof repo.name === "string" &&
      validName.test(repo.name) && repo.name.toLowerCase() !== OWNER.toLowerCase());
}

export function repositoryLanguages(repositories) {
  const languages = new Set();
  for (const repo of repositories) {
    for (const language of [repo.language, ...(Array.isArray(repo.languages) ? repo.languages : [])]) {
      if (typeof language === "string" && language.trim()) languages.add(language.trim());
    }
  }
  return [...languages].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}

export function newestSnapshot(...snapshots) {
  return snapshots.filter(validSnapshot).sort((a, b) =>
    Date.parse(b.generatedAt) - Date.parse(a.generatedAt))[0] || null;
}

async function listRepos(request) {
  const items = [];
  for (let page = 1; page <= 20; page++) {
    const rows = await request(`/users/${OWNER}/repos?type=owner&sort=pushed&per_page=100&page=${page}`);
    if (!Array.isArray(rows)) throw new Error("Invalid repository response");
    items.push(...rows.filter(eligible));
    if (rows.length < 100) return items;
  }
  throw new Error("Repository pagination limit reached");
}

function releaseData(rows, name) {
  if (!Array.isArray(rows)) throw new Error("Invalid release response");
  const release = rows.find(row => row.draft === false && typeof row.tag_name === "string");
  if (!release) return null;
  const assets = Array.isArray(release.assets) ? release.assets : [];
  return {
    tag: release.tag_name,
    prerelease: release.prerelease === true,
    url: githubLink(release.html_url, name, "releases"),
    downloads: assets.every(asset => count(asset.download_count) !== null)
      ? assets.reduce((sum, asset) => sum + asset.download_count, 0) : null
  };
}

async function details(request, repo, old, now) {
  const root = `/repos/${OWNER}/${encodeURIComponent(repo.name)}`;
  const result = {};
  let failed = false;
  const preserve = async (field, load) => {
    try {
      result[field] = await load();
      return true;
    } catch {
      failed = true;
      result[field] = old?.[field] ?? null;
      return false;
    }
  };

  // Serial API requests per repository limit concurrent load.
  await preserve("sourceVersion", async () =>
    readmeVersion(await request(`${root}/readme`, "text", true)));
  await preserve("release", async () =>
    releaseData(await request(`${root}/releases?per_page=5`), repo.name));
  await preserve("tag", async () => {
    if (result.sourceVersion || result.release) return null;
    const tags = await request(`${root}/tags?per_page=1`);
    return text(tags?.[0]?.name) || null;
  });
  result.languagesComplete = await preserve("languages", async () => {
    const languages = await request(`${root}/languages`);
    if (!languages || Array.isArray(languages) || typeof languages !== "object")
      throw new Error("Invalid language response");
    return Object.entries(languages).filter(([, bytes]) => count(bytes) !== null)
      .sort((a, b) => b[1] - a[1]).map(([name]) => name);
  });
  await preserve("ci", async () => {
    const runs = await request(`${root}/actions/runs?branch=${encodeURIComponent(repo.default_branch)}&event=push&per_page=1`, "json", true);
    const run = runs?.workflow_runs?.[0];
    return run ? {
      status: text(run.conclusion || run.status),
      url: githubLink(run.html_url, repo.name, "actions"),
      updatedAt: date(run.updated_at)
    } : null;
  });
  result.detailsAt = failed ? old?.detailsAt || null : now;
  result.detailsStale = failed;
  return result;
}

export async function collect(request, previous = null, force = false, now = new Date().toISOString()) {
  const rows = await listRepos(request);
  const oldByName = new Map((validSnapshot(previous) ? previous.repositories : [])
    .map(repo => [repo.name.toLowerCase(), repo]));
  const output = [];
  for (let offset = 0; offset < rows.length; offset += 2) {
    const group = await Promise.all(rows.slice(offset, offset + 2).map(async repo => {
      const old = oldByName.get(repo.name.toLowerCase());
      const reusable = !force && old && !old.detailsStale && old.languagesComplete === true && old.pushedAt === repo.pushed_at &&
        Date.parse(now) - Date.parse(old.detailsAt) < DETAILS_TTL;
      const extra = reusable ? {
        sourceVersion: old.sourceVersion, release: old.release, tag: old.tag,
        languages: old.languages, languagesComplete: old.languagesComplete, ci: old.ci, detailsAt: old.detailsAt, detailsStale: false
      } : await details(request, repo, old, now);
      return {
        name: repo.name,
        description: text(repo.description),
        language: text(repo.language) || null,
        stars: count(repo.stargazers_count),
        forks: count(repo.forks_count),
        pushedAt: date(repo.pushed_at),
        defaultBranch: text(repo.default_branch),
        ...extra
      };
    }));
    output.push(...group);
  }
  return {
    schema: SCHEMA,
    owner: OWNER,
    generatedAt: now,
    partial: output.some(repo => repo.detailsStale),
    repositories: output
  };
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { collect, eligible, makeRequester, newestSnapshot, readmeVersion, repositoryLanguages, validSnapshot } from "../github-data.mjs";

const now = "2026-12-20T12:00:00Z";
const row = (name, overrides = {}) => ({
  name, private: false, archived: false, fork: false, owner: { login: "Rentsu" },
  default_branch: "main", description: "A project", language: "C++",
  stargazers_count: 4, forks_count: 2, pushed_at: now, ...overrides
});

test("version declarations from current project README formats", () => {
  assert.deepEqual(readmeVersion("# Engine\n\n**Build 013 · v0.13.0 · C++17**"), { version: "v0.13.0", build: "013" });
  assert.deepEqual(readmeVersion("## v1.0-alpha.1\nPublic pre-release"), { version: "v1.0-alpha.1", build: null });
  assert.deepEqual(readmeVersion("**v0.1.1 · Build 002**"), { version: "v0.1.1", build: "002" });
  assert.equal(readmeVersion("Requires JDK 17 and CMake 3.16.0"), null);
});

test("exclude profile, private repos, archived repos, forks and other owners", () => {
  assert.equal(eligible(row("Renzy-Chess-Engine")), true);
  for (const repo of [row("Rentsu"), row("Secret", { private: true }), row("Old", { archived: true }),
    row("Fork", { fork: true }), row("Other", { owner: { login: "Other" } }), row("<img>")]) {
    assert.equal(eligible(repo), false);
  }
});

function mockRequest(rows, { fail = false, calls = [] } = {}) {
  return async (path) => {
    calls.push(path);
    if (path.startsWith("/users/")) return rows;
    if (fail) throw new Error("rate limited");
    if (path.includes("/readme")) return "**Build 014 · v0.14.0 · C++17**";
    if (path.includes("/releases")) return [
      { draft: true, tag_name: "draft" },
      { draft: false, tag_name: "v0.13.0", prerelease: true,
        html_url: "https://github.com/Rentsu/Engine/releases/tag/v0.13.0",
        assets: [{ download_count: 8 }, { download_count: 3 }] }
    ];
    if (path.includes("/languages")) return { "C++": 1000, Python: 100 };
    if (path.includes("/actions/runs")) return { workflow_runs: [{ conclusion: "success",
      html_url: "https://github.com/Rentsu/Engine/actions/runs/1", updated_at: now }] };
    throw new Error("Unexpected " + path);
  };
}

test("live project details, releases separated from source, and no fabricated counts", async () => {
  const snapshot = await collect(mockRequest([row("Engine"), row("Secret", { private: true })]), null, true, now);
  assert.equal(validSnapshot(snapshot), true);
  assert.equal(snapshot.repositories.length, 1);
  const repo = snapshot.repositories[0];
  assert.equal(repo.sourceVersion.version, "v0.14.0");
  assert.equal(repo.release.tag, "v0.13.0");
  assert.equal(repo.release.downloads, 11);
  assert.deepEqual(repo.languages, ["C++", "Python"]);
  assert.equal(repo.ci.status, "success");
  assert.equal(snapshot.partial, false);
});

test("reuse details within TTL; preserve old details if APIs fail and update counts", async () => {
  const old = await collect(mockRequest([row("Engine")]), null, true, now);
  const calls = [];
  const reuse = await collect(mockRequest([row("Engine", { stargazers_count: 6 })], { calls }), old, false, "2026-12-20T12:15:00Z");
  assert.equal(calls.length, 1);
  assert.equal(reuse.repositories[0].stars, 6);
  const partial = await collect(mockRequest([row("Engine", { stargazers_count: 7 })], { fail: true }), old, true, now);
  assert.equal(partial.partial, true);
  assert.equal(partial.repositories[0].release.downloads, 11);
  assert.equal(partial.repositories[0].stars, 7);
  assert.equal(partial.repositories[0].detailsStale, true);
  assert.equal(newestSnapshot(old, reuse), reuse);
});

test("pagination and explicit errors", async () => {
  let pages = 0;
  const request = async (path) => {
    if (path.startsWith("/users/")) {
      pages++;
      return pages === 1 ? Array.from({ length: 100 }, (_, i) => row("Old" + i, { archived: true })) : [];
    }
    throw new Error("No detail expected");
  };
  const snapshot = await collect(request, null, false, now);
  assert.equal(pages, 2);
  assert.equal(snapshot.repositories.length, 0);
  await assert.rejects(() => collect(async () => { throw new Error("offline"); }));
});

test("rate limited requester stops additional network calls", async () => {
  let calls = 0;
  const request = makeRequester(async () => {
    calls++;
    return { ok: false, status: 429 };
  });
  await assert.rejects(() => request("/users/Rentsu/repos"));
  await assert.rejects(() => request("/users/Rentsu/repos"));
  assert.equal(calls, 1);
});


test("aggregate every repository language without duplicate labels or top-five truncation", async () => {
  const request = mockRequest([row("Engine"), row("Website", { language: "HTML" })]);
  const snapshot = await collect(async path => {
    if (path.includes("/languages")) {
      return { "C++": 1000, Python: 100, HTML: 90, JavaScript: 80, CSS: 70, Shell: 60, CMake: 50 };
    }
    return request(path);
  }, null, false, now);
  assert.equal(snapshot.repositories[0].languages.length, 7);
  assert.equal(snapshot.repositories[0].languagesComplete, true);
  assert.deepEqual(repositoryLanguages(snapshot.repositories), ["C++", "CMake", "CSS", "HTML", "JavaScript", "Python", "Shell"]);
  assert.deepEqual(repositoryLanguages([{ language: "Java", languages: null }]), ["Java"]);
  assert.deepEqual(repositoryLanguages([]), []);
});

test("refresh legacy snapshots that may only contain five languages", async () => {
  const old = await collect(mockRequest([row("Engine")]), null, true, now);
  delete old.repositories[0].languagesComplete;
  const calls = [];
  const updated = await collect(mockRequest([row("Engine")], { calls }), old, false, "2026-12-20T12:10:00Z");
  assert.ok(calls.some(path => path.endsWith("/languages")));
  assert.equal(updated.repositories[0].languagesComplete, true);
});

// Presentation only: no API requests, polling, or additional storage.
const normalize = value => String(value ?? "").trim().toLowerCase();

export function matchesProject(project, query = "", technology = "") {
  const text = normalize([project.name, project.title, project.description, ...project.technologies].join(" "));
  return normalize(query).split(/\s+/).every(word => text.includes(word))
    && (!technology || project.technologies.some(item => normalize(item) === normalize(technology)));
}

export function compareProjects(a, b, sort) {
  const score = value => Number.isFinite(value) ? value : -Infinity;
  if (sort === "recent" && score(a.updated) !== score(b.updated)) return score(b.updated) > score(a.updated) ? 1 : -1;
  if (sort === "stars" && score(a.stars) !== score(b.stars)) return score(b.stars) > score(a.stars) ? 1 : -1;
  if (sort === "name") return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
  return a.order - b.order;
}

export function initPortfolio(grid) {
  const tools = document.querySelector("#project-tools");
  const search = document.querySelector("#project-search");
  const language = document.querySelector("#project-language");
  const sort = document.querySelector("#project-sort");
  const results = document.querySelector("#project-results");
  const empty = document.querySelector("#project-empty");
  const clear = document.querySelector("#project-clear");
  if (![grid, tools, search, language, sort, results, empty, clear].every(Boolean)) return () => {};
  const orders = new Map();
  let repositories = null;

  function records() {
    return Array.from(grid.querySelectorAll(":scope > [data-repository]")).map(node => {
      const name = node.dataset.repository;
      const key = normalize(name);
      if (!orders.has(key)) orders.set(key, orders.size);
      const repo = repositories?.get(key);
      const tags = Array.from(node.querySelectorAll(".tech-list li"), item => item.textContent.trim());
      return {
        node, name, order: orders.get(key),
        title: node.querySelector("h3")?.textContent || name,
        description: node.querySelector(".project-description")?.textContent || "",
        technologies: [...new Set([...tags, ...(repo?.languages || [])])],
        updated: Date.parse(repo?.pushedAt),
        stars: Number.isSafeInteger(repo?.stars) ? repo.stars : NaN,
        available: repositories === null || Boolean(repo)
      };
    });
  }

  function updateOptions(items) {
    const selected = language.value;
    const values = new Map();
    for (const project of items) {
      for (const technology of project.technologies) {
        if (!values.has(normalize(technology))) values.set(normalize(technology), technology);
      }
    }
    const options = [...values.values()].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
    language.replaceChildren(new Option("All technologies", ""), ...options.map(value => new Option(value, value)));
    if (values.has(normalize(selected))) language.value = values.get(normalize(selected));
  }

  function apply(rebuild = false) {
    const all = records();
    const available = all.filter(project => project.available);
    if (rebuild) updateOptions(available);
    const ordered = all.sort((a, b) => compareProjects(a, b, sort.value));
    const focused = document.activeElement;
    let shown = 0;
    let cursor = grid.firstElementChild;
    for (const project of ordered) {
      const visible = project.available && matchesProject(project, search.value, language.value);
      project.node.hidden = !visible;
      if (visible) shown++;
      if (project.node !== cursor) grid.insertBefore(project.node, cursor);
      cursor = project.node.nextElementSibling;
    }
    if (focused && grid.contains(focused) && !focused.closest("[hidden]") && document.activeElement !== focused) {
      focused.focus({ preventScroll: true });
    }
    const message = "Showing " + shown + " of " + available.length + " projects";
    if (results.textContent !== message) results.textContent = message;
    empty.hidden = shown !== 0;
  }

  for (const [control, event] of [[search, "input"], [language, "change"], [sort, "change"]]) {
    control.addEventListener(event, () => apply());
  }
  clear.addEventListener("click", () => {
    search.value = "";
    language.value = "";
    apply();
    search.focus();
  });
  tools.hidden = false;
  results.hidden = false;
  apply(true);

  return snapshot => {
    repositories = new Map(snapshot.repositories.map(repo => [normalize(repo.name), repo]));
    apply(true);
  };
}

export function initNavigation() {
  const links = [...document.querySelectorAll('.navigation nav a[href^="#"]')];
  const sections = links.map(link => document.getElementById(link.hash.slice(1)));
  if (!sections.length || sections.some(section => !section)) return;
  let pending = false;
  function update() {
    pending = false;
    const threshold = Math.max(100, window.innerHeight * 0.3);
    let active = 0;
    sections.forEach((section, index) => { if (section.getBoundingClientRect().top <= threshold) active = index; });
    if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) active = links.length - 1;
    links.forEach((link, index) => {
      if (index === active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }
  function schedule() {
    if (!pending) {
      pending = true;
      requestAnimationFrame(update);
    }
  }
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  update();
}

import { inspectBackup, formatOf, MAX_FILE, GAMES } from "./inspect.mjs";

const get = id => document.getElementById(id);
const input = get("backup-file");
const drop = get("drop-area");
const form = get("unlock-form");
const pass = get("passphrase");
const status = get("status");
let bytes = null;
let filename = "";
let report = "";
let generation = 0;

const number = v => v.toLocaleString("en-US");
const nameOf = id => GAMES.find(([key]) => key === id)?.[1] ?? id;

function safeDate(value) {
  const date = new Date(Number(value));
  return Number.isNaN(date.getTime()) ? `Timestamp ${value}` : date.toLocaleString();
}

function row(parent, label, value) {
  const item = document.createElement("div");
  item.className = "data-row";
  for (const text of [label, value]) {
    const span = document.createElement("span");
    span.textContent = text;
    item.append(span);
  }
  parent.append(item);
}

function rows(id, values, empty) {
  const element = get(id);
  element.replaceChildren();
  if (!values.length) row(element, empty, "—");
  else for (const [label, value] of values) row(element, label, value);
}

function render(data) {
  const metrics = get("metrics");
  metrics.replaceChildren();
  const values = [
    ["Total XP", number(data.xp)], ["Level", number(data.level)],
    ["Public achievements", `${data.achievements} / 22`],
    ["Saved slots", number(data.slots.length)]
  ];
  for (const [label, value] of values) {
    const box = document.createElement("div");
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = label;
    dd.textContent = value;
    box.append(dt, dd);
    metrics.append(box);
  }
  get("file-details").textContent = `${filename} · ${data.format} · ${safeDate(data.date)} · ${data.fieldCount} fields`;
  get("warnings").textContent = data.hasProgress
    ? "Container checks passed. Installation authenticity and game-state restore compatibility remain unverified."
    : "Container checks passed, but no meaningful player progress was found. Do not use this as a restore source.";
  const history = data.ledger;
  rows("history", history ? [
    ["Tracked sessions", number(history.total)],
    ...history.totals.map(game => [game.name, number(game.total)])
  ] : [], "No tracked history field");
  get("recent-panel").hidden = !history?.entries.length;
  get("recent-panel").open = false;
  rows("recent", (history?.entries ?? []).map(entry => [
    `${nameOf(entry.game)} · ${entry.outcome}`,
    [entry.mode, entry.result, entry.metric, safeDate(entry.time)].filter(Boolean).join(" · ")
  ]), "No recent sessions");
  rows("slots", data.slots.map(key => {
    const label = key.startsWith("session_v1_")
      ? key.slice(11).replace(/_(\d+)$/, " · slot $1")
      : key;
    const [game, suffix] = label.split(" · ");
    return [suffix ? `${nameOf(game)} · ${suffix}` : ({ "2048_attack": "2048 · Attack", chess_fen: "Chess" }[game] ?? nameOf(game)),
      data.portable?.keys.has(key) ? "Portable record present" : "Legacy field present"];
  }), "No saved sessions");
  const daily = data.challenges;
  rows("daily", daily ? [
    ["Sessions", `${daily.sessions} / 2`], ["Wins", `${daily.wins} / 1`],
    ["Featured game", `${daily.featured} / 1`], ["Completed days", number(daily.days)],
    ["Stored streak", number(daily.streak)], ["Best streak", number(daily.best)]
  ] : [], "No daily challenge field");
  rows("counters", data.counters.map(([key, value]) => [
    key.replaceAll("_", " "), number(value)
  ]), "No numeric records");
  report = [
    "Renzy Arcade backup inspection", `Format: ${data.format}`,
    `Created: ${safeDate(data.date)}`, ...values.map(([k, v]) => `${k}: ${v}`),
    `Tracked sessions: ${history ? number(history.total) : "Not included"}`,
    `Meaningful progress: ${data.hasProgress ? "Present" : "Not found"}`,
    "Container checks passed; full restore compatibility and authenticity unverified."
  ].join("\n");
  get("results").hidden = false;
  status.textContent = "Inspection complete.";
}

async function inspect(password = "") {
  const run = ++generation;
  get("results").hidden = true;
  report = "";
  status.textContent = "Checking backup…";
  try {
    const result = await inspectBackup(bytes, password);
    if (run !== generation) return;
    render(result);
    form.hidden = true;
  } catch (error) {
    if (run !== generation) return;
    status.textContent = error.message;
  } finally {
    if (run === generation) pass.value = "";
  }
}

function reset() {
  generation++;
  bytes = null;
  filename = "";
  report = "";
  pass.value = "";
  form.hidden = true;
  get("results").hidden = true;
  get("copy-report").textContent = "Copy summary";
  get("clear").hidden = true;
  status.textContent = "No backup selected.";
  for (const id of ["metrics", "history", "recent", "slots", "daily", "counters"]) {
    get(id).replaceChildren();
  }
  get("file-details").textContent = "";
  get("warnings").textContent = "";
}

async function choose(file) {
  reset();
  if (!file) return;
  get("clear").hidden = false;
  if (file.size < 4 || file.size > MAX_FILE) {
    status.textContent = "Invalid file size. Choose a supported backup.";
    return;
  }
  if (!globalThis.crypto?.subtle) {
    status.textContent = "Secure browser context required. Open this page over HTTPS.";
    return;
  }
  const run = ++generation;
  filename = file.name;
  status.textContent = "Reading file…";
  try {
    const data = new Uint8Array(await file.arrayBuffer());
    if (run !== generation) return;
    bytes = data;
    if (formatOf(bytes) === "RAB2") {
      form.hidden = false;
      status.textContent = "Encrypted backup detected. Enter its passphrase.";
      pass.focus();
    } else {
      await inspect();
    }
  } catch {
    if (run === generation) status.textContent = "The file could not be read.";
  }
}

input.addEventListener("change", () => choose(input.files[0]));
drop.addEventListener("dragover", event => {
  event.preventDefault();
  drop.classList.add("dragging");
});
drop.addEventListener("dragleave", () => drop.classList.remove("dragging"));
drop.addEventListener("drop", event => {
  event.preventDefault();
  drop.classList.remove("dragging");
  input.value = "";
  choose(event.dataTransfer.files[0]);
});
form.addEventListener("submit", event => {
  event.preventDefault();
  if (bytes) inspect(pass.value);
});
get("clear").addEventListener("click", () => {
  reset();
  input.value = "";
});
get("copy-report").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(report);
    get("copy-report").textContent = "Copied";
  } catch {
    status.textContent = "Clipboard unavailable. You can select and copy the results.";
  }
});

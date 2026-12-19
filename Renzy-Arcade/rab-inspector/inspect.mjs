// Read-only parser for Renzy Arcade's bounded Java DataOutputStream format.
// Never deserialize Java objects or interpret save data as executable code.
export const MAX_FILE = 32 * 1024 * 1024 + 262144 + 64;
const LEGACY_LIMIT = 32 * 1024 * 1024;
const MAX_LONG = 9223372036854775807n;
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const encoder = new TextEncoder();
export const GAMES = [
  ["2048", "2048"], ["chess", "Chess"], ["tictactoe", "Tic Tac Toe"],
  ["connect4", "Connect 4"], ["mine", "Minesweeper"], ["sudoku", "Sudoku"],
  ["solitaire", "Solitaire"], ["rush", "Geometry Rush"],
  ["rhythm", "Rhythm Rush"], ["tower", "Tower Defense"]
];
const OUTCOMES = ["WIN", "LOSS", "DRAW", "COMPLETED", "LOCAL", "PRACTICE"];
const types = new Map();
const sessions = new Set();

function keys(type, names, session = false) {
  for (const key of names.split(" ")) {
    types.set(key, type);
    if (session) sessions.add(key);
  }
}

function slot(game, index) {
  keys("S", `session_v1_${game}_${index}`, true);
}

keys("L", "xp best moves started best_attack chess_finished chess_wins");
keys("L", "chess_losses chess_draws chess_streak chess_best_streak");
keys("L", "mine_finished mine_wins sudoku_wins solitaire_wins");
keys("I", "tile chess_achievements rush_flags rhythm_flags tower_flags");
keys("I", "board_flags rush_clears rhythm_clears tower_clears rhythm_combo");
keys("I", "puzzle_tile_theme_054 chess_board_theme chess_piece_theme_054");
keys("B", "game_sounds rush_sound rhythm_muted tower_sound_enabled");
keys("B", "milestone_dapithaya_seen");
keys("S", "game_history_v1 daily_challenges_v1");
for (const game of ["tictactoe", "connect4"]) {
  for (const suffix of ["finished", "wins", "draws", "losses"]) {
    keys("L", `${game}_${suffix}`);
  }
  for (let i = 0; i < 4; i++) slot(game, i);
}
for (let i = 0; i < 3; i++) {
  keys("L", `mine_best_${i} sudoku_best_${i}`);
  for (const name of ["rush_best", "rhythm_best", "rhythm_acc",
    "tower_best", "tower_wave"]) keys("I", `${name}_${i}`);
  for (const game of ["mine", "sudoku", "tower"]) slot(game, i);
  for (const game of ["rush", "rhythm"]) {
    slot(game, i * 2);
    slot(game, i * 2 + 1);
  }
}
for (const draw of [1, 3]) {
  keys("L", `solitaire_best_${draw}`);
  slot("solitaire", draw);
}
for (const game of ["2048", "2048_attack"]) {
  keys("S", game, true);
  keys("I", `${game}_records ${game}_flags`, true);
  keys("B", `${game}_history_counted`, true);
}
keys("S", "chess_fen chess_history_053 chess_display_fen_057 chess_captures_057", true);
keys("B", "chess_ai chess_counted chess_captures_complete_057", true);
keys("I", "chess_depth chess_elo chess_from chess_to chess_match_flags", true);
keys("L", "chess_white_ms_057 chess_black_ms_057", true);

function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

class Reader {
  constructor(bytes) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.offset = 0;
  }

  get remaining() { return this.bytes.length - this.offset; }

  take(size) {
    requireValid(Number.isInteger(size) && size >= 0 && size <= this.remaining,
      "Truncated or invalid section length.");
    const start = this.offset;
    this.offset += size;
    return this.bytes.subarray(start, this.offset);
  }

  int() {
    const start = this.offset;
    this.take(4);
    return this.view.getInt32(start);
  }

  long() {
    const start = this.offset;
    this.take(8);
    return this.view.getBigInt64(start);
  }

  byte() { return this.take(1)[0]; }

  key() {
    const start = this.offset;
    this.take(2);
    const bytes = this.take(this.view.getUint16(start));
    // All keys in this format are ASCII (a subset of Java modified UTF-8).
    requireValid(bytes.every(b => b >= 32 && b < 127), "Invalid field name.");
    return decoder.decode(bytes);
  }

  finish() {
    requireValid(this.remaining === 0, "Unexpected trailing bytes.");
  }
}

function equal(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

async function checksum(payload, digest) {
  const calculated = new Uint8Array(await crypto.subtle.digest("SHA-256", payload));
  requireValid(equal(calculated, digest), "SHA-256 checksum mismatch.");
}

function natural(text) {
  requireValid(/^(0|[1-9][0-9]{0,18})$/.test(text), "Invalid history counter.");
  const value = BigInt(text);
  requireValid(value <= MAX_LONG, "Counter out of range.");
  return value;
}

function sat(a, b) {
  return a + b > MAX_LONG ? MAX_LONG : a + b;
}

function history(text) {
  const rows = text.split("\n");
  requireValid(text.length <= 250000 && rows.shift() === "GH1"
    && rows.pop() === "", "Invalid history format.");
  const totals = GAMES.map(([id, name]) => {
    const [key, ...counts] = (rows.shift() || "").split("\t");
    requireValid(id === key && counts.length === 6, "Invalid history totals.");
    const values = counts.map(natural);
    return { id, name, values, total: values.reduce(sat, 0n) };
  });
  requireValid(rows.shift() === "--" && rows.length <= 200, "Invalid history ledger.");
  const entries = rows.map(row => {
    const parts = row.split("\t");
    const [time, game, outcome, mode, result, metric] = parts;
    requireValid(parts.length === 6 && GAMES.some(([id]) => id === game)
      && OUTCOMES.includes(outcome)
      && parts.slice(3).every(s => s.length <= 160 && !s.includes("\r")),
      "Invalid history entry.");
    return { time: natural(time), game, outcome, mode, result, metric };
  });
  return { totals, entries, total: totals.map(g => g.total).reduce(sat, 0n) };
}

function daily(text) {
  const parts = text.split(":");
  requireValid(text.length <= 128 && parts.length === 9
    && parts.shift() === "DC1", "Invalid daily challenges.");
  const [day, sessions, wins, featured, last, days, streak, best] =
    parts.map((s, i) => i === 4 && s === "-1" ? -1n : natural(s));
  const complete = sessions === 2n && wins === 1n && featured === 1n;
  requireValid(day <= 365000000n && sessions <= 2n && wins <= 1n
    && featured <= 1n && (sessions !== 0n || (wins === 0n && featured === 0n))
    && last <= day && days <= day + 1n && best >= streak && best <= days
    && (days === 0n ? last === -1n && streak === 0n
      : last >= 0n && streak >= 1n && days <= last + 1n && streak <= last + 1n)
    && complete === (last === day), "Invalid daily challenge values.");
  return { sessions, wins, featured, days, streak, best };
}

async function readLegacy(bytes) {
  requireValid(bytes.length >= 80 && bytes.length <= LEGACY_LIMIT,
    "Invalid RAB1 section size.");
  const end = bytes.length - 64;
  await checksum(bytes.subarray(0, end), bytes.subarray(end, end + 32));
  const r = new Reader(bytes.subarray(0, end));
  requireValid(r.int() === 0x52414231, "Missing RAB1 section.");
  const date = r.long();
  const count = r.int();
  requireValid(date >= 0n && count >= 0 && count <= types.size,
    "Invalid backup header.");
  const fields = new Map();
  for (let i = 0; i < count; i++) {
    const key = r.key();
    const type = String.fromCharCode(r.byte());
    requireValid(types.get(key) === type && !fields.has(key),
      "Unknown, duplicate or incorrectly typed field.");
    let value;
    if (type === "L") value = r.long();
    if (type === "I") value = r.int();
    if (type === "B") {
      const b = r.byte();
      requireValid(b <= 1, "Invalid boolean.");
      value = b === 1;
    }
    if (type === "S") {
      const size = r.int();
      requireValid(size >= 0 && size <= 700000, "Invalid string length.");
      value = decoder.decode(r.take(size));
    }
    if (type === "L" || type === "I") {
      requireValid(value >= 0 || key === "chess_from" || key === "chess_to",
        "Negative progress counter.");
    }
    fields.set(key, value);
  }
  r.finish();
  return { date, fields };
}

function portableKeys(key, legacy) {
  return /^session_v1_(?:(?:connect4|tictactoe)_[0-3]|(?:mine|sudoku)_[0-2]|rhythm_[0-5])$/.test(key)
    || (!legacy && /^session_v1_(?:solitaire_[13]|rush_[0-5]|tower_[0-2])$/.test(key));
}

function readPortable(bytes, fields) {
  const r = new Reader(bytes);
  const magic = r.int();
  const legacy = magic === 0x50533131;
  requireValid(legacy || magic === 0x50533132, "Unsupported portable section.");
  const count = r.int();
  requireValid(count >= 0 && count <= (legacy ? 20 : 31),
    "Invalid portable slot count.");
  const found = new Set();
  for (let i = 0; i < count; i++) {
    const key = r.key();
    const length = r.int();
    requireValid(portableKeys(key, legacy) && fields.has(key) && !found.has(key)
      && length >= 8 && length <= (legacy ? 4096 : 32768),
      "Invalid portable slot.");
    const record = new Reader(r.take(length));
    const elapsed = record.long();
    requireValid(elapsed >= 0n && elapsed <= 31536000000n,
      "Invalid session elapsed time.");
    found.add(key);
  }
  r.finish();
  const expected = [...fields.keys()].filter(k => portableKeys(k, legacy));
  requireValid(expected.length === found.size && expected.every(k => found.has(k)),
    "Portable slot mismatch.");
  return { version: legacy ? "PS11" : "PS12", keys: found };
}

async function readPayload(bytes) {
  const r = new Reader(bytes);
  requireValid(r.int() === 0x52503231, "Invalid RP21 payload.");
  const size = r.int();
  requireValid(size >= 80 && size <= LEGACY_LIMIT, "Invalid legacy section.");
  const data = await readLegacy(r.take(size));
  const length = r.int();
  requireValid(length >= 8 && length <= 262144, "Invalid portable section size.");
  const portable = readPortable(r.take(length), data.fields);
  r.finish();
  return { ...data, portable };
}

export function formatOf(bytes) {
  return bytes.length >= 4 ? String.fromCharCode(...bytes.subarray(0, 4)) : "";
}

export async function inspectBackup(bytes, passphrase = "") {
  requireValid(bytes instanceof Uint8Array && bytes.length >= 4
    && bytes.length <= MAX_FILE, "Invalid backup file size.");
  const format = formatOf(bytes);
  let data;
  if (format === "RAB1") {
    data = await readLegacy(bytes);
  } else if (format === "RAB3") {
    requireValid(bytes.length >= 48, "Incomplete RAB3 backup.");
    const end = bytes.length - 32;
    await checksum(bytes.subarray(0, end), bytes.subarray(end));
    data = await readPayload(bytes.subarray(4, end));
  } else if (format === "RAB2") {
    requireValid(bytes.length >= 52 && new Reader(bytes.subarray(4)).int() === 600000,
      "Invalid encrypted backup header.");
    requireValid(passphrase.length >= 12 && passphrase.length <= 256,
      "A 12–256 character backup passphrase is required.");
    let plain;
    try {
      const material = await crypto.subtle.importKey("raw", encoder.encode(passphrase),
        "PBKDF2", false, ["deriveKey"]);
      const key = await crypto.subtle.deriveKey({
        name: "PBKDF2", salt: bytes.subarray(8, 24),
        iterations: 600000, hash: "SHA-256"
      }, material, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      plain = new Uint8Array(await crypto.subtle.decrypt({
        name: "AES-GCM", iv: bytes.subarray(24, 36),
        additionalData: bytes.subarray(0, 36), tagLength: 128
      }, key, bytes.subarray(36)));
    } catch {
      throw new Error("Wrong passphrase or damaged encrypted backup.");
    }
    try {
      data = await readPayload(plain);
    } finally {
      plain.fill(0);
    }
  } else {
    throw new Error("Unsupported file. Choose a Renzy Arcade RAB1, RAB2 or RAB3 backup.");
  }

  const { fields, date, portable } = data;
  const xp = fields.get("xp") ?? 0n;
  const ledger = fields.has("game_history_v1") ? history(fields.get("game_history_v1")) : null;
  const challenges = fields.has("daily_challenges_v1")
    ? daily(fields.get("daily_challenges_v1")) : null;
  const slots = [...fields.keys()].filter(k => k.startsWith("session_v1_")
    || ["2048", "2048_attack", "chess_fen"].includes(k));
  const tile = fields.get("tile") ?? 0;
  let flags = (tile >= 128 ? 1 : 0) | (tile >= 512 ? 2 : 0)
    | (tile >= 2048 ? 4 : 0) | ((fields.get("moves") ?? 0n) >= 100n ? 8 : 0);
  for (const [key, mask] of [
    ["chess_achievements", 240], ["rush_flags", 1792],
    ["rhythm_flags", 14336], ["tower_flags", 114688], ["board_flags", 4063232]
  ]) flags |= (fields.get(key) ?? 0) & mask;
  const achievements = flags.toString(2).replace(/0/g, "").length;
  const options = new Set(["puzzle_tile_theme_054", "chess_board_theme", "chess_piece_theme_054"]);
  // Presence of opaque saves does not certify that the Android app can restore them.
  const hasProgress = slots.some(k => fields.get(k).trim() !== "")
    || [...fields].some(([k, v]) => !sessions.has(k) && !options.has(k)
      && ((typeof v === "number" || typeof v === "bigint") && v > 0
        || (k === "milestone_dapithaya_seen" && v === true)))
    || (ledger !== null && (ledger.total > 0n || ledger.entries.length > 0))
    || (challenges !== null && (challenges.sessions > 0n || challenges.days > 0n));
  const counters = [...fields].filter(([k, v]) => !sessions.has(k)
    && !options.has(k) && (typeof v === "number" || typeof v === "bigint")
    && !k.endsWith("_flags") && k !== "chess_achievements");
  return { format, date, xp, level: 1n + xp / 100n, achievements, ledger,
    challenges, slots, portable, counters, fieldCount: fields.size, hasProgress };
}

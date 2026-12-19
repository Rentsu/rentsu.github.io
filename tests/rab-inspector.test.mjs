import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, pbkdf2Sync, createCipheriv } from "node:crypto";
import { inspectBackup, MAX_FILE } from "../Renzy-Arcade/rab-inspector/inspect.mjs";

const i32 = value => { const b = Buffer.alloc(4); b.writeInt32BE(value); return b; };
const i64 = value => { const b = Buffer.alloc(8); b.writeBigInt64BE(BigInt(value)); return b; };
const key = text => {
  const b = Buffer.from(text);
  const length = Buffer.alloc(2);
  length.writeUInt16BE(b.length);
  return Buffer.concat([length, b]);
};
const hash = b => createHash("sha256").update(b).digest();
const field = (name, type, value) => {
  const raw = type === "L" ? i64(value) : type === "I" ? i32(value)
    : type === "B" ? Buffer.from([value]) : Buffer.concat([
      i32(Buffer.byteLength(value)), Buffer.from(value)
    ]);
  return Buffer.concat([key(name), Buffer.from(type), raw]);
};
const legacy = fields => {
  const body = Buffer.concat([Buffer.from("RAB1"), i64(1700000000000n),
    i32(fields.length), ...fields]);
  return Buffer.concat([body, hash(body), Buffer.alloc(32)]);
};
const portable = entries => Buffer.concat([Buffer.from("PS12"), i32(entries.length),
  ...entries.map(([name, value]) => Buffer.concat([key(name), i32(value.length), value]))]);
const payload = (old, slots) => Buffer.concat([
  Buffer.from("RP21"), i32(old.length), old, i32(slots.length), slots
]);
const wrapped = body => {
  const b = Buffer.concat([Buffer.from("RAB3"), body]);
  return Buffer.concat([b, hash(b)]);
};
const fields = [field("xp", "L", 3835), field("tile", "I", 512),
  field("moves", "L", 100), field("chess_achievements", "I", 128)];
const valid = wrapped(payload(legacy(fields), portable([])));

test("RAB3 summary and RAB1 compatibility", async () => {
  for (const file of [valid, legacy(fields)]) {
    const result = await inspectBackup(file);
    assert.equal(result.xp, 3835n);
    assert.equal(result.level, 39n);
    assert.equal(result.achievements, 4);
    assert.equal(result.hasProgress, true);
  }
});
test("empty and settings-only progress", async () => {
  for (const data of [[], [field("xp", "L", 0), field("game_sounds", "B", 1)]]) {
    const result = await inspectBackup(legacy(data));
    assert.equal(result.level, 1n);
    assert.equal(result.hasProgress, false);
  }
});
test("64-bit precision", async () => {
  const result = await inspectBackup(legacy([field("xp", "L", 9223372036854775807n)]));
  assert.equal(result.xp, 9223372036854775807n);
});
test("damaged and truncated backups", async () => {
  const damaged = Buffer.from(valid);
  damaged[12] ^= 1;
  for (const data of [Buffer.alloc(0), Buffer.from("ZIP!"), damaged,
    valid.subarray(0, -1), Buffer.alloc(MAX_FILE + 1)]) {
    await assert.rejects(inspectBackup(data));
  }
});
test("invalid fields and types", async () => {
  for (const fields of [[field("unknown", "I", 1)], [field("xp", "I", 1)],
    [field("xp", "L", -1)], [field("xp", "L", 1), field("xp", "L", 2)],
    [field("game_sounds", "B", 2)], [field("game_history_v1", "S", "bad")],
    [field("daily_challenges_v1", "S", "DC1:1:2:1:1:-1:0:0:0")]]) {
    await assert.rejects(inspectBackup(legacy(fields)));
  }
});
test("checks inner checksum even when outer checksum is correct", async () => {
  const old = legacy(fields);
  old[17] ^= 1;
  await assert.rejects(inspectBackup(wrapped(payload(old, portable([])))), /checksum/);
});
test("portable section matching", async () => {
  const name = "session_v1_connect4_0";
  const old = legacy([...fields, field(name, "S", "opaque")]);
  const record = Buffer.concat([i64(0), i32(0)]);
  const result = await inspectBackup(wrapped(payload(old, portable([[name, record]]))));
  assert.deepEqual(result.slots, [name]);
  assert.equal(result.portable.keys.has(name), true);
  await assert.rejects(inspectBackup(wrapped(payload(old, portable([])))), /mismatch/);
});
test("history and daily metadata", async () => {
  const ids = ["2048", "chess", "tictactoe", "connect4", "mine", "sudoku",
    "solitaire", "rush", "rhythm", "tower"];
  const history = "GH1\n" + ids.map((id, i) => id + "\t" +
    [i, 0, 0, 0, 0, 0].join("\t")).join("\n") + "\n--\n";
  const result = await inspectBackup(legacy([
    field("game_history_v1", "S", history),
    field("daily_challenges_v1", "S", "DC1:3:2:1:1:3:1:1:1")
  ]));
  assert.equal(result.ledger.total, 45n);
  assert.equal(result.challenges.days, 1n);
});
test("legacy encrypted RAB2 with correct and wrong passphrase", async () => {
  const pass = "test-backup-passphrase";
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const header = Buffer.concat([Buffer.from("RAB2"), i32(600000), salt, iv]);
  const aes = createCipheriv("aes-256-gcm", pbkdf2Sync(pass, salt, 600000, 32, "sha256"), iv);
  aes.setAAD(header);
  const encrypted = Buffer.concat([header, aes.update(payload(legacy(fields), portable([]))),
    aes.final(), aes.getAuthTag()]);
  const result = await inspectBackup(encrypted, pass);
  assert.equal(result.xp, 3835n);
  await assert.rejects(inspectBackup(encrypted, "wrong-passphrase"), /Wrong passphrase/);
});


// Fixture emitted by PortableBackup.encode from Renzy Arcade's Java sources.
// Contains synthetic XP, one history entry and a Connect 4 checkpoint.
const javaFixture = [
  "UkFCM1JQMjEAAAQcUkFCMQAAAYvP5WgAAAAABQAPZ2FtZV9oaXN0b3J5X3YxUwAAAPZHSDEKMjA0",
  "OAkwCTAJMAkwCTAJMApjaGVzcwkwCTAJMAkwCTAJMAp0aWN0YWN0b2UJMAkwCTAJMAkwCTAKY29u",
  "bmVjdDQJMQkwCTAJMAkwCTAKbWluZQkwCTAJMAkwCTAJMApzdWRva3UJMAkwCTAJMAkwCTAKc29s",
  "aXRhaXJlCTAJMAkwCTAJMAkwCnJ1c2gJMAkwCTAJMAkwCTAKcmh5dGhtCTAJMAkwCTAJMAkwCnRv",
  "d2VyCTAJMAkwCTAJMAkwCi0tCjE3MDAwMDAwMDAwMDAJY29ubmVjdDQJV0lOCUxvY2FsCVZpY3Rv",
  "cnkJNCBtb3ZlcwoABW1vdmVzTAAAAAAAAABkABVzZXNzaW9uX3YxX2Nvbm5lY3Q0XzBTAAACfHJP",
  "MEFCWE55QUNCamIyMHVjbVZ1ZW5rdVlYSmpZV1JsTGxObGMzTnBiMjVUYm1Gd2MyaHZkQUFBQUFB",
  "QUFBQUJBZ0FFU2dBSFpXeGhjSE5sWkVrQUIzWmxjbk5wYjI1YkFBVmxlSFJ5WVhRQUFsdEpUQUFF",
  "WjJGdFpYUUFGa3hxWVhaaEwybHZMMU5sY21saGJHbDZZV0pzWlR0NGNBQUFBQUFBQUFBQUFBQUFB",
  "WFZ5QUFKYlNVMjZZQ1oyNnJLbEFnQUFlSEFBQUFBQ0FBQUFBd0FBQUFKemNnQWFZMjl0TG5KbGJu",
  "cDVMbUZ5WTJGa1pTNUNiMkZ5WkVkaGJXVUFBQUFBQUFBQUFRSUFDRWtBQkdOdmJITmFBQWRqYjI1",
  "dVpXTjBTUUFFYkdGemRFa0FCVzF2ZG1WelNRQUVjbTkzYzBrQUJuUmhjbWRsZEVrQUJIUjFjbTVi",
  "QUFWalpXeHNjM0VBZmdBQmVIQUFBQUFIQVFBQUFDVUFBQUFDQUFBQUJnQUFBQVFBQUFBQmRYRUFm",
  "Z0FFQUFBQUtnQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFB",
  "QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFB",
  "QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFB",
  "QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQ0FBQUFBUUFBQUFBQUFBQUFB",
  "QUFBQUE9PQAEdGlsZUkAAAIAAAJ4cEwAAAAAAAAO+6jkTGhbH0uyp2iWj6QQkSWO9OUVPjXAQXmq",
  "DvreuY6ZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA3UFMxMgAAAAEAFXNlc3Np",
  "b25fdjFfY29ubmVjdDRfMAAAABQAAAAAAAAAAAAAAAIAAAADAAAAAnyeoQieAxXpr3t+mUUKyHDO",
  "ACXCVal61v3P+nNb3uVc",
].join("");

test("real Java-generated RAB3 fixture", async () => {
  const data = await inspectBackup(Buffer.from(javaFixture, "base64"));
  assert.equal(data.xp, 3835n);
  assert.equal(data.level, 39n);
  assert.equal(data.ledger.total, 1n);
  assert.equal(data.portable.keys.has("session_v1_connect4_0"), true);
});

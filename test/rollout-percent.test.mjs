// The rollout choice: a changed migration a person must apply means the deploy goes out at once, since the old version
// cannot read what it leaves behind; a migration that only adds keeps the caller's gradual rollout.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { rollout } from "../bin/rollout-percent.mjs";

const dir = mkdtempSync(join(tmpdir(), "rollout-"));
test.after(() => rmSync(dir, { recursive: true, force: true }));
const sql = (name, body) => {
  const path = join(dir, name);
  writeFileSync(path, body);
  return path;
};

test("a migration that only adds keeps the gradual rollout", () => {
  const file = sql("0001.sql", "CREATE TABLE a (id TEXT);\nINSERT INTO a VALUES ('x');\n");
  assert.deepEqual(rollout([file]), { percent: "keep", why: [] });
});

test("a migration that updates rows deploys at once, and says why", () => {
  const file = sql("0002.sql", "UPDATE sections SET published = 'x' WHERE id = 'profile';\n");
  const { percent, why } = rollout([file]);
  assert.equal(percent, "0");
  assert.match(why[0], /updates rows/);
});

test("a `-- contract:` line deploys at once even when the rest only adds", () => {
  const file = sql(
    "0003.sql",
    "-- contract: the page reads a new shape\nCREATE TABLE b (id TEXT);\n",
  );
  assert.equal(rollout([file]).percent, "0");
});

test("one hand-only file among several decides, and a file the push removed is ignored", () => {
  const adds = sql("0004.sql", "CREATE TABLE c (id TEXT);\n");
  const drops = sql("0005.sql", "DROP TABLE c;\n");
  assert.equal(rollout([adds, drops, join(dir, "gone.sql")]).percent, "0");
  assert.equal(rollout([adds, join(dir, "gone.sql")]).percent, "keep");
});

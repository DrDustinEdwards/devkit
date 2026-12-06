// The rollout choice: a changed migration a person must apply means the deploy goes out at once, since the old version
// cannot read what it leaves behind; a migration that only adds keeps the caller's gradual rollout.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { choose, rollout } from "../bin/rollout-percent.mjs";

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

// The choice is made against the commit serving now, so a re-run and a push after a skipped deploy still cross the migration.
const LIVE = "a".repeat(40);
const SHA = "b".repeat(40);
const migration = (name, body) => ({ filename: sql(name, body), status: "added" });
const choice = (over) =>
  choose({
    gradual: "10",
    sha: SHA,
    liveSha: async () => LIVE,
    compare: async () => ({ status: "ahead", files: [] }),
    ...over,
  });

test("the caller's percent stands when what changed since the live commit only adds", async () => {
  const files = [migration("0010.sql", "CREATE TABLE d (id TEXT);\n")];
  assert.deepEqual(await choice({ compare: async () => ({ status: "ahead", files }) }), {
    percent: "10",
    why: [],
  });
});

test("a hand-only migration since the live commit deploys at once, even when this push did not change it", async () => {
  const files = [migration("0011.sql", "-- contract: new shape\nUPDATE s SET a = 'x';\n")];
  const { percent, why } = await choice({ compare: async () => ({ status: "ahead", files }) });
  assert.equal(percent, "0");
  assert.match(why[0], /contract/);
});

test("a re-run of the live commit has nothing to cross and keeps the caller's percent", async () => {
  assert.equal((await choice({ liveSha: async () => SHA })).percent, "10");
  assert.equal((await choice({ liveSha: async () => SHA.slice(0, 7) })).percent, "10");
});

test("gradual 0 is left alone and asks nothing", async () => {
  const boom = async () => assert.fail("not asked");
  assert.equal(
    (await choose({ gradual: "0", sha: SHA, liveSha: boom, compare: boom })).percent,
    "0",
  );
});

test("when the live commit, or the changes since it, cannot be read, the deploy goes out at once", async () => {
  for (const over of [
    { liveSha: async () => "" },
    { liveSha: async () => "not-a-sha" },
    { liveSha: async () => Promise.reject(new Error("timeout")) },
    { compare: async () => Promise.reject(new Error("GitHub answered 404")) },
    {
      compare: async () => ({
        status: "ahead",
        files: Array.from({ length: 300 }, () => ({ filename: "a.txt", status: "added" })),
      }),
    },
  ]) {
    const { percent, why } = await choice(over);
    assert.equal(percent, "0");
    assert.equal(why.length, 1);
  }
});

test("a live commit that is not behind this one (a rollback, or a diverged branch) deploys at once", async () => {
  for (const status of ["behind", "diverged"]) {
    assert.equal((await choice({ compare: async () => ({ status, files: [] }) })).percent, "0");
  }
});

test("a migration the compare lists as removed is ignored", async () => {
  const gone = { filename: join(dir, "gone2.sql"), status: "removed" };
  assert.equal(
    (await choice({ compare: async () => ({ status: "ahead", files: [gone] }) })).percent,
    "10",
  );
});

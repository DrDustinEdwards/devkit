// The OSV-Scanner action's pull request mode reports only what the change adds: a finding in the head scan that the
// base scan did not have. The comparison is the awk line in the action itself, run here as written against files.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const text = readFileSync(
  new URL("../.github/actions/osv-scanner/action.yml", import.meta.url),
  "utf8",
);
const compare = text.split("\n").find((line) => line.includes('> "$RUNNER_TEMP/osv-found"'));

/**
 * What the comparison reports, as the lines of osv-found.
 * @param {string} base lines of osv-known, the base scan's ecosystem, package and advisory
 * @param {string} head lines of osv-head.tsv
 */
function added(base, head) {
  const dir = mkdtempSync(join(tmpdir(), "osv-"));
  writeFileSync(join(dir, "osv-known"), base);
  writeFileSync(join(dir, "osv-head.tsv"), head);
  const run = spawnSync("bash", ["-c", compare ?? "exit 99"], {
    env: { ...process.env, RUNNER_TEMP: dir },
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr);
  return readFileSync(join(dir, "osv-found"), "utf8").split("\n").filter(Boolean);
}

const lodash = "npm\tlodash\tGHSA-1\t4.0.0\tpackage-lock.json\tHIGH";

test("the comparison line is found in the action", () => {
  assert.ok(compare, "the awk line that writes osv-found moved");
});

test("a clean base: whatever the head reports is added", () => {
  assert.deepEqual(added("", `${lodash}\n`), [lodash]);
});

test("a hole the base already had is not added; another is", () => {
  const other = "npm\tother\tGHSA-2\t1.0.0\tpackage-lock.json\tLOW";
  assert.deepEqual(added("npm\tlodash\tGHSA-1\n", `${lodash}\n${other}\n`), [other]);
  assert.deepEqual(added("npm\tlodash\tGHSA-1\n", `${lodash}\n`), []);
});

test("a version bump that keeps the same advisory is not new", () => {
  const bumped = "npm\tlodash\tGHSA-1\t4.1.0\tpackage-lock.json\tHIGH";
  assert.deepEqual(added("npm\tlodash\tGHSA-1\n", `${bumped}\n`), []);
});

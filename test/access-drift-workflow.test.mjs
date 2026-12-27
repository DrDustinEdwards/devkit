// Runs the access drift step as the runner does, with npx faked, to hold what it installs to the caller's lockfile.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parse } from "yaml";

const workflow = parse(
  readFileSync(new URL("../.github/workflows/access-drift.yml", import.meta.url), "utf8"),
);
const script = workflow.jobs.drift.steps.at(-1).run;

/** @param {object} packages the caller's lockfile packages */
function run(packages) {
  const dir = mkdtempSync(join(tmpdir(), "drift-"));
  try {
    writeFileSync(join(dir, "package-lock.json"), JSON.stringify({ packages }));
    writeFileSync(join(dir, "npx"), '#!/bin/sh\necho "$@"\n');
    chmodSync(join(dir, "npx"), 0o755);
    return spawnSync("bash", ["-e", "-c", script], {
      cwd: dir,
      encoding: "utf8",
      env: {
        PATH: `${dir}:${process.env.PATH}`,
        APP: "sample",
        ROSTER_GATED: "true",
        CLOUDFLARE_API_TOKEN: "t",
        CLOUDFLARE_ACCOUNT_ID: "a",
        RUNNER_TEMP: dir,
        GITHUB_STEP_SUMMARY: join(dir, "summary"),
      },
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("the check installs the site-runtime commit the caller's lockfile resolves", () => {
  const sha = "a".repeat(40);
  const done = run({
    "node_modules/@dustinedwards/site-runtime": {
      resolved: `git+ssh://git@github.com/DrDustinEdwards/site-runtime.git#${sha}`,
    },
  });
  assert.equal(done.status, 0, done.stdout);
  assert.ok(done.stdout.includes(`github:DrDustinEdwards/site-runtime#${sha} `), done.stdout);
});

test("a lockfile without site-runtime fails the job and installs nothing", () => {
  const done = run({});
  assert.equal(done.status, 2);
  assert.doesNotMatch(done.stdout, /--package/);
});

// The shared deploy's cf steps (bin/cf-ops.mjs). Readers are held to the shapes the Cloudflare API documents; the flows run
// against a stub `cf` that records its calls, so a gradual rollout is seen to upload, split, apply triggers and record ids,
// and a failed triggers deploy is seen to send the traffic back.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import {
  activeVersions,
  bookmarkOf,
  cf,
  databaseId,
  parseCfJson,
  lastSingleVersion,
  readsProject,
  mostServed,
  secretNames,
  versionIn,
  projectCf,
} from "../bin/cf-ops.mjs";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const list = {
  items: [
    { id: "d3", versions: [{ version_id: A, percentage: 100 }] },
    { id: "d2", versions: [{ version_id: B, percentage: 100 }] },
    { id: "d1", versions: [{ version_id: C, percentage: 100 }] },
  ],
};

test("the active deployment is the first one, and a split reads as its larger share", () => {
  assert.deepEqual(activeVersions(list), [{ id: A, percentage: 100 }]);
  const split = {
    items: [
      {
        versions: [
          { version_id: A, percentage: 10 },
          { version_id: B, percentage: 90 },
        ],
      },
    ],
  };
  assert.equal(mostServed(activeVersions(split)), B);
  assert.deepEqual(activeVersions({ items: [] }), []);
});

test("a rollback with no recorded version returns to the last single-version deployment that is not live", () => {
  assert.equal(lastSingleVersion(list), B);
  const same = {
    items: [
      { versions: [{ version_id: A, percentage: 100 }] },
      { versions: [{ version_id: A, percentage: 100 }] },
    ],
  };
  assert.equal(lastSingleVersion(same), "");
});

test("a banner before the JSON is skipped, and no JSON is refused", () => {
  assert.deepEqual(parseCfJson('note\n[{"name":"X"}]'), [{ name: "X" }]);
  assert.throws(() => parseCfJson("nothing"));
});

test("secret names, the bookmark and the database id come from the documented fields", () => {
  assert.deepEqual(secretNames({ items: [{ name: "A_KEY", type: "secret_text" }] }), ["A_KEY"]);
  assert.equal(bookmarkOf({ bookmark: "0000-abc" }), "0000-abc");
  assert.equal(bookmarkOf({ result: { bookmark: "0000-abc", timestamp: "t" } }), "0000-abc");
  assert.equal(
    databaseId(
      {
        items: [
          { uuid: A, name: "db" },
          { uuid: B, name: "other" },
        ],
      },
      "db",
    ),
    A,
  );
  assert.equal(databaseId({ items: [{ uuid: A, name: "other" }] }, "db"), "");
});

test("a version id is read from the answer's version_id, else from the line that names a version, else not at all", () => {
  assert.equal(versionIn(JSON.stringify({ result: { version_id: A } })), A);
  assert.equal(versionIn(`Uploaded\nWorker Version ID: ${B}\n`), B);
  assert.equal(versionIn(`deployment ${C} done`), "");
});

test("only the commands that build or upload from the project read its config", () => {
  for (const args of [
    ["build"],
    ["deploy"],
    ["workers", "versions", "create"],
    ["workers", "triggers", "deploy"],
  ]) {
    assert.equal(readsProject(args), true, args.join(" "));
  }
  for (const args of [
    ["workers", "deployments", "create"],
    ["workers", "deployments", "list"],
    ["workers", "secrets", "list"],
    ["d1", "list"],
  ]) {
    assert.equal(readsProject(args), false, args.join(" "));
  }
});

test("cf is run in the project for a build and from the temp folder for an API call", () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-cwd-"));
  const bin = join(dir, "cf");
  writeFileSync(
    bin,
    `#!/usr/bin/env node\nrequire("fs").appendFileSync(${JSON.stringify(join(dir, "cwds.log"))}, process.argv[2] + " " + process.cwd() + "\\n");\n`,
  );
  chmodSync(bin, 0o755);
  const temp = mkdtempSync(join(tmpdir(), "cf-temp-"));
  try {
    const env = { PATH: process.env.PATH, CF_CMD: bin, RUNNER_TEMP: temp };
    cf(["build"], env);
    cf(["workers", "secrets", "list"], env);
    const [built, listed] = readFileSync(join(dir, "cwds.log"), "utf8").trim().split("\n");
    assert.equal(realpathSync(built.split(" ")[1]), realpathSync(process.cwd()));
    assert.equal(realpathSync(listed.split(" ")[1]), realpathSync(temp));
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(temp, { recursive: true, force: true });
  }
});

test("cf is the one npm workspaces install above the working directory, unless CF_CMD names another", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "cf-workspace-")));
  const bin = join(root, "node_modules", ".bin", "cf");
  const named = join(root, "named");
  const here = process.cwd();
  try {
    mkdirSync(dirname(bin), { recursive: true });
    mkdirSync(join(root, "apps/web"), { recursive: true });
    for (const [file, says] of [
      [bin, "workspace"],
      [named, "named"],
    ]) {
      writeFileSync(file, `#!/bin/sh\necho ${says}\n`);
      chmodSync(file, 0o755);
    }
    process.chdir(join(root, "apps/web"));
    assert.equal(projectCf(process.cwd()), bin);
    assert.equal(cf(["build"], { PATH: process.env.PATH }).out, "workspace\n");
    assert.equal(cf(["build"], { PATH: process.env.PATH, CF_CMD: named }).out, "named\n");
    // A repository with no cf of its own never takes one from a directory above it.
    mkdirSync(join(root, "other/.git"), { recursive: true });
    assert.equal(projectCf(join(root, "other")), "");
  } finally {
    process.chdir(here);
    rmSync(root, { recursive: true, force: true });
  }
});

/** A stub cf on PATH-free CF_CMD: it logs each call and answers from the files in its directory. */
function stub() {
  const dir = mkdtempSync(join(tmpdir(), "cf-ops-"));
  const bin = join(dir, "cf");
  writeFileSync(
    bin,
    `#!/usr/bin/env node
const fs = require("fs");
const dir = ${JSON.stringify(dir)};
const args = process.argv.slice(2);
fs.appendFileSync(dir + "/calls.log", args.join(" ") + "\\n");
const key = args.slice(0, 3).join(" ");
const fail = fs.existsSync(dir + "/fail-" + args[1] + "-" + args[2]);
if (fail) { console.error("failed"); process.exit(1); }
if (key === "workers deployments list") process.stdout.write(fs.readFileSync(dir + "/deployments.json", "utf8"));
if (key === "workers versions create") process.stdout.write(JSON.stringify({ version_id: ${JSON.stringify(B)} }));
`,
  );
  chmodSync(bin, 0o755);
  writeFileSync(
    join(dir, "deployments.json"),
    JSON.stringify({ items: [{ versions: [{ version_id: A, percentage: 100 }] }] }),
  );
  return dir;
}

function run(dir, command, extra = {}) {
  mkdirSync(join(dir, "work/.cloudflare/output/v1"), { recursive: true });
  const out = join(dir, "output");
  const summary = join(dir, "summary");
  writeFileSync(out, "");
  writeFileSync(summary, "");
  const r = spawnSync("node", [new URL("../bin/cf-ops.mjs", import.meta.url).pathname, command], {
    cwd: join(dir, "work"),
    encoding: "utf8",
    env: {
      PATH: process.env.PATH,
      CF_CMD: join(dir, "cf"),
      WORKER: "site",
      GITHUB_SHA: "abc1234",
      GITHUB_RUN_ATTEMPT: "1",
      GITHUB_OUTPUT: out,
      GITHUB_STEP_SUMMARY: summary,
      RUNNER_TEMP: dir,
      ...extra,
    },
  });
  const calls = readFileSync(join(dir, "calls.log"), "utf8").trim().split("\n");
  return { ...r, calls, output: readFileSync(out, "utf8") };
}

test("gradual-percent 0 deploys the built output and records the version it replaced", () => {
  const dir = stub();
  try {
    const r = run(dir, "deploy", { GRADUAL: "0" });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.calls.includes("deploy --prebuilt --mode production --message abc1234"));
    assert.match(r.output, new RegExp(`previous-version-id=${A}`));
    // cf-force adds --force to the one deploy that must upload over dashboard changes.
    const forced = run(dir, "deploy", { GRADUAL: "0", CF_FORCE: "true" });
    assert.ok(
      forced.calls.includes("deploy --prebuilt --mode production --message abc1234 --force"),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a gradual rollout uploads, splits traffic beside the live version, applies triggers and records the ids", () => {
  const dir = stub();
  try {
    const r = run(dir, "deploy", { GRADUAL: "10" });
    assert.equal(r.status, 0, r.stderr);
    const split = r.calls.find((c) => c.startsWith("workers deployments create"));
    assert.ok(split?.includes(`"version_id":"${B}","percentage":10`), split);
    assert.ok(split?.includes(`"version_id":"${A}","percentage":90`), split);
    assert.ok(r.calls.includes("workers triggers deploy --prebuilt --mode production"));
    assert.match(r.output, new RegExp(`version-id=${B}\\nprevious-version-id=${A}\\nsplit-at=`));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a failed triggers deploy sends all traffic back to the live version and fails", () => {
  const dir = stub();
  try {
    writeFileSync(join(dir, "fail-triggers-deploy"), "");
    const r = run(dir, "deploy", { GRADUAL: "10" });
    assert.equal(r.status, 1);
    const last = r.calls.at(-1);
    assert.ok(
      last.startsWith("workers deployments create") &&
        last.includes(`"version_id":"${A}","percentage":100`),
      last,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a gradual rollout with no live version is refused before anything is uploaded", () => {
  const dir = stub();
  try {
    writeFileSync(join(dir, "deployments.json"), JSON.stringify({ items: [] }));
    const r = run(dir, "deploy", { GRADUAL: "10" });
    assert.equal(r.status, 1);
    assert.ok(!r.calls.some((c) => c.startsWith("workers versions create")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("promote and rollback put one version at 100%", () => {
  const dir = stub();
  try {
    let r = run(dir, "promote", { VERSION_ID: B });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.calls.at(-1).includes(`"version_id":"${B}","percentage":100`));
    r = run(dir, "rollback", { PREVIOUS_VERSION_ID: A });
    assert.ok(r.calls.at(-1).includes(`"version_id":"${A}","percentage":100`));
    assert.ok(r.calls.at(-1).includes("live gate failed for abc1234"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

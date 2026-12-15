// The install step: it copies a missing example and never overwrites a real config, and it cannot wait on input. A stub
// stands in for wrangler and blocks until its stdin ends, as wrangler does when it asks a question; the bin is started
// with an open stdin nobody writes to, like a terminal nobody is watching, and must still exit.

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const BIN = fileURLToPath(new URL("../bin/bootstrap.mjs", import.meta.url));

test("copies a missing example once, passes the arguments to wrangler types, and never waits on stdin", async () => {
  const dir = mkdtempSync(join(tmpdir(), "bootstrap-"));
  try {
    const stub = join(dir, "stub.js");
    writeFileSync(
      stub,
      'require("fs").writeFileSync("args.json", JSON.stringify(process.argv.slice(2)));\nprocess.stdin.on("end", () => process.exit(0));\nprocess.stdin.resume();\n',
    );
    writeFileSync(join(dir, "wrangler.jsonc.example"), "example");
    writeFileSync(join(dir, "wrangler.watchdog.jsonc.example"), "example");
    writeFileSync(join(dir, "wrangler.watchdog.jsonc"), "real");
    const child = spawn(process.execPath, [BIN, "--", "--strict-vars=false"], {
      cwd: dir,
      env: { ...process.env, WRANGLER_ENTRY: stub },
      stdio: ["pipe", "ignore", "inherit"],
    });
    const code = await new Promise((done) => {
      const timer = setTimeout(() => (child.kill("SIGKILL"), done("waited on stdin")), 10_000);
      child.on("exit", (c) => (clearTimeout(timer), done(c)));
    });
    assert.equal(code, 0);
    assert.equal(readFileSync(join(dir, "wrangler.jsonc"), "utf8"), "example");
    assert.equal(readFileSync(join(dir, "wrangler.watchdog.jsonc"), "utf8"), "real");
    assert.deepEqual(JSON.parse(readFileSync(join(dir, "args.json"), "utf8")), [
      "types",
      "--strict-vars=false",
    ]);

    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({
        scripts: {
          typecheck: "wrangler types && tsc",
          postinstall: "devkit-bootstrap",
        },
      }),
    );
    const check = spawnSync(process.execPath, [BIN, "--check"], {
      cwd: dir,
      encoding: "utf8",
    });
    assert.equal(check.status, 1);
    assert.match(check.stderr, /typecheck runs a bare `wrangler types`/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a cf project runs `cf workers types`, copies no example and never waits on stdin", async () => {
  const dir = mkdtempSync(join(tmpdir(), "bootstrap-cf-"));
  try {
    const stub = join(dir, "stub.js");
    writeFileSync(
      stub,
      'require("fs").writeFileSync("args.json", JSON.stringify(process.argv.slice(2)));\nprocess.stdin.on("end", () => process.exit(0));\nprocess.stdin.resume();\n',
    );
    writeFileSync(join(dir, "cloudflare.config.ts"), "export default {};");
    writeFileSync(join(dir, "wrangler.jsonc.example"), "example");
    // A script written for wrangler types (`-- --strict-vars=false`) still installs: cf has no such flag.
    const child = spawn(process.execPath, [BIN, "--types-only", "--", "--strict-vars=false"], {
      cwd: dir,
      env: { ...process.env, CF_ENTRY: stub },
      stdio: ["pipe", "ignore", "inherit"],
    });
    const code = await new Promise((done) => {
      const timer = setTimeout(() => (child.kill("SIGKILL"), done("waited on stdin")), 10_000);
      child.on("exit", (c) => (clearTimeout(timer), done(c)));
    });
    assert.equal(code, 0);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, "args.json"), "utf8")), [
      "workers",
      "types",
    ]);
    assert.equal(existsSync(join(dir, "wrangler.jsonc")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a cloudflare.config.ts without cf installed leaves the install on wrangler", () => {
  const dir = mkdtempSync(join(tmpdir(), "bootstrap-staged-"));
  try {
    const stub = join(dir, "stub.js");
    writeFileSync(
      stub,
      'require("fs").writeFileSync("args.json", JSON.stringify(process.argv.slice(2)));\n',
    );
    writeFileSync(join(dir, "cloudflare.config.ts"), "export default {};");
    writeFileSync(join(dir, "wrangler.jsonc.example"), "example");
    const run = spawnSync(process.execPath, [BIN], {
      cwd: dir,
      env: { ...process.env, WRANGLER_ENTRY: stub, CF_ENTRY: "" },
      encoding: "utf8",
    });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(readFileSync(join(dir, "wrangler.jsonc"), "utf8"), "example");
    assert.deepEqual(JSON.parse(readFileSync(join(dir, "args.json"), "utf8")), ["types"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---- the rest of the contract: pure helpers, entry resolution, exit codes, output, and the argument split ----

const { missingConfigs, bareTypes } = await import("../bin/bootstrap.mjs");

const STUB = [
  'const fs = require("fs");',
  'fs.writeFileSync("args.json", JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), stdin: fs.fstatSync(0).isCharacterDevice() ? "device" : "pipe" }));',
  'process.stdout.write("stub-out");',
  'process.stderr.write("stub-err");',
  "process.exit(Number(process.env.STUB_EXIT ?? 0));",
  "",
].join("\n");

/** Runs the bin in a scratch dir; `setup(dir)` lays the files out. Returns the result and what the stub saw. */
function run(argv, { env = {}, setup = () => {}, entry = "WRANGLER_ENTRY" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "bootstrap-run-"));
  try {
    const stub = join(dir, "stub.js");
    writeFileSync(stub, STUB);
    setup(dir);
    const result = spawnSync(process.execPath, [BIN, ...argv], {
      cwd: dir,
      env: { ...process.env, [entry]: stub, ...env },
      encoding: "utf8",
    });
    const seen = existsSync(join(dir, "args.json"))
      ? JSON.parse(readFileSync(join(dir, "args.json"), "utf8"))
      : null;
    return {
      result,
      seen,
      files: readdirSync(dir),
      inDir: seen ? realpathSync(seen.cwd) === realpathSync(dir) : false,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("missingConfigs lists each example whose real file is absent, in directory order", () => {
  const dir = mkdtempSync(join(tmpdir(), "bootstrap-missing-"));
  try {
    for (const n of [
      "wrangler.jsonc.example",
      "wrangler.watchdog.jsonc.example",
      "wrangler.watchdog.jsonc",
      "wrangler-2_x.jsonc.example",
      "xwrangler.jsonc.example",
      "wrangler.jsonc.example.bak",
      "wrangler!.jsonc.example",
      "other.jsonc.example",
    ])
      writeFileSync(join(dir, n), "");
    assert.deepEqual(missingConfigs(dir), [
      ["wrangler-2_x.jsonc.example", "wrangler-2_x.jsonc"],
      ["wrangler.jsonc.example", "wrangler.jsonc"],
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("bareTypes finds a script that runs `wrangler types` at a command boundary, and nothing else", () => {
  assert.deepEqual(
    bareTypes({
      a: "wrangler types",
      b: "tsc && wrangler types --strict-vars=false",
      c: "x;wrangler types",
      d: "x | wrangler types",
      e: "x & wrangler types",
      f: "echo wrangler typesetting",
      g: "xwrangler types",
      h: "wrangler deploy",
      i: "devkit-bootstrap --types-only",
    }),
    [
      ["a", "wrangler types"],
      ["b", "tsc && wrangler types --strict-vars=false"],
      ["c", "x;wrangler types"],
      ["d", "x | wrangler types"],
      ["e", "x & wrangler types"],
    ],
  );
  assert.deepEqual(bareTypes(undefined), []);
});

test("--check passes a clean package.json and names each offending script, with the fix", () => {
  const setup = (body) => (dir) => writeFileSync(join(dir, "package.json"), JSON.stringify(body));
  const clean = run(["--check"], {
    setup: setup({ scripts: { typecheck: "devkit-bootstrap --types-only && tsc" } }),
  });
  assert.equal(clean.result.status, 0);
  assert.equal(clean.result.stderr, "");
  assert.equal(run(["--check"], { setup: setup({}) }).result.status, 0);
  const bad = run(["--check"], {
    setup: setup({ scripts: { a: "wrangler types", b: "wrangler types && tsc", ok: "tsc" } }),
  });
  assert.equal(bad.result.status, 1);
  assert.equal(
    bad.result.stderr,
    "devkit-bootstrap: a runs a bare `wrangler types` (wrangler types), which waits on a hidden prompt. Use devkit-bootstrap --types-only.\n" +
      "devkit-bootstrap: b runs a bare `wrangler types` (wrangler types && tsc), which waits on a hidden prompt. Use devkit-bootstrap --types-only.\n",
  );
  assert.equal(bad.seen, null);
});

test("an argument after -- is never one of the bin's own flags", () => {
  const setup = (dir) => {
    writeFileSync(join(dir, "package.json"), JSON.stringify({ scripts: { a: "wrangler types" } }));
    writeFileSync(join(dir, "wrangler.jsonc.example"), "example");
  };
  const out = run(["--", "--check", "--types-only"], { setup });
  assert.equal(out.result.status, 0, out.result.stderr);
  assert.deepEqual(out.seen.argv, ["types", "--check", "--types-only"]);
  assert.match(out.result.stdout, /created wrangler\.jsonc from wrangler\.jsonc\.example/);
});

test("wrangler types gets the bin's arguments only after --, and runs in the project with no stdin", () => {
  const none = run(["--types-only"], {
    setup: (dir) => writeFileSync(join(dir, "wrangler.jsonc.example"), "e"),
  });
  assert.deepEqual(none.seen.argv, ["types"]);
  assert.equal(none.seen.stdin, "device");
  const some = run(["--types-only", "--", "--x", "--y=1"], {});
  assert.deepEqual(some.seen.argv, ["types", "--x", "--y=1"]);
  assert.equal(some.inDir, true);
  assert.equal(some.result.stdout, "stub-out");
  assert.equal(some.result.stderr, "stub-err");
});

test("--types-only copies no example, and the copy announces itself", () => {
  const setup = (dir) => writeFileSync(join(dir, "wrangler.jsonc.example"), "example");
  const only = run(["--types-only"], { setup });
  assert.doesNotMatch(only.result.stdout, /created/);
  assert.equal(only.files.includes("wrangler.jsonc"), false);
  const full = run([], { setup });
  assert.equal(full.files.includes("wrangler.jsonc"), true);
  assert.match(
    full.result.stdout,
    /^devkit-bootstrap: created wrangler\.jsonc from wrangler\.jsonc\.example\. Fill in its placeholders before deploying or running against real resources\.\n/,
  );
});

test("wrangler's exit status is the install's, and a killed wrangler fails it", () => {
  assert.equal(run([], { env: { STUB_EXIT: "3" } }).result.status, 3);
  assert.equal(run([], { env: { STUB_EXIT: "0" } }).result.status, 0);
  const dir = mkdtempSync(join(tmpdir(), "bootstrap-kill-"));
  try {
    const stub = join(dir, "stub.js");
    writeFileSync(stub, 'process.kill(process.pid, "SIGTERM");\n');
    const killed = spawnSync(process.execPath, [BIN], {
      cwd: dir,
      env: { ...process.env, WRANGLER_ENTRY: stub },
    });
    assert.equal(killed.status, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a copy that fails for any reason but the file existing fails the install", () => {
  const out = run([], {
    setup: (dir) => mkdirSync(join(dir, "wrangler.jsonc.example")),
  });
  assert.notEqual(out.result.status, 0);
  assert.equal(out.seen, null);
});

test("cf passes its own exit status, output and arguments, and drops only --strict-vars", () => {
  const setup = (dir) => writeFileSync(join(dir, "cloudflare.config.ts"), "export default {};");
  const out = run(["--types-only", "--", "--strict-vars=false", "--keep", "--strict-vars"], {
    entry: "CF_ENTRY",
    setup,
    env: { STUB_EXIT: "4" },
  });
  assert.equal(out.result.status, 4);
  assert.deepEqual(out.seen.argv, ["workers", "types", "--keep"]);
  assert.equal(out.seen.stdin, "device");
  assert.equal(out.result.stdout, "stub-out");
  assert.equal(out.result.stderr, "stub-err");
  assert.deepEqual(run([], { entry: "CF_ENTRY", setup }).seen.argv, ["workers", "types"]);
});

test("the entries are found through each package's bin field, string or object, when no stub is set", () => {
  const lay = (dir, name, pkg, file) => {
    mkdirSync(join(dir, "node_modules", name, "bin"), { recursive: true });
    writeFileSync(join(dir, "node_modules", name, "package.json"), JSON.stringify(pkg));
    writeFileSync(join(dir, "node_modules", name, file), STUB);
  };
  const env = { WRANGLER_ENTRY: "", CF_ENTRY: "" };
  // wrangler, object bin
  let out = run(["--types-only"], {
    env,
    setup: (d) =>
      lay(
        d,
        "wrangler",
        { name: "wrangler", version: "1.0.0", bin: { wrangler: "bin/w.js" } },
        "bin/w.js",
      ),
  });
  assert.deepEqual(out.seen.argv, ["types"]);
  // wrangler, string bin
  out = run(["--types-only"], {
    env,
    setup: (d) =>
      lay(d, "wrangler", { name: "wrangler", version: "1.0.0", bin: "bin/w.js" }, "bin/w.js"),
  });
  assert.deepEqual(out.seen.argv, ["types"]);
  // cf, object bin and string bin; the installed cf moves the install off wrangler
  for (const bin of [{ cf: "bin/c.js" }, "bin/c.js"]) {
    out = run(["--types-only"], {
      env,
      setup: (d) => {
        writeFileSync(join(d, "cloudflare.config.ts"), "export default {};");
        lay(d, "cf", { name: "cf", version: "1.0.0", bin }, "bin/c.js");
      },
    });
    assert.deepEqual(out.seen.argv, ["workers", "types"]);
  }
});

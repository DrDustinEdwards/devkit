#!/usr/bin/env node
// The install step every Worker repository runs as its postinstall: copy each wrangler*.jsonc.example at the root to its
// real name once, never overwriting (a real config carrying live ids survives any number of reinstalls), then run
// `wrangler types`. Since wrangler 4.135.0, `wrangler types` on a terminal asks whether to update Cloudflare skills, and
// npm hides a lifecycle script's output, so the question is invisible and the install waits forever. Wrangler has no
// switch for it; it skips the prompt when stdin is not a terminal. So node starts wrangler directly with stdin detached,
// which behaves the same under cmd.exe, PowerShell and Linux CI.
//
//   devkit-bootstrap                         copy the examples, then wrangler types
//   devkit-bootstrap -- --strict-vars=false  arguments after -- go to wrangler types
//   devkit-bootstrap --types-only            wrangler types alone (a typecheck script)
//   devkit-bootstrap --check                 fail if a package.json script runs a bare `wrangler types`, which hangs
//
// A cf project (a cloudflare.config.ts at the root and cf installed) has no example to copy and no wrangler: `devkit-bootstrap` and
// `--types-only` run `cf workers types` (dropping a wrangler-only `--strict-vars`), which writes .cloudflare/types/index.d.ts offline, with stdin detached too.
// A cloudflare.config.ts without cf installed is a config staged ahead of the move, so the install stays on wrangler.
//
// WRANGLER_ENTRY and CF_ENTRY stand a stub in for wrangler and cf (the tests).

import { spawnSync } from "node:child_process";
import { constants, copyFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { isMain } from "../node/index.mjs";

/** The examples at `root` whose real file is missing, as [example, target]. */
export function missingConfigs(/** @type {string} */ root) {
  const names = readdirSync(root);
  return names
    .filter(
      (n) =>
        /^wrangler[\w.-]*\.jsonc\.example$/.test(n) &&
        !names.includes(n.slice(0, -".example".length)),
    )
    .map((n) => [n, n.slice(0, -".example".length)]);
}

/** The package.json scripts that run a bare `wrangler types`, as [name, command]. */
export function bareTypes(/** @type {Record<string, string>} */ scripts) {
  return Object.entries(scripts ?? {}).filter(([, command]) =>
    /(^|[\s&|;])wrangler types\b/.test(String(command)),
  );
}

function wranglerEntry(/** @type {string} */ root) {
  if (process.env.WRANGLER_ENTRY) return process.env.WRANGLER_ENTRY;
  // wrangler's "exports" hides bin/, so it is found through package.json's bin field.
  const pkgPath = createRequire(join(root, "package.json")).resolve("wrangler/package.json");
  const { bin } = JSON.parse(readFileSync(pkgPath, "utf8"));
  return join(dirname(pkgPath), typeof bin === "string" ? bin : bin.wrangler);
}

/** The cf CLI's entry script, found through its package.json bin like wrangler's. */
function cfEntry(/** @type {string} */ root) {
  if (process.env.CF_ENTRY) return process.env.CF_ENTRY;
  const pkgPath = createRequire(join(root, "package.json")).resolve("cf/package.json");
  const { bin } = JSON.parse(readFileSync(pkgPath, "utf8"));
  return join(dirname(pkgPath), typeof bin === "string" ? bin : bin.cf);
}

/** Whether the project has installed cf: the config file alone does not move it off wrangler. */
function hasCf(/** @type {string} */ root) {
  if (process.env.CF_ENTRY) return true;
  try {
    createRequire(join(root, "package.json")).resolve("cf/package.json");
    return true;
  } catch {
    return false;
  }
}

function main() {
  const root = process.cwd();
  const argv = process.argv.slice(2);
  const dash = argv.indexOf("--");
  const own = dash >= 0 ? argv.slice(0, dash) : argv;

  if (own.includes("--check")) {
    const bare = bareTypes(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).scripts);
    for (const [name, command] of bare)
      console.error(
        `devkit-bootstrap: ${name} runs a bare \`wrangler types\` (${command}), which waits on a hidden prompt. Use devkit-bootstrap --types-only.`,
      );
    process.exit(bare.length ? 1 : 0);
  }

  if (existsSync(join(root, "cloudflare.config.ts")) && hasCf(root)) {
    const types = spawnSync(
      process.execPath,
      [
        cfEntry(root),
        "workers",
        "types",
        // cf has no `--strict-vars`: its text bindings are typed in cloudflare.config.ts (`bindings.text<string>`).
        ...(dash >= 0 ? argv.slice(dash + 1) : []).filter((a) => !a.startsWith("--strict-vars")),
      ],
      { cwd: root, stdio: ["ignore", "inherit", "inherit"] },
    );
    if (types.error) throw types.error;
    process.exit(types.status ?? 1);
  }

  if (!own.includes("--types-only")) {
    for (const [example, target] of missingConfigs(root)) {
      try {
        copyFileSync(join(root, example), join(root, target), constants.COPYFILE_EXCL);
        console.log(
          `devkit-bootstrap: created ${target} from ${example}. Fill in its placeholders before deploying or running against real resources.`,
        );
      } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code !== "EEXIST") throw error;
      }
    }
  }

  const result = spawnSync(
    process.execPath,
    [wranglerEntry(root), "types", ...(dash >= 0 ? argv.slice(dash + 1) : [])],
    { cwd: root, stdio: ["ignore", "inherit", "inherit"] },
  );
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}

if (isMain(import.meta.url)) main();

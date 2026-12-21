// devkit's mutation run: one Stryker run per module, each against the test files that carry its name. The whole suite costs about 11
// CPU-seconds a mutant (worker-deploy's polls) and the modules hold over 6,000 mutants, hours on a runner; a module's
// own tests take under 2 s. Each module fails its run below its bar (thresholds.break).
//
//   node stryker.config.mjs                                                every module, as code-map-self.yml runs it
//   MODULE=shared npx --package @stryker-mutator/core@10.1.1 --package typescript@5.9.3 stryker run   one
//
// Not here: bin/no-bloat, whose tests spawn git and take 14 s a run, so its 3,790 mutants would take about four hours against
// the job's 90 minutes; scripts/strip-pr-footer.mjs and scripts/inline-rollback-guard.mjs, whose tests hold the workflows' inlined
// copies to the files byte for byte, which an instrumented copy never is, and scripts/code-map.mjs, two of whose coverage
// tests fail on the instrumented copy before any mutant runs.

import { spawnSync } from "node:child_process";
import { isMain } from "./node/is-main.mjs";

/**
 * Each module's bar, in percent: the score it reached, rounded down, so a module only climbs.
 * @type {Readonly<Record<string, number>>}
 */
export const BARS = {
  "bin/bootstrap": 91,
  "bin/check-trailers": 70,
  "bin/conformance": 51,
  "bin/shared": 67,
  "bin/live": 39,
  "bin/mutation-report": 84,
  "bin/route-weight": 71,
  "scripts/check-callers": 54,
  "scripts/rollback-guard": 70,
};

const module = process.env.MODULE?.includes("/")
  ? process.env.MODULE
  : `bin/${process.env.MODULE ?? "shared"}`;
const name = module.split("/")[1];
if (!(module in BARS))
  throw new Error(`MODULE=${process.env.MODULE} is none of ${Object.keys(BARS).join(", ")}`);

export default {
  testRunner: "command",
  commandRunner: { command: `node --test test/${name}*.test.mjs` },
  // A module that grew into a folder (bin/shared/) is judged on its parts, each against the tests that name it.
  mutate: [`${module}.mjs`, `${module}/*.mjs`],
  coverageAnalysis: "off",
  reporters: ["json", "clear-text"],
  jsonReporter: { fileName: `reports/mutation/${name}.json` },
  thresholds: { high: 100, low: BARS[module], break: BARS[module] },
};

if (isMain(import.meta.url)) {
  for (const each of Object.keys(BARS)) {
    const run = spawnSync(
      "npx",
      [
        "--yes",
        "--package",
        "@stryker-mutator/core@10.1.1",
        // Stryker reads TypeScript's compiler API from the package set it runs in, and finds none without this.
        "--package",
        "typescript@5.9.3",
        "stryker",
        "run",
      ],
      { stdio: "inherit", env: { ...process.env, MODULE: each } },
    );
    if (run.status !== 0) process.exitCode = 1;
  }
}

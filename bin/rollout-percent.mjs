#!/usr/bin/env node
// Whether a deploy may be rolled out gradually. A version serving its share of traffic beside the old one only works when the
// old one can still read what the database holds. A migration that a person must apply by hand (it updates or deletes rows,
// drops a column, or says `-- contract:`) is the case where it cannot: the old version answers every request it receives with
// an error until the new one takes all traffic. So when a changed migration is hand-only, the deploy goes out at once.
//
//   devkit-rollout-percent <migration.sql>...      prints `0` when any file is hand-only, otherwise `keep`
//
// Files that cannot be read are ignored: a migration deleted by the commit has nothing to apply.
import { existsSync, readFileSync } from "node:fs";

import { handOnly } from "./migration-scan.mjs";
import { isMain } from "../node/index.mjs";

/**
 * @param {string[]} files changed migration paths
 * @returns {{ percent: "0" | "keep", why: string[] }}
 */
export function rollout(files) {
  /** @type {string[]} */
  const why = [];
  for (const file of files) {
    if (!existsSync(file)) continue;
    const found = handOnly(readFileSync(file, "utf8"));
    if (found.length) why.push(`${file} ${found.join(" and ")}`);
  }
  return { percent: why.length ? "0" : "keep", why };
}

if (isMain(import.meta.url)) {
  const { percent, why } = rollout(process.argv.slice(2));
  for (const line of why) console.error(line);
  process.stdout.write(percent);
}

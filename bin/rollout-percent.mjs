#!/usr/bin/env node
// Whether a deploy may be rolled out gradually. A version serving its share of traffic beside the old one only works when the
// old one can still read what the database holds. A migration that a person must apply by hand (it updates or deletes rows,
// drops a column, or says `-- contract:`) is the case where it cannot: the old version answers every request it receives with
// an error until the new one takes all traffic. So when a changed migration is hand-only, the deploy goes out at once.
//
//   devkit-rollout-percent <migration.sql>...   prints `0` when any file is hand-only, otherwise `keep`
//   devkit-rollout-percent --live               the deploy's own choice (see `choose`): prints the percent to deploy with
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

// The compare API lists at most 300 files; a list that long may be cut, so it cannot show every migration.
const COMPARE_FILE_LIMIT = 300;

/**
 * The percent to deploy with. The migrations that matter are the ones between what is serving now and this commit, not the
 * ones in this push: a re-run of a deploy, or a push after a deploy that failed or was skipped, still has the earlier
 * migration to cross. What is serving is the commit the live /health reports. Whenever that cannot be established, or
 * the live commit is not an ancestor of this one, the deploy goes out at once: that is always safe, only slower to verify.
 * @param {{
 *   gradual: string,
 *   sha: string,
 *   liveSha: () => Promise<string>,
 *   compare: (live: string) => Promise<{ status: string, files: { filename: string, status: string }[] }>,
 *   readable?: (files: string[]) => { percent: "0" | "keep", why: string[] },
 * }} input `gradual` is the caller's gradual-percent
 * @returns {Promise<{ percent: string, why: string[] }>}
 */
export async function choose({ gradual, sha, liveSha, compare, readable = rollout }) {
  if (gradual === "0") return { percent: "0", why: [] };
  /** @param {string} reason */
  const atOnce = (reason) => ({ percent: "0", why: [reason] });
  let live;
  try {
    live = await liveSha();
  } catch (error) {
    return atOnce(
      `the live commit could not be read (${error instanceof Error ? error.message : error})`,
    );
  }
  if (!/^[0-9a-f]{7,40}$/i.test(live))
    return atOnce(`the live /health reports '${live}', not a commit`);
  if (sha.toLowerCase().startsWith(live.toLowerCase())) return { percent: gradual, why: [] };
  let compared;
  try {
    compared = await compare(live);
  } catch (error) {
    return atOnce(
      `the changes since the live commit ${live} could not be read (${error instanceof Error ? error.message : error})`,
    );
  }
  if (compared.status !== "ahead")
    return atOnce(
      `the live commit ${live} is ${compared.status} relative to this one, not behind it`,
    );
  if (compared.files.length >= COMPARE_FILE_LIMIT)
    return atOnce(
      `${compared.files.length} files changed since the live commit ${live}, more than GitHub lists`,
    );
  const { percent, why } = readable(
    compared.files
      .filter((f) => f.filename.endsWith(".sql") && f.status !== "removed")
      .map((f) => f.filename),
  );
  return percent === "0" ? { percent: "0", why } : { percent: gradual, why: [] };
}

/** The live commit from the health route, and the files GitHub says changed since it. @param {Record<string, string | undefined>} env */
function fromGithub(env) {
  const headers = {
    accept: "application/vnd.github+json",
    authorization: `Bearer ${env.GH_TOKEN}`,
  };
  return {
    liveSha: async () => {
      const res = await fetch(String(env.HEALTH_URL), { signal: AbortSignal.timeout(15_000) });
      const body = /** @type {{ sha?: unknown }} */ (await res.json());
      return typeof body.sha === "string" ? body.sha : "";
    },
    /** @param {string} live */
    compare: async (live) => {
      /** @type {{ filename: string, status: string }[]} */
      const files = [];
      let status = "";
      for (let page = 1; page <= 3; page++) {
        const res = await fetch(
          `https://api.github.com/repos/${env.REPO}/compare/${live}...${env.GITHUB_SHA}?per_page=100&page=${page}`,
          { headers, signal: AbortSignal.timeout(30_000) },
        );
        if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
        const body = await res.json();
        status = body.status;
        files.push(...(body.files ?? []));
        if ((body.files ?? []).length < 100) break;
      }
      return { status, files };
    },
  };
}

if (isMain(import.meta.url)) {
  if (process.argv[2] === "--live") {
    const { liveSha, compare } = fromGithub(process.env);
    const { percent, why } = await choose({
      gradual: process.env.GRADUAL ?? "0",
      sha: process.env.GITHUB_SHA ?? "",
      liveSha,
      compare,
    });
    for (const line of why) console.error(line);
    process.stdout.write(percent);
  } else {
    const { percent, why } = rollout(process.argv.slice(2));
    for (const line of why) console.error(line);
    process.stdout.write(percent);
  }
}

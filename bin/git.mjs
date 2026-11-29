import { execFileSync } from "node:child_process";

/** git's stdout for `args` in `cwd`, paths unquoted; a failure throws with git's stderr. */
export function git(/** @type {string} */ cwd, /** @type {string[]} */ args) {
  return execFileSync("git", ["-c", "core.quotePath=false", ...args], {
    cwd,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

/** The files git tracks under `root`, and with `untracked` also the untracked ones it does not ignore. */
export function trackedFiles(/** @type {string} */ root, { untracked = false } = {}) {
  const more = untracked ? ["--cached", "--others", "--exclude-standard"] : [];
  return [...new Set(git(root, ["ls-files", "-z", ...more]).split("\0"))].filter(Boolean);
}

// Whether a module is the script Node was started with, the guard that lets a bin export its functions for tests and
// still run when invoked.

import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * True when `importMetaUrl` (the caller's `import.meta.url`) is the started script. Both sides go through the native
 * realpath, so a symlink (`node_modules/.bin`), a Windows junction or a drive letter's case cannot make a bin skip its
 * own main and exit 0 having done nothing.
 *
 * @param {string} importMetaUrl
 * @param {string} [entry] the started script, `process.argv[1]` by default
 * @returns {boolean}
 */
export function isMain(importMetaUrl, entry = process.argv[1]) {
  if (!entry) return false;
  const canonical = (/** @type {string} */ file) => {
    const real = realpathSync.native(file);
    return process.platform === "win32" ? real.toLowerCase() : real;
  };
  return canonical(entry) === canonical(fileURLToPath(importMetaUrl));
}

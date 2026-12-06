import { posix } from "node:path";
import { excused, readManifest } from "./core.mjs";

/** @typedef {import("./core.mjs").Config} Config */
/** @typedef {import("./core.mjs").Finding} Finding */
/** @typedef {import("./core.mjs").Tree} Tree */

/** The devkit release this rule fails from; until then each finding is a warning, so the apps can repin first. */
const NODE_FAILS_FROM = "0.75.0";

/** A version file's text as the version it names: whitespace and a leading "v" dropped. @param {string} text */
const versionOf = (text) => text.trim().replace(/^v/, "");

/**
 * An app runs one Node: its `engines.node` equals its `.nvmrc` exactly, and both are an exact version (26.13.1, never 26
 * or ">=26"), so CI (`setup-node` with the .nvmrc), the Worker build and what Renovate reads all name the same Node.
 * An app is a `package.json` with `"private": true` that .shared.json does not mark kind "package"; a library keeps an
 * `engines` range of the Node lines it supports and is not checked (its .nvmrc is only the tooling Node). The root
 * manifest is always judged; a private workspace member only when it declares `engines.node` itself, against the
 * nearest .nvmrc at or above it. A `.node-version` beside the .nvmrc must name the same version.
 * @param {Tree} tree @param {Config} config
 * @returns {Finding[]}
 */
export function checkNode(tree, config) {
  if (excused(config, "waive", "node")) return [];
  /** @type {Finding[]} */
  const found = [];
  const add = (/** @type {string} */ file, /** @type {string} */ message) =>
    found.push({ check: "node", file, failsFrom: NODE_FAILS_FROM, message });
  for (const file of tree.files.filter((f) => posix.basename(f) === "package.json")) {
    const dir = posix.dirname(file);
    if (config.apps?.[dir] === "package") continue;
    const pkg = readManifest(tree, file, found, "node");
    if (pkg.private !== true) continue;
    const declared = pkg.engines?.node;
    if (dir !== "." && declared === undefined) continue;
    let nvmrcDir = dir;
    while (!tree.files.includes(posix.join(nvmrcDir, ".nvmrc")) && nvmrcDir !== ".")
      nvmrcDir = posix.dirname(nvmrcDir);
    const nvmrc = posix.join(nvmrcDir, ".nvmrc");
    if (!tree.files.includes(nvmrc)) {
      add(
        file,
        `${file} is an app (private) with no .nvmrc: add one naming the exact Node, such as 26.13.1`,
      );
      continue;
    }
    const want = versionOf(tree.read(nvmrc));
    if (!/^\d+\.\d+\.\d+$/.test(want)) {
      add(
        nvmrc,
        `${nvmrc} is "${want}": an app pins an exact version (such as 26.13.1), the same as its engines.node`,
      );
      continue;
    }
    if (declared !== want)
      add(
        file,
        `engines.node is ${declared === undefined ? "missing" : `"${declared}"`} but ${nvmrc} is ${want}: an app's engines.node equals its .nvmrc exactly; set it to "${want}" (a library, with no "private": true, keeps a range)`,
      );
    const nodeVersion = posix.join(nvmrcDir, ".node-version");
    if (tree.files.includes(nodeVersion) && versionOf(tree.read(nodeVersion)) !== want)
      add(
        nodeVersion,
        `${nodeVersion} is ${versionOf(tree.read(nodeVersion))} but ${nvmrc} is ${want}: remove it or make it the same`,
      );
  }
  return found;
}

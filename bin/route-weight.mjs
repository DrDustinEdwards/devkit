#!/usr/bin/env node
// The route weight report. Reads a React Router client build's route manifest (build/client/assets/manifest-*.js) and
// reports, per route that renders a page, the gzip bytes of the JS and CSS a first visit downloads: the client entry and
// its imports, then every route from root down to this one with its module, imports and stylesheets, each file counted
// once and gzipped at level 9. Chunks loaded later through import() are not in the manifest and are not counted; nor are
// fonts and images. Two levels (MDN, "Performance budgets"; web.dev, "Performance budgets 101"): a route grown past its
// baseline is always a ::warning:: line, so growth is seen and planned for without blocking work; a route over its budget
// is a ::warning:: too, unless the config sets `enforce`: then a route over its budget is an ::error:: and the run fails
// (exit 1), except a route under one of the `signed_in` prefixes (pages only a signed-in person loads), which still only
// warns. An enforced config with no `budget_bytes` fails, since it would pass anything. A missing build, a manifest naming
// a file the build lacks, or a config that is not JSON fails (exit 1): a report that read nothing must not look like a
// clean one. The table goes to the job summary.
//
// A site that hydrates only the routes that ask (`export const handle = { hydrate: true }`, with devkit's siteScript
// serving /site-<hash>.js to every other page) is read as such when the build has one: a route whose chain declares
// `hydrate: true` weighs as above, and any other route weighs that script and its chain's stylesheets, which is what its
// page downloads. Islands load through import() and are not counted.
//
//   npx devkit-route-weight                     report against .route-weight.json (no file: the report alone)
//   npx devkit-route-weight --client <dir>      another client build (default build/client)
//   npx devkit-route-weight --config <file>     another config
//   npx devkit-route-weight --write-baseline    measure and record each route's total as the config's baseline
//
// The config, every field optional:
//
//   {
//     "linked_css": true,
//     "enforce": true,
//     "budget_bytes": 170000,
//     "signed_in": ["routes/admin", "routes/account"],
//     "routes": { "routes/login": { "budget_bytes": 199100, "reason": "the sign-in widget, already over at the start" } },
//     "growth": { "ratio": 0.05, "bytes": 1024 },
//     "baseline": { "measured_at": "abc1234", "routes": { "routes/home": 118230 } }
//   }
//
// `linked_css` also counts a stylesheet the counted JS names by URL (a root that links app.css through `?url`). A route
// grown past its baseline warns when it grew by more than `growth.ratio` of the baseline and more than `growth.bytes`
// (defaults 0.05 and 1024). `budget_bytes` is the ceiling where a visitor would notice (web.dev's starting point: 170 KB of
// critical-path resources, compressed); `routes` gives one route its own ceiling, which a feature worth the weight may raise
// on purpose, with its `reason` in words (three or more). `signed_in` entries are route id prefixes.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";

import { appendSummary, escapeAnnotation, fail, shortHead } from "./annotate.mjs";
import { readConfig } from "./site-config.mjs";
import { isMain } from "../node/index.mjs";
/**
 * @typedef {{ id: string, parentId?: string, path?: string, module?: string, imports?: string[], css?: string[],
 *   hasDefaultExport?: boolean }} ManifestRoute
 * @typedef {{ entry: { module: string, imports?: string[], css?: string[] }, routes: Record<string, ManifestRoute> }} Manifest
 * @typedef {{ id: string, path: string, js: number, css: number, total: number }} Row
 * @typedef {{ linked_css?: boolean, enforce?: boolean, budget_bytes?: number, growth?: { ratio?: number, bytes?: number },
 *   signed_in?: string[], routes?: Record<string, { budget_bytes: number, reason: string }>,
 *   baseline?: { measured_at?: string, routes?: Record<string, number> } }} Config
 */

/** A route module's `handle = { hydrate: true }`, as the build writes it (`{hydrate:!0}`) or as written. */
const HYDRATE = /[{,]\s*hydrate\s*:\s*(?:!0|true)\s*[,}]/;

/** The manifest object from the text of manifest-*.js (`window.__reactRouterManifest={...};`). */
export function parseManifest(/** @type {string} */ text) {
  return /** @type {Manifest} */ (
    JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1))
  );
}

/**
 * One row per route with a default export (a resource route loads no page; root is in every row), heaviest first.
 * @param {Manifest} manifest
 * @param {(url: string) => Buffer} read the bytes of a file named as the manifest names it ("/assets/x.js")
 * @param {(bytes: Buffer) => number} gzip the compressed size
 * @param {boolean} [linkedCss] also count a stylesheet the counted JS names by URL
 * @param {string} [siteScript] the build's /site-<hash>.js, when it has one: a route whose chain does not declare
 *   `hydrate: true` loads it in place of React
 * @returns {Row[]}
 */
export function routeWeights(manifest, read, gzip, linkedCss = false, siteScript) {
  const bare = (/** @type {string} */ url) => url.replace(/[?#].*$/, "");
  /** @type {Map<string, { bytes: Buffer, gzip: number }>} */
  const files = new Map();
  const file = (/** @type {string} */ url) => {
    if (!files.has(url)) {
      const bytes = read(url);
      files.set(url, { bytes, gzip: gzip(bytes) });
    }
    return /** @type {{ bytes: Buffer, gzip: number }} */ (files.get(url));
  };
  const sum = (/** @type {Set<string>} */ urls) =>
    [...urls].reduce((n, url) => n + file(url).gzip, 0);
  const { entry, routes } = manifest;

  return Object.values(routes)
    .filter((route) => route.hasDefaultExport && route.id !== "root")
    .map((route) => {
      /** @type {ManifestRoute[]} */
      const chain = [];
      for (
        let at = /** @type {ManifestRoute | undefined} */ (route);
        at;
        at = at.parentId ? routes[at.parentId] : undefined
      )
        chain.unshift(at);
      const hydrates =
        !siteScript ||
        chain.some((step) => step.module && HYDRATE.test(file(step.module).bytes.toString("utf8")));
      const js = new Set(
        hydrates ? [entry.module, ...(entry.imports ?? [])] : [/** @type {string} */ (siteScript)],
      );
      // React Router writes a stylesheet that a dynamic import also reaches as `/assets/x.css#`: the same file.
      const css = new Set((entry.css ?? []).map(bare));
      for (const step of chain) {
        if (hydrates && step.module) js.add(step.module);
        if (hydrates) for (const url of step.imports ?? []) js.add(url);
        for (const url of step.css ?? []) css.add(bare(url));
      }
      if (linkedCss)
        for (const url of js)
          for (const m of file(url)
            .bytes.toString("utf8")
            .matchAll(/\/assets\/[\w.-]+\.css/g))
            css.add(m[0]);
      const path = `/${chain
        .map((step) => step.path)
        .filter(Boolean)
        .join("/")}`;
      const [jsBytes, cssBytes] = [sum(js), sum(css)];
      return { id: route.id, path, js: jsBytes, css: cssBytes, total: jsBytes + cssBytes };
    })
    .sort((a, b) => b.total - a.total || a.id.localeCompare(b.id));
}

/**
 * The routes over their budget that fail an enforced run (`errors`), the rest as warnings (growth, and a signed-in route or
 * any route when the run is not enforced over its budget), and each row's baseline total (null when it has none).
 * @param {Row[]} rows
 * @param {Config} config
 */
export function check(rows, config) {
  const { ratio = 0.05, bytes = 1024 } = config.growth ?? {};
  const base = config.baseline?.routes ?? {};
  const own = config.routes ?? {};
  for (const [id, entry] of Object.entries(own))
    if (
      !Number.isFinite(entry?.budget_bytes) ||
      (entry.reason ?? "").trim().split(/\s+/).length < 3
    )
      throw new Error(`routes["${id}"] needs a budget_bytes and a reason of three or more words.`);
  const signedIn = (/** @type {string} */ id) =>
    (config.signed_in ?? []).some((prefix) => id.startsWith(prefix));
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const warnings = [];
  for (const row of rows) {
    const budget = own[row.id]?.budget_bytes ?? config.budget_bytes;
    if (budget !== undefined && row.total > budget) {
      const line = `${row.id} (${row.path}) loads ${row.total} B gzip, over the budget of ${budget} B.`;
      (config.enforce && !signedIn(row.id) ? errors : warnings).push(line);
    }
    const was = base[row.id];
    if (was !== undefined && row.total - was > bytes && row.total - was > was * ratio) {
      warnings.push(
        `${row.id} (${row.path}) loads ${row.total} B gzip, up ${row.total - was} B from the baseline ${was} B.`,
      );
    }
  }
  return {
    errors,
    warnings,
    baselineOf: (/** @type {string} */ id) => (id in base ? base[id] : null),
  };
}

function main() {
  const argv = process.argv.slice(2);
  const opt = (/** @type {string} */ name, /** @type {string} */ fallback) =>
    (argv.includes(name) && argv[argv.indexOf(name) + 1]) || fallback;
  const root = process.cwd();
  const client = resolve(root, opt("--client", join("build", "client")));

  const { config, path: file } = /** @type {{ config: Config, path: string }} */ (
    readConfig(argv, ".route-weight.json", "devkit-route-weight", { optional: true })
  );

  const assets = join(client, "assets");
  const manifestFile = existsSync(assets)
    ? readdirSync(assets).find((name) => /^manifest-[\w-]+\.js$/.test(name))
    : undefined;
  if (!manifestFile)
    return fail("devkit-route-weight", `no manifest-*.js in ${assets}. Build the app first.`);
  const read = (/** @type {string} */ url) => {
    const path = join(client, url.replace(/^\//, ""));
    if (!existsSync(path))
      fail("devkit-route-weight", `the manifest names ${url}, which is not in ${client}.`);
    return readFileSync(path);
  };
  const gzip = (/** @type {Buffer} */ bytes) => gzipSync(bytes, { level: 9 }).length;
  const built = readdirSync(client).find((name) => /^site-[\w-]+\.js$/.test(name));
  const siteScript = built ? `/${built}` : undefined;
  const rows = routeWeights(
    parseManifest(readFileSync(join(assets, manifestFile), "utf8")),
    read,
    gzip,
    config.linked_css,
    siteScript,
  );

  if (argv.includes("--write-baseline")) {
    config.baseline = {
      measured_at: shortHead(root),
      routes: Object.fromEntries(rows.map((row) => [row.id, row.total])),
    };
    writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
    console.log(`devkit-route-weight: wrote the baseline to ${file}`);
    return;
  }

  const all = (/** @type {string} */ ext) => {
    const names = readdirSync(assets).filter((name) => name.endsWith(ext));
    return `${names.length} ${ext.slice(1).toUpperCase()} files ${names.reduce((n, name) => n + gzip(readFileSync(join(assets, name))), 0)} B`;
  };
  let result;
  try {
    result = check(rows, config);
  } catch (error) {
    return fail("devkit-route-weight", `${file}: ${/** @type {Error} */ (error).message}`);
  }
  const { errors, warnings, baselineOf } = result;
  const measuredAt = config.baseline?.measured_at;
  const table = [
    `### Route weight (gzip bytes, first visit${config.budget_bytes !== undefined ? `, budget ${config.budget_bytes} B` : ""}${measuredAt ? `, baseline ${measuredAt}` : ""})`,
    "",
    `Client build: ${all(".js")}, ${all(".css")} gzip.`,
    "",
    "| Route | Path | JS | CSS | Total | Baseline |",
    "|---|---|--:|--:|--:|--:|",
    ...rows.map(
      (r) =>
        `| ${r.id} | ${r.path} | ${r.js} | ${r.css} | ${r.total} | ${baselineOf(r.id) ?? (measuredAt ? "new" : "")} |`,
    ),
    "",
    errors.length + warnings.length
      ? [...errors, ...warnings].map((w) => `- ${w}`).join("\n")
      : "No route is over its budget or grown past its baseline.",
  ].join("\n");
  console.log(table);
  for (const e of errors) console.log(`::error title=Route weight::${escapeAnnotation(e)}`);
  for (const w of warnings) console.log(`::warning title=Route weight::${escapeAnnotation(w)}`);
  appendSummary(table);
  if (config.enforce && config.budget_bytes === undefined) {
    console.log(
      "::error title=Route weight::the config enforces the report but sets no budget_bytes, so it would pass any weight.",
    );
    process.exit(1);
  }
  if (errors.length) process.exit(1);
}

if (isMain(import.meta.url)) main();

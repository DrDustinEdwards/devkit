#!/usr/bin/env node
// THE SHARED DEPLOY'S cf STEPS (worker-deploy.yml, input `cf: true`). Everything the workflow does with wrangler has a cf
// counterpart here, in Node so a test can drive it with a stub `cf` on PATH. cf prints JSON on stdout when it is not a terminal
// (Cloudflare Docs, cf "Read command output"); the readers below take the shapes the Cloudflare API documents for each
// answer and refuse to guess when none is there.
//
//   node bin/cf-ops.mjs deploy        build output -> deployment (gradual-percent 0) or a version beside the live one
//   node bin/cf-ops.mjs promote       VERSION_ID to 100%
//   node bin/cf-ops.mjs rollback      PREVIOUS_VERSION_ID (or the last single-version deployment) to 100%
//   node bin/cf-ops.mjs bookmark DB   the D1 Time Travel bookmark, as JSON
//
// CF_CMD is how cf is run where there is no install: the live gate and the bookmark step use `npx --yes cf@<CF_VERSION>`.
// Without it, the project's own copy runs, the one that built (projectCf).

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** The first JSON value in a command's output, past any banner line. @param {string} text */
export function parseCfJson(text) {
  const at = text.search(/[[{]/);
  if (at === -1) throw new Error("no JSON in the output");
  return JSON.parse(text.slice(at));
}

/** Every object in a JSON value, outermost first. @param {unknown} v @returns {Generator<Record<string, unknown>>} */
function* objects(v) {
  if (Array.isArray(v)) for (const x of v) yield* objects(x);
  else if (v && typeof v === "object") {
    yield /** @type {Record<string, unknown>} */ (v);
    for (const x of Object.values(v)) yield* objects(x);
  }
}

/**
 * The versions of the deployment serving traffic now, from `cf workers deployments list` (the first deployment is the active
 * one). @param {unknown} json @returns {{ id: string, percentage: number }[]}
 */
export function activeVersions(json) {
  for (const o of objects(json)) {
    if (!Array.isArray(o.versions)) continue;
    return o.versions
      .map((v) => ({ id: String(v.version_id ?? v.id ?? ""), percentage: Number(v.percentage) }))
      .filter((v) => UUID.test(v.id) && Number.isFinite(v.percentage));
  }
  return [];
}

/** The version serving the most traffic. @param {{ id: string, percentage: number }[]} versions */
export function mostServed(versions) {
  return [...versions].sort((a, b) => b.percentage - a.percentage)[0]?.id ?? "";
}

/**
 * The last deployment that served one version at 100%, other than the one serving now, from the same list: what a rollback
 * with no recorded previous version returns to. @param {unknown} json
 */
export function lastSingleVersion(json) {
  const deployments = [];
  for (const o of objects(json)) if (Array.isArray(o.versions)) deployments.push(o);
  const live = mostServed(activeVersions(json));
  for (const d of deployments.slice(1)) {
    const v = activeVersions(d);
    if (v.length === 1 && v[0].percentage === 100 && v[0].id !== live) return v[0].id;
  }
  return "";
}

/** The names in `cf workers secrets list`. @param {unknown} json */
export function secretNames(json) {
  return [...objects(json)].map((o) => o.name).filter((n) => typeof n === "string");
}

/** The bookmark in `cf d1 time-travel get-bookmark`. @param {unknown} json */
export function bookmarkOf(json) {
  for (const o of objects(json))
    if (typeof o.bookmark === "string" && o.bookmark) return o.bookmark;
  return "";
}

/** The uuid of the database called `name` in `cf d1 list`. @param {unknown} json @param {string} name */
export function databaseId(json, name) {
  for (const o of objects(json)) {
    const id = String(o.uuid ?? o.id ?? "");
    if (o.name === name && UUID.test(id)) return id;
  }
  return "";
}

/**
 * The version a `cf deploy` or `cf workers versions create` output names: the version_id the answer carries, else the one
 * UUID printed beside the word "version". Nothing else is taken for it. @param {string} text
 */
export function versionIn(text) {
  try {
    for (const o of objects(parseCfJson(text))) {
      const id = String(o.version_id ?? o.versionId ?? "");
      if (UUID.test(id)) return id;
    }
  } catch {
    // Not JSON: fall through to the printed form.
  }
  return text.match(new RegExp(`version[^\\n]{0,40}?(${UUID.source})`, "i"))?.[1] ?? "";
}

/** @param {string} line */
const words = (line) => line.split(/\s+/).filter(Boolean);

/**
 * Whether cf reads the project's cloudflare.config.ts for these arguments: building and shipping the Build Output does, and so does
 * uploading a version or applying triggers. Everything else is an API call by the Worker's name, which must not load the config:
 * the live gate has no install, so cf cannot import "cf/config" there ("Cannot find package 'cf'", the first drill, 2026-12-11).
 * @param {string[]} args
 */
export function readsProject(args) {
  const [a, b, c] = args;
  return (
    a === "build" ||
    a === "deploy" ||
    (a === "workers" && (b === "triggers" || (b === "versions" && c === "create")))
  );
}

/**
 * The project's own cf by absolute path, or "": `node_modules/.bin/cf` in the directory or above it, where npm workspaces
 * install it, and never above the repository (its `.git`), since cf runs with the deploy token. Absolute because commands
 * that read no project run from a temp directory, where `npx` finds nothing.
 * @param {string} from
 * @returns {string}
 */
export function projectCf(from) {
  const bin = join(from, "node_modules", ".bin", "cf");
  if (existsSync(bin)) return bin;
  const up = dirname(from);
  return up === from || existsSync(join(from, ".git")) ? "" : projectCf(up);
}

/**
 * @param {string[]} args cf's arguments
 * @param {NodeJS.ProcessEnv} env
 * @returns {{ ok: boolean, out: string, err: string }}
 */
export function cf(args, env = process.env) {
  const own = env.CF_CMD ? "" : projectCf(process.cwd());
  const [bin, ...lead] = own ? [own] : words(env.CF_CMD || "npx --no-install cf");
  const cwd = readsProject(args) ? process.cwd() : env.RUNNER_TEMP || tmpdir();
  const r = spawnSync(bin, [...lead, ...args], {
    encoding: "utf8",
    env,
    cwd,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.stderr) process.stderr.write(r.stderr);
  return { ok: r.status === 0, out: r.stdout ?? "", err: r.stderr ?? "" };
}

/** @param {string} name @param {string} value @param {NodeJS.ProcessEnv} env */
function output(name, value, env) {
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

/** @param {string} line @param {NodeJS.ProcessEnv} env */
function summary(line, env) {
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${line}\n`);
}

/** @param {string} message @returns {never} */
function refuse(message) {
  console.log(`::error::${message}`);
  process.exit(1);
}

/** The version serving most traffic now, or "" when the Worker has no deployment yet. @param {string} worker @param {NodeJS.ProcessEnv} env */
function liveVersion(worker, env) {
  const r = cf(["workers", "deployments", "list", "--worker", worker], env);
  if (!r.ok) return { id: "", listed: false, json: null };
  const json = parseCfJson(r.out);
  return { id: mostServed(activeVersions(json)), listed: true, json };
}

/** @param {string} worker @param {string} version @param {number} percent @param {string} previous @param {string} message @param {NodeJS.ProcessEnv} env */
function setTraffic(worker, version, percent, previous, message, env) {
  const versions = [{ version_id: version, percentage: percent }];
  if (previous && percent < 100) versions.push({ version_id: previous, percentage: 100 - percent });
  return cf(
    [
      "workers",
      "deployments",
      "create",
      "--worker",
      worker,
      "--body",
      JSON.stringify({
        strategy: "percentage",
        versions,
        annotations: { "workers/message": message },
      }),
    ],
    env,
  );
}

/** Secrets the Worker needs that nobody has to know: a name it lacks is minted and goes up with the code. @param {string} worker @param {string[]} names @param {NodeJS.ProcessEnv} env */
function generatedSecrets(worker, names, env) {
  if (!names.length) return { args: [], file: "" };
  const listed = cf(["workers", "secrets", "list", "--worker", worker], env);
  let have = new Set();
  if (listed.ok) have = new Set(secretNames(parseCfJson(listed.out)));
  else if (!/10007|not found/i.test(listed.err + listed.out)) {
    refuse(`could not list the secrets of ${worker}, so none was minted and nothing was deployed.`);
  }
  /** @type {Record<string, string>} */
  const out = {};
  for (const name of names) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(name))
      refuse(`generated-secrets names ${name}, which is not a secret name.`);
    if (have.has(name)) continue;
    out[name] = randomBytes(32).toString("base64url");
    console.log(`::add-mask::${out[name]}`);
  }
  const minted = Object.keys(out);
  if (!minted.length) return { args: [], file: "" };
  const dir = env.RUNNER_TEMP || ".";
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "generated-secrets.json");
  writeFileSync(file, JSON.stringify(out), { mode: 0o600 });
  summary(`minted and uploaded ${minted.join(" ")} (values not shown)`, env);
  return { args: ["--secrets-file", file], file };
}

/** @param {NodeJS.ProcessEnv} env */
export function deploy(env = process.env) {
  const worker = env.WORKER ?? "";
  const sha = env.GITHUB_SHA ?? "";
  const gradual = Number(env.GRADUAL ?? "0");
  if (!Number.isInteger(gradual) || gradual < 0 || gradual > 99) {
    refuse(`gradual-percent is a whole number from 0 to 99, not ${env.GRADUAL}.`);
  }
  if (!existsSync(".cloudflare/output/v1")) {
    if (!cf(["build", "--mode", "production"], env).ok)
      refuse("cf build failed, so nothing was deployed.");
  }
  const secrets = generatedSecrets(worker, words(env.GENERATED_SECRETS ?? ""), env);
  try {
    const live = liveVersion(worker, env);
    const common = ["--prebuilt", "--mode", "production", "--message", sha, ...secrets.args];
    // cf stops on remote changes made in the dashboard; CF_FORCE (the cf-force input) uploads over them for one run.
    const force = env.CF_FORCE === "true" ? ["--force"] : [];
    if (gradual === 0) {
      const r = cf(["deploy", ...common, ...force], env);
      if (!r.ok) process.exit(1);
      // The version this deploy replaced is where a refusal returns to; a first deploy has none.
      if (live.id) output("previous-version-id", live.id, env);
      summary(`deployed ${sha} as ${worker} in attempt ${env.GITHUB_RUN_ATTEMPT}`, env);
      return;
    }
    if (!live.id) {
      refuse(
        `could not read the live version of ${worker}, so a gradual rollout has nothing to share traffic with. Deploy it once with gradual-percent 0.`,
      );
    }
    const up = cf(["workers", "versions", "create", ...common], env);
    if (!up.ok) process.exit(1);
    const version = versionIn(up.out + "\n" + up.err);
    if (!version)
      refuse("the version uploaded, but cf's output names no version id, so nothing was deployed.");
    // A version a moment old can still be unknown to the API that deploys it (100146), so that one answer is retried.
    let split = setTraffic(worker, version, gradual, live.id, `${sha} at ${gradual}%`, env);
    for (
      let attempt = 1;
      attempt < 6 && !split.ok && /100146/.test(split.err + split.out);
      attempt++
    ) {
      console.log(
        `::warning::Cloudflare does not know version ${version} yet (100146); trying again in 10 seconds (attempt ${attempt} of 6).`,
      );
      spawnSync("sleep", ["10"]);
      split = setTraffic(worker, version, gradual, live.id, `${sha} at ${gradual}%`, env);
    }
    if (!split.ok) process.exit(1);
    output("version-id", version, env);
    output("previous-version-id", live.id, env);
    output("split-at", new Date().toISOString().replace(/\.\d+Z$/, "Z"), env);
    // A version upload leaves routes, custom domains and crons as they were; they apply only through `triggers deploy`.
    if (!cf(["workers", "triggers", "deploy", "--prebuilt", "--mode", "production"], env).ok) {
      console.log(
        `::error::triggers deploy failed after the version went live at ${gradual}%; sending all traffic back to ${live.id}.`,
      );
      setTraffic(worker, live.id, 100, "", `${sha} refused: triggers deploy failed`, env);
      summary(`triggers deploy failed; ${live.id} is back at 100%`, env);
      process.exit(1);
    }
    summary(
      `deployed ${sha} as ${worker} version ${version} to ${gradual}% of traffic, beside ${live.id}, in attempt ${env.GITHUB_RUN_ATTEMPT}.`,
      env,
    );
  } finally {
    if (secrets.file) rmSync(secrets.file, { force: true });
  }
}

/** @param {NodeJS.ProcessEnv} env */
export function promote(env = process.env) {
  const r = setTraffic(
    env.WORKER ?? "",
    env.VERSION_ID ?? "",
    100,
    "",
    `${env.GITHUB_SHA} passed the live gate`,
    env,
  );
  if (!r.ok) process.exit(1);
  summary(`promoted ${env.VERSION_ID} (${env.GITHUB_SHA}) to 100%`, env);
}

/** @param {NodeJS.ProcessEnv} env */
export function rollback(env = process.env) {
  const worker = env.WORKER ?? "";
  let target = env.PREVIOUS_VERSION_ID ?? "";
  if (!target) {
    const r = cf(["workers", "deployments", "list", "--worker", worker], env);
    target = r.ok ? lastSingleVersion(parseCfJson(r.out)) : "";
  }
  if (!target) refuse(`no earlier version of ${worker} to return to, so nothing was rolled back.`);
  const r = setTraffic(worker, target, 100, "", `live gate failed for ${env.GITHUB_SHA}`, env);
  if (!r.ok) process.exit(1);
}

/** @param {string} name @param {NodeJS.ProcessEnv} env */
export function bookmark(name, env = process.env) {
  const listed = cf(["d1", "list", "--name", name], env);
  const id = listed.ok ? databaseId(parseCfJson(listed.out), name) : "";
  if (!id) process.exit(1);
  const got = cf(["d1", "time-travel", "get-bookmark", id], env);
  const mark = got.ok ? bookmarkOf(parseCfJson(got.out)) : "";
  if (!mark) process.exit(1);
  console.log(
    JSON.stringify({
      bookmark: mark,
      restore: `npx cf d1 time-travel restore ${id} --bookmark ${mark}`,
    }),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [command, arg] = process.argv.slice(2);
  if (command === "deploy") deploy();
  else if (command === "promote") promote();
  else if (command === "rollback") rollback();
  else if (command === "bookmark" && arg) bookmark(arg);
  else {
    console.error("usage: cf-ops.mjs deploy | promote | rollback | bookmark <database name>");
    process.exit(2);
  }
}

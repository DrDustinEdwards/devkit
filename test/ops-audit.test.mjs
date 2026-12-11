// The parsing in devkit-ops-audit that a live run would not show going wrong: the health shapes, the status and code pair,
// the backup and drill ages, and the deploy grace.

import assert from "node:assert/strict";
import test from "node:test";

import { parseJsonc } from "../node/index.mjs";
import { bindingFindings, cfBindings, configBindings } from "../bin/ops-audit/bindings.mjs";
import {
  drillFindings,
  explicit404Findings,
  healthFindings,
  maintenanceFindings,
  notFoundFindings,
  shaFindings,
} from "../bin/ops-audit/probes.mjs";

const url = "https://example.com/health";
const read = (body, extra = {}) => ({
  url,
  status: 200,
  contentType: "application/health+json; charset=utf-8",
  cacheControl: "private, no-store",
  robots: "noindex",
  body: JSON.stringify(body),
  ...extra,
});
const good = {
  status: "pass",
  ok: true,
  sha: "0123abc",
  time: "2026-10-30T00:00:00Z",
  backup: { last_ok: "2026-10-29T03:17:00Z", age_hours: 20 },
  checks: [{ name: "db", status: "pass" }],
};
const items = (findings) => findings.map((f) => `${f.severity} ${f.item}`);

test("the new shape is clean; the old shape is an H2 error naming what it lacks", () => {
  assert.deepEqual(healthFindings(read(good)).findings, []);
  const old = healthFindings(read({ ok: true, db: "up", time: good.time, sha: good.sha }));
  assert.deepEqual(items(old.findings), ["error H2"]);
  assert.match(old.findings[0].detail, /status, checks \(the old shape/);
});

test("H1 reads the media type through its parameters and each header; an HTML outage page is not JSON", () => {
  assert.deepEqual(
    healthFindings(read(good, { contentType: "application/json;charset=UTF-8" })).findings,
    [],
  );
  const page = healthFindings({
    url,
    status: 404,
    contentType: "text/html",
    cacheControl: "public, max-age=0",
    robots: "",
    body: "<!doctype html>",
  });
  assert.deepEqual(items(page.findings), ["error H1"]);
  assert.match(page.findings[0].detail, /answers 404.*text\/html.*no-store.*noindex.*not JSON/);
});

test("H3: 503 is for fail only, and fail is never 2xx", () => {
  assert.deepEqual(
    healthFindings(read({ ...good, status: "fail", ok: false }, { status: 503 })).findings,
    [],
  );
  assert.deepEqual(
    items(healthFindings(read({ ...good, status: "warn" }, { status: 503 })).findings),
    ["error H3"],
  );
  assert.deepEqual(items(healthFindings(read({ ...good, status: "fail", ok: false })).findings), [
    "error H3",
  ]);
});

test("B1 warns on a backup warning and fails at 26 hours; C2 warns on a cron check that is not pass", () => {
  assert.deepEqual(
    items(healthFindings(read({ ...good, backup: { age_hours: 25.9, warning: "slow" } })).findings),
    ["warning B1"],
  );
  assert.deepEqual(
    items(healthFindings(read({ ...good, backup: { last_ok: null, age_hours: 26 } })).findings),
    ["error B1"],
  );
  assert.deepEqual(
    items(
      healthFindings(read({ ...good, checks: [{ name: "cron", status: "warn", detail: "late" }] }))
        .findings,
    ),
    ["warning C2"],
  );
});

test("a missing page must be the shared error page's HTML 404, never a redirect or a soft 200", () => {
  const page = (body) =>
    notFoundFindings({
      url,
      status: 404,
      contentType: "text/html; charset=utf-8",
      location: "",
      body,
    });
  assert.deepEqual(
    page(
      '<title>Page not found | Site</title><main id="main" class="cap-error-page site-frame" data-status="404">',
    ),
    [],
  );
  assert.deepEqual(items(page('<main class="px-4"><h1>404</h1></main>')), ["error N6"]);
  assert.deepEqual(items(page("<title> </title><div class=cap-error-page>")), ["error N6"]);
  assert.deepEqual(items(page('<title>x</title><pre class="cap-error-page-stack">')), ["error N6"]);
  assert.deepEqual(items(notFoundFindings({ url, status: 301, contentType: "", location: "/" })), [
    "error N1",
  ]);
  assert.deepEqual(
    items(notFoundFindings({ url, status: 200, contentType: "text/html", location: "" })),
    ["error N1"],
  );
  assert.deepEqual(
    items(notFoundFindings({ url, status: 404, contentType: "application/json", location: "" })),
    ["error N6"],
  );
  assert.deepEqual(
    notFoundFindings({ url, status: 404, contentType: "text/plain", location: "", pages: false }),
    [],
  );
});

test("H4 matches an abbreviated sha, waits 30 minutes for a deploy in flight; R1 needs a success within 8 days", () => {
  const now = Date.parse("2026-10-30T12:00:00Z");
  const head = (minutes) => ({
    sha: "0123abcdef0123abcdef0123abcdef0123abcdef",
    date: new Date(now - minutes * 60_000).toISOString(),
    url: "https://github.com/x",
  });
  assert.deepEqual(shaFindings({ url, liveSha: "0123ABC", head: head(90), now }), []);
  assert.deepEqual(
    shaFindings({ url, liveSha: "fedcba9", head: head(900), liveContainsHead: true, now }),
    [],
  );
  assert.deepEqual(items(shaFindings({ url, liveSha: "fedcba9", head: head(10), now })), [
    "warning H4",
  ]);
  assert.deepEqual(items(shaFindings({ url, liveSha: "fedcba9", head: head(31), now })), [
    "error H4",
  ]);
  const run = (days, conclusion = "success") => ({
    conclusion,
    created_at: new Date(now - days * 86_400_000).toISOString(),
    html_url: "https://github.com/r",
  });
  assert.deepEqual(drillFindings({ url, run: run(7.9), now }), []);
  assert.deepEqual(items(drillFindings({ url, run: run(8.1), now })), ["error R1"]);
  assert.deepEqual(items(drillFindings({ url, run: run(1, "failure"), now })), ["error R1"]);
  assert.deepEqual(items(drillFindings({ url, run: undefined, now })), ["error R1"]);
  assert.deepEqual(
    items(drillFindings({ url, run: { ...run(1), created_at: "not a date" }, now })),
    ["error R1"],
  );
});

test("H5 lists each binding /health does not probe, unless the repository names it with a reason", () => {
  const config = parseJsonc(`{
    // the database
    "d1_databases": [{ "binding": "DB", "database_id": "x" }],
    "r2_buckets": [{ "binding": "BLOG_IMAGES" }, { "binding": "MEDIA" },],
    "kv_namespaces": [{ "binding": "APP_KV" }],
    "durable_objects": { "bindings": [{ "name": "TOOL_CALL_LOG", "class_name": "T" }] },
    "send_email": [{ "name": "EMAIL" }],
    "vars": { "URL": "https://example.com/*not a comment*/" },
  }`);
  const bindings = configBindings(config);
  assert.deepEqual(
    bindings.map((b) => b.name),
    ["DB", "BLOG_IMAGES", "MEDIA", "APP_KV", "TOOL_CALL_LOG", "EMAIL"],
  );
  const checks = ["db", "images", "audio", "kv", "tool-call-log"].map((name) => ({ name }));
  const h5 = (exempt) =>
    bindingFindings({ url, configUrl: "wrangler.jsonc", bindings, checks, exempt });
  assert.match(h5({})[0].detail, /probes MEDIA \(r2\), EMAIL \(send_email\),/);
  assert.deepEqual(
    h5({ unprobed: { EMAIL: "sending one would mail a person" }, checks: { MEDIA: "audio" } }),
    [],
  );
  assert.deepEqual(items(h5({ unprobed: { EMAIL: "" }, checks: { MEDIA: "audio" } })), [
    "error H5",
  ]);
});

test("N2 and M1: /404 answering 200 is an error, and the maintenance page on the home page is a warning", () => {
  const items = (found) => found.map((f) => `${f.severity} ${f.item}`);
  assert.deepEqual(items(explicit404Findings({ url, status: 200 })), ["error N2"]);
  assert.deepEqual(explicit404Findings({ url, status: 404 }), []);
  assert.deepEqual(explicit404Findings({ url, status: 302 }), []);
  assert.deepEqual(items(maintenanceFindings({ url, status: 503, retryAfter: "3600" })), [
    "warning M1",
  ]);
  assert.deepEqual(maintenanceFindings({ url, status: 503 }), []);
  assert.deepEqual(maintenanceFindings({ url, status: 200, retryAfter: "3600" }), []);
});

test("H4 with a commit time that cannot be read is a warning that says so, not NaN minutes", () => {
  const found = shaFindings({
    url,
    liveSha: "fedcba9",
    head: {
      sha: "0123abcdef0123abcdef0123abcdef0123abcdef",
      date: "not a date",
      url: "https://github.com/x",
    },
    now: Date.parse("2026-10-30T12:00:00Z"),
  });
  assert.equal(found.length, 1);
  assert.equal(found[0].severity, "warning");
  assert.match(found[0].detail, /at a time that could not be read/);
  assert.doesNotMatch(found[0].detail, /NaN/);
});

test("H5 names a check in any case: a lone D1 binding is covered by a check named for its kind", () => {
  const bindings = [{ name: "DATABASE", kind: "d1" }];
  const found = bindingFindings({
    url,
    configUrl: "wrangler.jsonc",
    bindings,
    checks: [{ name: "Db" }],
    exempt: {},
  });
  assert.deepEqual(found, []);
  assert.deepEqual(
    bindingFindings({
      url,
      configUrl: "wrangler.jsonc",
      bindings: [
        { name: "BLOG_IMAGES", kind: "r2" },
        { name: "MEDIA", kind: "r2" },
      ],
      checks: [{ name: "Audio" }],
      exempt: { checks: { MEDIA: "audio" } },
    }).map((f) => f.detail.match(/probes ([A-Z_]+)/)?.[1]),
    ["BLOG_IMAGES"],
  );
});

test("H5 reads a cf project's bindings from cloudflare.config.ts, once each, and skips values and the rest", () => {
  const text = `import { bindings, defineConfig, exports } from "cf/config";
export default defineConfig((ctx) => {
  if (ctx.isPreview) return { worker: { env: { DB: bindings.d1({ name: "p", id: "x" }), PREVIEW: bindings.text("1") } } };
  return {
    worker: {
      env: {
        DB: bindings.d1({ name: "site", id: "y" }),
        MEDIA: bindings.r2({ name: "media" }),
        APP_KV: bindings.kv({ id: "z" }),
        ASK_BUDGET: bindings.durableObject({ worker: "site", exportName: "AskBudget" }),
        MAIL: bindings.sendEmail({}),
        JOBS: bindings.queue<Job>({ name: "jobs" }),
        ASSETS: bindings.assets(),
        LIMIT: bindings.rateLimit({ namespace: "1" }),
        ACCESS_AUD: bindings.text("abc"),
        "ODD-NAME": bindings.ai(),
      },
      exports: { AskBudget: exports.durableObject({ storage: "sqlite" }) },
    },
  };
});`;
  assert.deepEqual(cfBindings(text), [
    { name: "DB", kind: "d1" },
    { name: "MEDIA", kind: "r2" },
    { name: "APP_KV", kind: "kv" },
    { name: "ASK_BUDGET", kind: "durable_object" },
    { name: "MAIL", kind: "send_email" },
    { name: "JOBS", kind: "queue" },
    { name: "ODD-NAME", kind: "ai" },
  ]);
});

// devkit-a11y's judging, on measurements a browser would have taken: what each one proves, at which severity, under which
// checklist item, and which pages it picks to scan.

import assert from "node:assert/strict";
import test from "node:test";

import { annotation, judgeSite, pickPages } from "../bin/a11y-judge.mjs";

const style = (outline = "none 0px rgb(0, 0, 0)", bg = "rgba(0, 0, 0, 0)") => ({
  outline,
  shadow: "none",
  bg,
  border: "",
  decoration: "",
  color: "",
});
const stop = (key, sel, extra = {}) => ({
  key,
  sel,
  text: sel,
  same: false,
  focused: style("solid 2px rgb(0, 0, 255)"),
  unfocused: style(),
  covered: null,
  offscreen: false,
  skipTargetsMain: false,
  ...extra,
});
const basics = (extra = {}) => ({
  lang: "en",
  title: "Home",
  h1: 1,
  headings: [
    { level: 1, sel: "h1" },
    { level: 2, sel: "h2" },
  ],
  landmarks: { main: 1, banner: 1, nav: 1, contentinfo: 1 },
  imgNoAlt: [],
  ...extra,
});
const contrast = {
  id: "color-contrast",
  impact: "serious",
  tags: ["wcag2aa", "wcag143"],
  nodes: 2,
  target: ".btn",
};
const region = {
  id: "region",
  impact: "moderate",
  tags: ["best-practice"],
  nodes: 1,
  target: ".tracks",
};

test("each measurement is judged under its checklist item, WCAG as errors and best practice as warnings", () => {
  const clean = {
    url: "https://a.example.com/",
    why: "home",
    basics: basics(),
    axe: { "1440-light": [], "390-dark": [] },
    keyboard: [stop(0, "a.skip", { skipTargetsMain: true }), stop(1, "a.home")],
    reflow: { scrollWidth: 320, clientWidth: 320 },
    clipped: [],
    motion: [{ name: "fade", target: "p", duration: 0, iterations: 1 }],
    forced: { axe: [], keyboard: [stop(0, "a.skip", { skipTargetsMain: true })] },
    zoom: { scrollWidth: 720, clientWidth: 720, navLinks: 0, toggle: "button.menu" },
    escape: [
      { sel: "button.menu", opened: true, closed: true, focusBack: true },
      { sel: "button.share", opened: false },
    ],
  };
  const broken = {
    url: "https://a.example.com/about",
    why: "about",
    basics: basics({
      lang: null,
      h1: 2,
      headings: [
        { level: 1, sel: "h1" },
        { level: 3, sel: "h3.card" },
      ],
      landmarks: { main: 1, banner: 0, nav: 1, contentinfo: 1 },
      imgNoAlt: ["img.logo"],
    }),
    axe: { "1440-light": [contrast, region], "390-dark": [{ ...contrast, nodes: 5 }] },
    keyboard: [
      { body: true },
      stop(1, "a.logo", { covered: { by: "header.sticky", position: "sticky" } }),
      // A button that only changes color when focused shows focus; an input that changes nothing does not.
      stop(2, "button.menu", { focused: style(undefined, "rgb(9, 9, 9)") }),
      stop(3, "input#q", { focused: style() }),
      // Focus inside an iframe: the walk sees the same host element press after press, so it is not judged for focus,
      // and ten presses on it are a trap.
      ...Array.from({ length: 10 }, (_, i) =>
        stop(4 + i, "iframe.turnstile", { focused: style(), same: i > 0 }),
      ),
    ],
    reflow: { scrollWidth: 402, clientWidth: 320, widest: { sel: "a.chip", right: 402 } },
    clipped: [{ sel: "p.clamp", dir: "vertical" }],
    motion: [{ name: "spin", target: "svg", duration: 800, iterations: "infinite" }],
    // In forced colors a rule the normal views passed is new, one they failed is not repeated, and the color rules say
    // nothing (the palette is the reader's); a ring drawn with a background goes, and a stop that already showed nothing
    // is not counted twice.
    forced: {
      axe: [
        region,
        { ...contrast, id: "link-in-text-block" },
        {
          id: "button-name",
          impact: "critical",
          tags: ["wcag2a"],
          nodes: 1,
          target: "button.icon",
        },
      ],
      keyboard: [
        stop(0, "button.menu", { focused: style() }),
        stop(1, "input#q", { focused: style() }),
      ],
    },
    zoom: { scrollWidth: 800, clientWidth: 720, navLinks: 0, toggle: null },
    escape: [
      { sel: "button.menu", opened: true, closed: false },
      { sel: "button.share", opened: true, closed: true, focusBack: false },
    ],
  };
  const findings = judgeSite({
    statement: { url: "https://a.example.com/accessibility", status: 404 },
    pages: [clean, { ...broken, basics: { ...broken.basics, title: "Home" } }],
  });
  assert.deepEqual(
    findings.filter((f) => f.url === clean.url),
    [],
  );
  // Every planted mistake is found, counted by checklist item and severity; the wording is free to change.
  const counts = {};
  for (const f of findings)
    counts[`${f.severity} ${f.item}`] = (counts[`${f.severity} ${f.item}`] ?? 0) + 1;
  assert.equal(findings.length, 22);
  assert.deepEqual(counts, {
    "error L1": 1,
    "warning L1": 1,
    "error L2": 6,
    "error L3": 4,
    "error L4": 3,
    "error S2": 1,
    "warning S2": 4,
    "error S3": 1,
    "error S6": 1,
  });
  assert.match(
    findings.find((f) => /color-contrast/.test(f.detail)).detail,
    /at 1440-light, 390-dark: 5 elements, first `\.btn`/,
  );
  assert.match(findings.find((f) => /no visible focus on /.test(f.detail)).detail, /`input#q`$/);
  assert.match(findings.find((f) => /forced colors on/.test(f.detail)).detail, /`button\.menu`$/);
});

test("a page that redirected is not a duplicate title of its destination", () => {
  const page = (url, landed) => ({
    url,
    landed,
    why: "list",
    status: 200,
    basics: basics({ title: "Sign in" }),
  });
  const findings = judgeSite({
    statement: { url: "https://a.example.com/accessibility", status: 200 },
    pages: [
      page("https://a.example.com/login", "https://a.example.com/login"),
      page("https://a.example.com/my", "https://a.example.com/login"),
    ],
  });
  assert.equal(findings.filter((f) => f.item === "S2" && /title/.test(f.detail)).length, 0);
});

test("pages are picked by type from the sitemap, never an asset", () => {
  const urls = [
    "/",
    "/assets/entry-Bx3k.js",
    "/feed.xml",
    "/site.webmanifest",
    "/about",
    "/writing",
    "/writing/one",
    "/writing/two",
    "/books",
    "/books/a",
    "/old.html",
  ].map((path) => `https://www.a.example.com${path}`);
  assert.deepEqual(pickPages("https://a.example.com", urls, 5), [
    { url: "https://a.example.com/about", why: "about" },
    { url: "https://a.example.com/writing/one", why: "detail" },
    { url: "https://a.example.com/writing", why: "list" },
    { url: "https://a.example.com/books/a", why: "detail" },
    { url: "https://a.example.com/books", why: "list" },
  ]);
});

test("a page whose scan stopped keeps what it measured, and an annotation carries no line break of its own", () => {
  const found = judgeSite({
    statement: { url: "https://a.example.com/accessibility", status: 200 },
    pages: [
      {
        url: "https://a.example.com/",
        why: "home",
        error: "browser closed",
        reflow: { scrollWidth: 400, clientWidth: 320 },
      },
    ],
  });
  assert.deepEqual(
    found.map((f) => `${f.severity} ${f.item}`),
    ["unmeasured L1", "error L3"],
  );
  assert.equal(
    annotation({
      severity: "error",
      item: "L1",
      url: "https://a.example.com/%",
      detail: "x\n::error::y",
    }),
    "::error title=L1::https://a.example.com/%25 x ::error::y",
  );
});

test("--max-pages that is not a whole number exits 2 before any request", async () => {
  const { spawnSync } = await import("node:child_process");
  for (const value of ["abc", "", " ", "-1", "2.5"]) {
    const run = spawnSync(
      process.execPath,
      ["bin/a11y.mjs", "--origin", "https://example.invalid", `--max-pages=${value}`],
      { encoding: "utf8" },
    );
    assert.equal(run.status, 2, `"${value}"`);
    assert.match(run.stderr, /--max-pages must be a whole number/);
  }
});

test("a statement that could not be read is not measured, and one that is missing is an error", () => {
  const severity = (status) =>
    judgeSite({
      statement: { url: "https://a.example.com/accessibility", status },
      pages: [],
    })
      .filter((f) => f.item === "S6")
      .map((f) => f.severity);
  assert.deepEqual(severity(0), ["unmeasured"]);
  assert.deepEqual(severity(429), ["unmeasured"]);
  assert.deepEqual(severity(503), ["unmeasured"]);
  assert.deepEqual(severity(404), ["error"]);
  assert.deepEqual(severity(200), []);
});

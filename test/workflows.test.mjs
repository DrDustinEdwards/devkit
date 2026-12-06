// What every shared workflow keeps, so any repository can call it safely: it runs only when called, every action is
// pinned to a full commit sha (or is one of devkit's own composite actions, read at the caller's pin), every file it
// downloads is checked against its sha256, and no checkout keeps its credentials. The composite actions in
// .github/actions/ are held to the same. Text based; each workflow's own test holds the rest.

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const dir = new URL("../.github/workflows/", import.meta.url);
const shared = readdirSync(dir)
  .filter((name) => name.endsWith(".yml"))
  .map((name) => ({ name, text: readFileSync(new URL(name, dir), "utf8").replace(/\r\n/g, "\n") }))
  .filter(({ text }) => /\non:\n {2}workflow_call:/.test(text));
const actionsDir = new URL("../.github/actions/", import.meta.url);
const actions = readdirSync(actionsDir).map((name) => ({
  name: `${name}/action.yml`,
  text: readFileSync(new URL(`${name}/action.yml`, actionsDir), "utf8").replace(/\r\n/g, "\n"),
}));

/** @param {string} text */
const codeOf = (text) =>
  text
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");

test("each runs only when called", () => {
  assert.ok(shared.length > 0, "no shared workflow found");
  for (const { name, text } of shared) {
    const on = text.slice(text.indexOf("\non:\n") + 1).split(/\n(?=\S)/)[0];
    assert.doesNotMatch(on, /workflow_dispatch|pull_request|push:|schedule:/, name);
  }
});

test("each pins every action to a full commit sha, and no checkout keeps credentials", () => {
  for (const { name, text } of [...shared, ...actions]) {
    const uses = [...codeOf(text).matchAll(/^\s*(?:- )?uses: (\S+)/gm)]
      .map((m) => m[1])
      .filter((ref) => !ref.startsWith("./.devkit/.github/actions/"))
      // release-pr.yml is devkit's own, called only by release-batch.yml, so its local call is devkit's file too.
      .filter(
        (ref) => !(name === "release-pr.yml" && ref === "./.github/workflows/bump-consumers.yml"),
      );
    for (const ref of uses) assert.match(ref, /@[0-9a-f]{40}$/, `${name}: ${ref}`);
    const checkouts = uses.filter((ref) => ref.startsWith("actions/checkout@")).length;
    assert.equal([...codeOf(text).matchAll(/persist-credentials: false/g)].length, checkouts, name);
  }
});

test("each checks every file it downloads against its sha256", () => {
  let downloads = 0;
  for (const { name, text } of [...shared, ...actions]) {
    const code = codeOf(text);
    for (const [, file] of code.matchAll(/\bcurl\b[^\n]*?\s-\w*o (\S+) https:/g)) {
      downloads += 1;
      assert.match(
        code,
        new RegExp(`^\\s*(?:echo ")?[0-9a-f]{64}  ${file.replace(/\./g, "\\.")}\\b`, "m"),
        `${name}: ${file}`,
      );
      assert.match(code, /sha256sum -c -/, `${name}: ${file} has a sum that is never checked`);
    }
  }
  assert.ok(downloads > 0, "no download found: the pattern no longer matches how curl is called");
});

test("each grants the job's token nothing, or contents: read, at the top", () => {
  for (const { name, text } of shared)
    assert.match(text, /\npermissions:(?: \{\}\n|\n {2}contents: read\n\n)/, name);
});

test("pr.yml runs each check after any other check failed, and fails at the end if one did", () => {
  const pr = codeOf(readFileSync(new URL("pr.yml", dir), "utf8"));
  const steps = pr
    .split(/\n(?= {6}- )/)
    .filter((step) => step.includes("uses: ./.devkit/.github/actions/"));
  const ids = [];
  for (const step of steps) {
    const action = /uses: \.\/\.devkit\/\.github\/actions\/([\w-]+)/.exec(step)?.[1];
    const id = /\n {8}id: ([\w-]+)/.exec(step)?.[1];
    if (action === "review") continue;
    assert.match(
      step,
      /if: \$\{\{ !cancelled\(\) && /,
      `${action} runs whatever another check did`,
    );
    if (id) ids.push(id);
  }
  const resultAt = pr.indexOf("- name: Result");
  const result = pr.slice(resultAt, pr.indexOf("\n  review:", resultAt));
  assert.match(result, /if: \$\{\{ !cancelled\(\) \}\}/);
  for (const id of ids) assert.ok(result.includes(`steps.${id}.outcome`), `the result reads ${id}`);
  assert.match(result, /exit 1/);
  const caller = readFileSync(new URL("../examples/pr-caller.yml", import.meta.url), "utf8");
  assert.match(
    caller,
    /\njobs:\n {2}checks:\n/,
    "the job id keeps the required check's name, checks / Repo checks",
  );
  assert.match(caller, /cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/);
});

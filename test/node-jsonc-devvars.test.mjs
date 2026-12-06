import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { parseJsonc, readDevVar } from "@dustinedwards/devkit/node";

test("parseJsonc drops a trailing comma outside strings and leaves one inside a string", () => {
  assert.deepEqual(parseJsonc('{"a": "x,]", "b": [1, 2,], // note\n}'), { a: "x,]", b: [1, 2] });
  assert.deepEqual(parseJsonc('{"a": "q\\",}"}'), { a: 'q",}' });
});

test("readDevVar returns a quoted value without its quotes, even with a trailing comment", (t) => {
  const root = mkdtempSync(join(tmpdir(), "devvars-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(
    join(root, ".dev.vars"),
    'A="abc" # note\nB=\'x # y\'\nC=plain # note\nD="a # b"\n',
  );
  assert.equal(readDevVar("A", { root }), "abc");
  assert.equal(readDevVar("B", { root }), "x # y");
  assert.equal(readDevVar("C", { root }), "plain");
  assert.equal(readDevVar("D", { root }), "a # b");
});

---
"@dustinedwards/devkit": minor
---

`@dustinedwards/devkit/node` exports `parseJsonc(text)`, the JSONC reader ops-audit and no-bloat's Knip config read already used, and `isMain(url, entry?)` now compares the native realpath of both sides (lower-cased on Windows), so a bin started through a junction or with a drive letter in another case still runs. Inside devkit, the checks run git through one helper and list tracked files one way, the jscpd package scan walks folders with `walkFiles`, and devkit's own scripts use `isMain`. The example-caller pin test is gone: CI runs `scripts/check-callers.mjs` on the same files.

---
"@dustinedwards/devkit": patch
---

The cf deploy runs the project's own cf by absolute path. Run from the temporary directory, `npx --no-install cf` found no install, so a deploy with generated secrets stopped before it listed them.

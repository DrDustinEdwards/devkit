---
"@dustinedwards/devkit": patch
---

The live checks read txasm at `https://txasm.org` only: the site moved off its workers.dev address on 2026-12-10, so the `from` line in `live/sites.json` named a host that no longer answers.

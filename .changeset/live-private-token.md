---
"@dustinedwards/devkit": patch
---

The live scoreboard's ops-audit now reads with LIVE_GITHUB_TOKEN. It was handed the workflow's own token, which sees public repositories only, so the private indgamers repository answered 404 and its H4, H5 and R1 marks stayed unmeasured.

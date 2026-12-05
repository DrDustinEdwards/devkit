---
"@dustinedwards/devkit": minor
---

`devkit-ops-audit --path` can be given more than once: H4 judges the live commit against the newest commit touching any of them, so a Worker that deploys from several directories (Foxing's web app and its packages) is no longer called behind a commit that changed only a CLAUDE.md. The daily scoreboard had failed on that for Foxing.

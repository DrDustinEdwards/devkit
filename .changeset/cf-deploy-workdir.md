---
"@dustinedwards/devkit": patch
---

Fix the cf deploy for a project whose working directory is not the repository root: it ran the cf at the repository root, which that project does not have, so `cf build` failed and the weekly cf rollback drill went red from 2026-12-16.

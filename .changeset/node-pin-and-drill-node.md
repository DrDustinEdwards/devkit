---
"@dustinedwards/devkit": minor
---

The Node an app runs is checked, and the shared jobs run on the caller's Node. `devkit-shared` has a new `node` check: an app (`"private": true`, not kind `package` in `.shared.json`) must have `engines.node` equal to its `.nvmrc` exactly, both an exact version (a warning until 0.75.0, an error from it; a library keeps a range and is exempt, `"waive": { "node": "why" }` excuses an app). `restore-drill.yml` and `access-drift.yml` default to the caller's `.nvmrc` (`node-version-file`, then `engines.node`) instead of Node 24; `node-version` still overrides. `pr.yml` reads devkit's own Node from `.nvmrc`, now `26.13.1` (devkit is tooling with no `engines`, so the exact pin is the tooling Node only). `worker-deploy.yml` `gradual-minutes` defaults to 10, the ten minutes the docs promised (it was 3). `@types/node` 26.6.11. The Renovate policy text names every repository as a consumer, and `bsw`'s scoreboard run reads its restore drill.

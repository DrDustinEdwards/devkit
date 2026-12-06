---
"@dustinedwards/devkit": patch
---

worker-deploy deploys at once, not gradually, when the push changed a migration a person must apply (it rewrites or deletes rows, drops a column, or says `-- contract:`). The version still serving most traffic cannot read that data, so a 10% rollout left about nine in ten visitors on an error page until the live gate rolled back to it (julieedwards.info, 2026-12-06). The new `devkit-rollout-percent` reads the files of the push's compare. A page check in a caller's `verify-command` should send `Cloudflare-Workers-Version-Overrides: $WORKERS_VERSION_OVERRIDE`, or use `devkit-verify-deploy`, which does.

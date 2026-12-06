---
"@dustinedwards/devkit": patch
---

worker-deploy deploys at once, not gradually, when the push changed a migration a person must apply (it rewrites or deletes rows, drops a column, or says `-- contract:`). The version still serving most traffic cannot read that data, so a 10% rollout left about nine in ten visitors on an error page until the live gate rolled back to it (julieedwards.info, 2026-12-06). The new `devkit-rollout-percent` reads the files of the push's compare. The live gate also runs the caller's `verify-command` with `CURL_HOME` set to a `.curlrc` that holds the `Cloudflare-Workers-Version-Overrides` header, so a plain `curl` in it checks the new version during a gradual rollout, not whichever version the split picks (it was the public URL, so about nine in ten checks read the old version). A command that passes `-q` to curl still gets the header in `WORKERS_VERSION_OVERRIDE` to send itself.

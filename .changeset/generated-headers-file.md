---
"@dustinedwards/devkit": patch
---

The shared check's asset-cache rule accepts a `_headers` file the build writes, so a site no longer has to commit it.
A committed copy went stale whenever a site-runtime release changed the headers, and every update pull request failed
no-bloat's checkout check.

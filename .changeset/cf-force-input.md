---
"@dustinedwards/devkit": patch
---

worker-deploy takes a `cf-force` input (off by default) that passes `--force` to `cf deploy`, for the one run after a dashboard change is declared in cloudflare.config.ts.

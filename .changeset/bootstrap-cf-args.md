---
"@dustinedwards/devkit": patch
---

`devkit-bootstrap` in a cf project drops a wrangler-only `--strict-vars` argument instead of passing it to `cf workers types`, which rejects it, so an install script written for wrangler still runs.

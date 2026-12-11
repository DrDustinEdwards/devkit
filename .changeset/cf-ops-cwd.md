---
"@dustinedwards/devkit": patch
---

The cf deploy runs the gate's promotion and rollback from outside the project, so cf does not load `cloudflare.config.ts` where nothing is installed (found by the first cf rollback drill).

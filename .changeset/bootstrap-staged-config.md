---
"@dustinedwards/devkit": patch
---

`devkit-bootstrap` takes the cf path only when cf is installed as well as a `cloudflare.config.ts`. A repository that commits the config ahead of its move keeps installing and typing with wrangler until cf is added, instead of failing the install.

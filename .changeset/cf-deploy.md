---
"@dustinedwards/devkit": minor
---

The shared deploy (`worker-deploy.yml`) takes `cf: true` for a Worker built by cf and @cloudflare/vite-plugin 2: deploy, gradual rollout, promotion, rollback and the D1 bookmark run through `bin/cf-ops.mjs`. `rollback-drill-cf.yml` proves it weekly. Off by default.

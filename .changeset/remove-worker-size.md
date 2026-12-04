---
"@dustinedwards/devkit": minor
---

Remove the Worker bundle size budget (Dustin, 2026-12-04): `devkit-worker-size`, `worker-size.yml`, its composite action, and pr.yml's `worker-size`, `worker-size-prepare`, `worker-size-config`, `working-directory` and `workers` inputs are gone, and `devkit-shared` no longer asks for the check. pr.yml's deploy install keeps running: its prepare is now `deploy-prepare`, and a repository with no Worker turns it off with `deploy-install: false`. Callers drop the removed inputs and their `.worker-size.json` files when they repin. Cloudflare still enforces its own Worker size and startup limits at deploy.

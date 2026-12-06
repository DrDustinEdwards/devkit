---
"@dustinedwards/devkit": patch
---

The gradual-rollout choice in `worker-deploy.yml` now reads every migration between the commit the live `/health` reports and the one being deployed, not only the push's own. A re-run of a deploy, or a push after a deploy that failed or was skipped, no longer rolls out gradually past a migration the old version cannot read. When the live commit or the changes since it cannot be read, or the live commit is not behind this one, the deploy goes out at once.

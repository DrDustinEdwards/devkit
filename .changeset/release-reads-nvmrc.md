---
"@dustinedwards/devkit": patch
---

release.yml reads the Node version from `.nvmrc`, as every other shared workflow does, where its `node-version-file` default was still `.node-version`. A package whose Node pin is only `.nvmrc` (every package since the Node pin audit) failed its release at "Plan and build the releases" with "the specified node version file does not exist".

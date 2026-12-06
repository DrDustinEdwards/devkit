---
"@dustinedwards/devkit": patch
---

no-bloat: moving a caller's `node-version-file` to the standard `.nvmrc` (or dropping the input, since `.nvmrc` is pr.yml's default) is no longer a change to how the check is run, so a repository can join the one Node pin in a single pull request. A move away from `.nvmrc`, or to any other file, is still refused.

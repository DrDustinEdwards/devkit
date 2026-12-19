---
"@dustinedwards/devkit": patch
---

Stop a consumer that cannot resolve its own dependencies from failing every release: the release check installed the candidate with `npm install`, which resolves the whole tree again, so capsid's old Capsomer and Prelum pins (enarratio peers stop at ^0.17) against enarratio 0.18.0 failed the install of devkit, site-runtime, Capsomer and Prelum alike, and the releases that fix those peers could not pass. When the install fails and the same install at the pinned version fails too, the candidate is laid over the installed package and tested, with a warning; an install that fails for the candidate alone still fails the release.

---
"@dustinedwards/devkit": patch
---

devkit-no-bloat refuses a `tools` entry that names no tool the check runs before it installs anything, where it used to install any `name@x.y.z` and refuse only afterwards. devkit-copies prints a private repository as "a private repository" in its clone error and per-repository counts, as it already did in its findings. README no longer lists files tsconfig checks as "not checked yet" and names the file `JOBS` lives in.

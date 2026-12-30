---
"@dustinedwards/devkit": patch
---

`deploy-install` builds from git only the dependencies that have a `prepack`, `prepare` or `postpack` script. The others were cloned and had their dev dependencies installed to produce the files `npm ci` had already unpacked, which made up most of a deploy job's install time.

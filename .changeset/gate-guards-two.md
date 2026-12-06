---
"@dustinedwards/devkit": patch
---

devkit-a11y rejects a `--max-pages` that is not a whole number instead of scanning only the home page and the 404, and a browser that dies while a page's context is opened is recorded as that page's error instead of losing every earlier page's findings. devkit-declarations fails when `tsc` did not run instead of passing. The shared Stryker config treats an empty `STRYKER_CHUNK` as a whole run. The standardSiteApi and standardFiles checks accept a shorthand key such as `standardSiteApi({ indexNow })`.

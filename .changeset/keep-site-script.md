---
"@dustinedwards/devkit": patch
---

`devkit-keep-assets` also carries siteScript's `/site-<hash>.js` and `/islands/` files. They are outside `assets/`, so a page served by the release before got a 404 for its script after a deploy.

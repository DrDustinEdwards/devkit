---
"@dustinedwards/devkit": major
---

access-drift.yml: the `site-runtime-ref` input is removed. The check runs the site-runtime commit the caller's `package-lock.json` resolves, so it can no longer fall behind the site. A caller drops the input when it moves its pin to this release.

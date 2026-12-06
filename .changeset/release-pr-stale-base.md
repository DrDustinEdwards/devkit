---
"@dustinedwards/devkit": patch
---

release-pr.yml: the release patch is made from one commit, and the open job now applies it only to that commit. When the default branch moved during the consumer checks (another release merged), the run is dropped with a warning instead of failing on "patch does not apply".

---
"@dustinedwards/devkit": patch
---

worker-deploy records the gradual rollout's version ids as soon as the split is live and sends all traffic back to the previous version when `triggers deploy` fails, so a failed deploy no longer leaves the split up with the live gate skipped. `devkit-test-assertions` now ignores comments and strings and counts only a call to an assertion name, not a longer name that starts with one. `devkit-verify-deploy` exits 1 when any read that completed was refused, even if another page could not be read.

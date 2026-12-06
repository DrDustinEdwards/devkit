---
"@dustinedwards/devkit": patch
---

The OSV-Scanner action's pull request mode no longer passes when the base scan is clean: its awk comparison used `NR == FNR`, which is also true for every line of the head file when the base file is empty, so a pull request that added a vulnerable dependency to a clean base reported nothing. release-pr.yml now fails a consumer check when the candidate does not install in it, instead of running the scripts against the old tree. error-rates.mjs exits 3 when MIN_REQUESTS or MIN_ERRORS is missing, review-check.mjs uses `isMain` like every other script, and ops-audit reports an unreadable GitHub compare as unmeasured rather than as a deploy failure.

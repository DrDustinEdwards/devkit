---
"@dustinedwards/devkit": minor
---

access-drift.yml: a `roster-gated` input for an application the site's own roster guards (Carrel's Desk, the lab). Access admits everyone with a login and the site's roster decides, so no admin list or service token is used, and the check fails on a Bypass policy, a rule that is neither a list nor `everyone`, or no `everyone` Allow policy. `admins-url` is optional when it is set. Needs site-runtime-access-drift from the release that has `--roster-gated`.

---
"@dustinedwards/devkit": patch
---

Fix the release check deadlocking two packages whose releases wait on each other: when a consumer's tree already fails to resolve peers without the candidate (Capsomer and Prelum each waiting for the other's enarratio 0.18 peer range), the candidate is installed past peers instead of failing for a conflict that was never its own. Capsomer 1.4.0 and Prelum 1.1.0 were stuck behind it since 2026-12-17.

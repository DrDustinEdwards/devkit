---
"@dustinedwards/devkit": patch
---

Keep OpenSSF Scorecard's Pinned-Dependencies score from falling: the release check's consumer install and its baseline re-resolve each spelled out two `npm install` lines, which Scorecard counts as unpinned commands. Both now go through one `add` helper.

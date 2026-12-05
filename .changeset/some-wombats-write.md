---
"@dustinedwards/devkit": minor
---

Removed what no repository calls: the `devkit-fetch-fonts` bin (sites load fonts from Capsomer or Fontsource), and the standalone `checks.yml`, `conformance.yml`, `review.yml` and `no-bloat.yml` workflows with their example callers. Every repository runs its pull request checks, the reviewer included, through `pr.yml`; MCP servers run `npx devkit-conformance` in their own CI.

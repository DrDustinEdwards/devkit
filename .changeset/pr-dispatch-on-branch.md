---
"@dustinedwards/devkit": minor
---

pr.yml runs every check when dispatched on a branch other than the default, judged against the branch's merge base, so a pull request a workflow opens with GITHUB_TOKEN gets its required "Repo checks" by dispatching its caller. A dispatch on the default branch is still the footer strip.

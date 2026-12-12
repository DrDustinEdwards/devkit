---
"@dustinedwards/devkit": patch
---

`devkit-no-bloat` no longer reads a plugin's `alias:` input as a new input of a Knip plugin config. The alias spells the checkout's depth (`../../*` in the base's worktree, `../../../*` in the checkout), so every change to a Vite config that a plugin gave an alias was refused as a wider measure, whatever it changed.

---
"@dustinedwards/devkit": patch
---

`devkit-no-bloat` no longer reads the depth of a plugin's root alias as a new input of a Knip plugin config. The alias spells the checkout's depth (`../../*` in the base's worktree, `../../../*` in the checkout), so every change to a Vite config that a plugin gave one was refused as a wider measure, whatever it changed. An alias that is new, or that names a path, is still an input.

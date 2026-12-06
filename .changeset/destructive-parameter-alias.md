---
"@dustinedwards/devkit": patch
---

devkit-destructive now sees a delete made through a destructured parameter, `fetch(req, { MEDIA_REVISIONS }) { await MEDIA_REVISIONS.delete(k) }`, which bindingUses read only for `const` and `let` declarations; the alias in a parameter let the no-delete rule pass with a delete in the code.

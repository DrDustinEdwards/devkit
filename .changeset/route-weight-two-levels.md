---
"@dustinedwards/devkit": minor
---

devkit-route-weight has two levels: growth past the baseline always warns; an enforced run fails only on a route over its budget, and never on a `signed_in` route. `routes` gives one route its own budget with a reason. Removed: `devkit-size-budget` (its one user, Capsid's dashboard, is a signed-in page and now only warns).

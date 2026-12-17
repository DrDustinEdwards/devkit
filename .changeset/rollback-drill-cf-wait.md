---
"@dustinedwards/devkit": patch
---

The cf rollback drill's verdict waits up to two minutes for /health to report the known good commit after the gate's rollback, since the rollback reaches every edge a little after the gate writes it.

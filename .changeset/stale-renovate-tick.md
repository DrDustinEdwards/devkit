---
"@dustinedwards/devkit": patch
---

Start a Renovate run in a consumer whose manual-run box has stood ticked for more than 30 minutes. Mend answers a tick within minutes and unticks the box when its run ends, so a box still ticked has never started one; bump-consumers read it as "already requested" and skipped it. On 2026-12-19 five repositories (dustinedwards-info, foxhound, germomics, txasm, capsid) stayed ticked for 26 hours, every later release skipped them, and the live board's prelum-content check stayed red on Prelum's new render version. The workflow now unticks and ticks the box again; a fresh tick is still left alone.

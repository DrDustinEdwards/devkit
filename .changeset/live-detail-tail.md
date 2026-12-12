---
"@dustinedwards/devkit": patch
---

When a check crashes, the scoreboard now shows the last 300 characters of its output, not the first 300 of its last three lines. A crash's message is at the end, and a long report line hid it, so a truncated report read as "exit 1 with no ::error line" with nothing to go on.

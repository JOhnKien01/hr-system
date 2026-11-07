---
description: Documentation consistency check and update
---

Audit documentation consistency against the implementation for: $ARGUMENTS (default: all of `docs/`, `AGENTS.md`, `README.md`).

1. Verify every factual claim in the matched documents against the current code (routes, tables, commands, env vars, conventions). Do not trust the docs' claims without checking.
2. Update documents where facts changed, adding `[unverified]` markers for anything you could not confirm. README stays developer-facing; AGENTS.md stays the entry point; each rule lives in exactly one document (cross-link with relative paths instead of duplicating).
3. Flag (do not silently fix) any obsolete instructions, duplicated rules, or documentation of removed functionality.
Report what you checked, what you changed, and what remains uncertain.

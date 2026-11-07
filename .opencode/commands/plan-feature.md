---
description: Feature implementation plan before writing code
agent: plan
---

Plan the feature: $ARGUMENTS

Follow `docs/WORKFLOW.md` steps 1–4: inspect the affected modules, identify existing implementations to reuse, then output a plan with:
- Files to create/modify (with the exact layer each belongs to: route → validator → controller, or page → component → api module → util).
- Database impact (new migration script? which tables/columns? any risk to historical records or destructive operations).
- Security impact (guards, validation, rate limiting, secrets).
- Tests to add/update and existing tests that would break.
- Explicitly skipped options nobody asked for.
Do not implement anything yet.

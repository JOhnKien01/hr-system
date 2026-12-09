---
description: Project inspection — map an area of the codebase before changing it
---

Inspect the project area in question: $ARGUMENTS

1. Locate the affected files (frontend `src/pages|components|api|utils`, backend `routes|controllers|middleware|utils`, schema in `backend/migrate_*.js`).
2. Read the matching guide first (`docs/BACKEND_GUIDE.md`, `docs/FRONTEND_GUIDE.md`, `docs/DATABASE_GUIDE.md`, `docs/SECURITY_RULES.md`, `docs/ARCHITECTURE.md`) and verify the code against it.
3. Report: responsibilities, entry points, dependencies/callers, related database tables, existing reusable helpers/components to reuse, current conventions, and any dead code or inconsistencies found.
Inspect only — no edits.

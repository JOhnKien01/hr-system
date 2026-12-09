---
description: Regression testing — run the relevant backend and frontend tests
---

Run the tests relevant to $ARGUMENTS (default: everything runnable), then report honestly per `docs/WORKFLOW.md` step 6:

0. Before backend DB tests, check whether `hris` gained schema or reference data since `hris_test` was last refreshed; if so, refresh `hris_test` first (mandatory sync rule in `docs/DATABASE_GUIDE.md`). Ask before a refresh — it recreates the disposable test schema.

1. `cd frontend && npm run lint`
2. `cd frontend && npm test` (note any pre-existing failures separately; `tinValidation.test.mjs` passed in the 2026-11-30 audit)
3. Backend: `ENV_FILE=.env.test node tests/<file>.test.js` from `backend/` for each backend test file covering the changed area — this selects `backend/.env.test` → `hris_test`. Plain `node tests/<file>.test.js` deliberately targets `.env.local`/live data. Skip pure-E2E scripts unless explicitly asked.

Report: commands actually run, pass/fail counts as-is, which failures are pre-existing vs introduced, and what is untested. Never claim verification that did not run.

---
description: Regression testing — run the relevant backend and frontend tests
---

Run the tests relevant to $ARGUMENTS (default: everything runnable), then report honestly per `docs/WORKFLOW.md` step 6:

1. `cd frontend && npm run lint`
2. `cd frontend && npm test` (note pre-existing failures like `tinValidation.test.mjs` separately)
3. Backend: `node tests/<file>.test.js` for each backend test file covering the changed area (requires a configured `backend/.env.local` database; skip pure-E2E scripts unless explicitly asked).

Report: commands actually run, pass/fail counts as-is, which failures are pre-existing vs introduced, and what is untested. Never claim verification that did not run.

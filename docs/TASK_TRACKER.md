# Task Tracker

> Meaningful development tasks and their statuses. New tasks enter the table with the owning agent/session; statuses are updated as work progresses (the `Phase 7` rule — update status in the same task that changes it). Do not list trivial edits.

| Status | Task (id) | Area | Notes / links |
| --- | --- | --- | --- |
| Done | D-001 Documentation & AI governance system | infra | AGENTS.md + guides + `.opencode/` config + README rewrite (2026-11-07, session 1) |
| Done | D-002 Governance extension: CURRENT_STATE/TASK_TRACKER/CODING_CONVENTIONS + ADRs + docs checker + new mandatory rules | infra | session 2, same date |
| Done | F-001 Position Title History page (frontend only) | frontend | `/position-history` with holder timeline, vacant periods, and service-history recommendations; existing APIs only (2026-11-09) |
| Open | B-001 Migration for `pending_email_changes` | database | 🔴 Login-email change breaks on fresh environments; write an idempotent `backend/migrations/migrate_*.js` following the pattern (see [DATABASE_GUIDE.md](DATABASE_GUIDE.md)) |
| Done | B-002 500-body `err.message` leaks | backend | Fixed 2026-11-09 (BUG_AUDIT #16): all controllers return fixed messages and log `formatError`; only explicit-status/tagged errors surface their own message. See [CHANGELOG.md](CHANGELOG.md) |
| Done | B-012 Removed dead lookup write API (#26) | backend + frontend | Closed 2026-11-10: `/api/lookups/*` had no caller after `/dropdown-options` was deleted (`34a292d`); removed router/controller/validators, `api/lookupApi.js`, `DropdownCard.jsx`, and fixed the importer's "add via Settings" message. Lookups are read-only via `/employees/dropdowns`; the leftover empty `lookup_audit` table was dropped via `migrate_remove_lookup_audit.js`. See [CHANGELOG.md](CHANGELOG.md) |
| Done | B-013 Contract profile validation (#27) | backend | Fixed 2026-11-10: every writable key on `PUT /employees/contract/:id` has a rule (conditional, so partial edits keep working), and inverted contract periods are rejected against the stored side. Period edits stay in place. Tests: `tinCivilStatusValidation` 29/29, `contractProfileSave` 12/12. See [CHANGELOG.md](CHANGELOG.md) |
| Done | B-011 BUG_AUDIT medium batch (#13–#24) | backend + frontend | Fixed 2026-11-09: purge guard/transaction, transactional employee update + plantilla check, sanitized 500s, pagination clamp, maintenance token gate, log redaction, purge-dialog lockout UI, shared API base URL, migration docs, soft-delete state. Tests: `updateEmployeeTransaction` 5/5, `historyPurgeGuard` 6/6, `notificationPagination` 8/8, `maintenanceTriggerGate` 7/7, `requestLogRedaction` 2/2. See [CHANGELOG.md](CHANGELOG.md) and [BUG_AUDIT.md](../BUG_AUDIT.md) |
| Open | B-003 Backend test runner | testing | Add real `test` script to `backend/package.json` (e.g. `node --test`); unit-style tests first, DB-dependent ones opt-in |
| Open | B-009 Wire real backup/restore backend | backend/backend+frontend | The Backup & Restore page is a mock-driven placeholder (see [PROJECT_KNOWLEDGE.md](PROJECT_KNOWLEDGE.md) §1): needs API design, storage strategy, and restore procedures before any real data flows. Frontend was redesigned 2026-11-07 to accept such integration |
| Open | B-010 Pre-existing frontend test failures (20) | frontend/tests | Files unrelated to current work: contractExport, dashboardReport, employeeListExport, exportPreview, fullDataPdf, fullDetailsServiceRecord, organizationalUnit* ×2, profileXLSX, tinValidation ×5. Likely drift from in-progress user edits (sort/name changes); fix per-file, never weaken assertions |
| Open | B-004 TIN validation test drift | frontend | (part of B-010) `tests/tinValidation.test.mjs` vs `src/utils/validation.js`/`tin.js` — decide the rule (12 digits), fix whichever is stale |
| Open | B-005 Dead-code cleanup | backend | Remove/resolve `controllers/authsController.js`, unrouted `deleteSuspension` export (needs owner approval — they are "existing features" until confirmed removable) |
| Open | B-006 Workspace hygiene | repo | Scratch files: `frontend/tests/tmp_*`, `src/App.jsx.bak`, `backend/schema_tmp.js`, `backend/server.log`, root `lint-out.txt` |
| Open | B-007 Verify step-8 ceiling & contract trash routes | backend | `[Unverified]` audit findings FAIL-001/F-005 from 2026-10-08; confirm against current code before fixing |
| Open | B-008 Database diagram: reference removed from README after `docs/hrism_diagram.svg` was deleted in the working tree; decide whether to re-add the SVG from git history or confirm the deletion | docs | Deleted by user action, recoverable from git history |

**Statuses:** `Open` · `In progress` · `Review` · `Blocked` · `Done`.

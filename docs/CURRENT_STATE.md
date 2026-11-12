# Current State

> Status snapshot **replaced** (not appended) whenever project state materially changes. See the process rules: [AGENTS.md](../AGENTS.md) · [WORKFLOW.md](WORKFLOW.md). Findings ledger: [PROJECT_KNOWLEDGE.md](PROJECT_KNOWLEDGE.md) · history: [CHANGELOG.md](CHANGELOG.md) · task statuses: [TASK_TRACKER.md](TASK_TRACKER.md).

**As of: 2026-11-12**

## Project status

- Application: complete and functional core (personnel CRUD, contract lifecycle, service records, certificates, retirement automation, notifications, audit history, auth + passcode). LAN-deployed; two-app dev setup (Vite :5173 ⇄ Express :5000 ⇄ MySQL 8).
- Documentation/AI governance: established (AGENTS.md + 8 guides under `docs/`, ADRs in `docs/decisions/`, `.opencode/` project config, docs-consistency checker at `docs/check-docs.mjs`).
- No Electron/desktop packaging exists — the app is browser-served on a LAN. **[Verified: no electron/tauri in any package manifest.]**

## Recently completed

- 2026-11-12: **Leave Ledger is database-driven** — plantilla employees get one VL and one SL account (`employee_leave_accounts`, UNIQUE per type), monthly accrual 1.250 + 1.250 is generated idempotently (startup + 6 h job and on ledger reads), and `employee_leave_ledger` is append-only with server-computed balances, corrections as new `ADJUSTMENT` rows, and year filtering. The frontend mock service was deleted; every Leave tab figure now comes from `api/leaveApi.js`. Migration run on the working DB (135 employees, 270 accounts, 47,558 accruals, no duplicates); `tests/leaveLedger.test.js` 10/10. Known gap: an employee with no service record accrues nothing and there is no UI to supply a hire date. See [CHANGELOG.md](CHANGELOG.md).
- 2026-11-10: **Client-reported system-log endpoint removed (#31)** — `POST /api/system-logs` (only used by the browser to report logins) is gone; `POST /auth/login` writes the `user logged in` row itself, so login history is server-attributed and cannot be flooded or misclassified by the client. Test: `tests/auditAttribution.test.js` 3/3. See [CHANGELOG.md](CHANGELOG.md).
- 2026-11-10: **Dead duplicate employee-list endpoint removed (#28, partial)** — `GET /employees/official` had no caller and was identical to `GET /employees`; its route and `getAllOfficialEmployees` were deleted. Pagination, export endpoints and dashboard aggregates remain open and are listed in `BUG_AUDIT.md` §28. See [CHANGELOG.md](CHANGELOG.md).
- 2026-11-10: **Contract profile validation completed (#27)** — `PUT /employees/contract/:id` now validates every writable key (names, sex/citizenship allowlists, DOB, email, PH mobile, ISO dates, separation cause, eligibility) while staying a partial update, and rejects a separation date before the engagement date using the stored other side. In-place period edits are unchanged. Tests: `tests/tinCivilStatusValidation.test.js` 29/29, `tests/contractProfileSave.test.js` 12/12. One legacy 9-character contract mobile now fails the mobile rule until corrected. See [CHANGELOG.md](CHANGELOG.md).
- 2026-11-10: **Dead lookup write API removed (#26)** — `/api/lookups/*` had no caller since the `/dropdown-options` page was deleted in `34a292d` (2026-08-07); the router/controller/validators, `frontend/src/api/lookupApi.js`, `DropdownCard.jsx` and their test were removed, so lookups are read-only via `GET /api/employees/dropdowns`. The service-record importer now tells users to change unknown statuses instead of pointing at the removed Settings screen. `tests/sessionGuard.test.js` 13/13 and frontend build pass; the leftover empty `lookup_audit` table was dropped with the approved cleanup migration `migrate_remove_lookup_audit.js`. See [CHANGELOG.md](CHANGELOG.md).
- 2026-11-09: **Service-record corrections are auditable and deletion is replaced by voiding (#25)** — `PUT` requires a reason and writes `service_record_audit`; `DELETE` returns 405; `POST .../void` marks the row and excludes it from every ledger read; migration adds the columns/table. `tests/serviceRecordCorrections.test.js` 6/6 and the frontend build pass; no disposable-DB run performed. See [CHANGELOG.md](CHANGELOG.md).
- 2026-11-09: **Medium audit batch closed (#13–#24)** — history purge requires the passcode and is transactional; employee update is transactional with a plantilla occupancy check; 500 bodies no longer leak `err.message`; notification pagination clamped; maintenance trigger token-gated and correctly attributed; access logs mask secret query values; app lock documented as UI-only; purge dialogs show lockout countdowns; shared `apiBase.js` with `/api` fallback; migration paths corrected; soft delete clears `archived_at`. Tests: `tests/updateEmployeeTransaction.test.js` (5/5), `tests/historyPurgeGuard.test.js` (6/6), `tests/passcodeLockout.test.js`; frontend build passes. See [CHANGELOG.md](CHANGELOG.md).
- 2026-11-09: **Certificate integrity fixed** — DB rows commit before files are unlinked, clear-history removes files only after commit, idempotency lookups are scoped by employee (cross-employee key → 409), and stored names are hashed so distinct keys cannot collide (finding #12), test `tests/certificateIntegrity.test.js`.
- 2026-11-09: **Docs corrected for account enumeration** — `SECURITY_RULES.md`/`BACKEND_GUIDE.md` now state that registration reveals unknown vs pending vs active addresses (409), a deliberate UX trade-off; no code changed (finding #11 closed).
- 2026-11-09: **Audit attribution is session-only** — all controllers use `utils/auditActor.js`; `X-Actor` is ignored, and the client-reported system-log endpoint was removed on 2026-11-10 (login rows are written by `POST /auth/login`; see finding #31), test `tests/auditAttribution.test.js`.
- 2026-11-09: **Email-PIN verification hardened** — `verify-email` gained a 30/15-minute limiter and an atomic 5-attempt per-code cap (finding #8), tests `tests/emailPinAttemptCap.test.js` + `tests/emailPinRateLimit.test.js`.
- 2026-11-09: **Verify lockout counter made atomic** — `/security-passcode/verify` records failures via `recordFailedAttempt` (single UPDATE), so concurrent guesses can no longer lose increments and evade the 20-attempt lockout (finding #7), test `tests/passcodeVerifyConcurrency.test.js`.
- 2026-11-09: **Change-passcode honours the lockout** — `PUT /api/account/security-passcode` now shares verify's DB lockout and atomic attempt counter (finding #6), test `tests/passcodeChangeLockout.test.js`.
- 2026-11-09: **Clear-certificate-history requires the password** — the bulk delete no longer accepts only the typed `DELETE` word; it re-verifies the account password like single-record deletion (finding #4), test `tests/clearCertificateHistoryGuard.test.js`.
- 2026-11-09: **Password change/reset now revokes sessions** — `destroyUserSessions` deletes the account's `hris_sessions` rows (all on reset; all but the caller on change), closing finding #5 without a schema change; test `tests/sessionRevocation.test.js`.
- 2026-11-09: **Certificate deletion restored** — the two certificate DELETE routes now parse their own 100 KB JSON bodies (`routes/auditHistoryRoutes.js`), so the password / `DELETE` confirmation reach the handlers instead of unconditional 400s (finding #3); regression test `tests/certificateDeleteBody.test.js`.
- 2026-11-09: **Pending-registration takeover closed (primary path)** — re-registering an unverified address now replaces `password_hash` along with the new PIN, so the account no longer activates with the first registrant's password (`middleware/auth.js`, `tests/pendingRegistrationPassword.test.js`); the attacker-registers-last ordering caveat is logged in [PROJECT_KNOWLEDGE.md](PROJECT_KNOWLEDGE.md) and finding #2 of [BUG_AUDIT.md](../BUG_AUDIT.md).
- 2026-11-09: **Trash Bin purge hardened** — the three permanent-deletion endpoints now re-verify the user's Security Passcode server-side (`utils/passcodeGuard.js`, shared lockout, per-user limiter) instead of relying on the confirmation dialog; see [CHANGELOG.md](CHANGELOG.md) and finding #1 in [BUG_AUDIT.md](../BUG_AUDIT.md).
- 2026-11-10: **Position Title History implemented end-to-end**: `/api/positions/history` serves the listing, summary counts and combined search/filter; the page and the new dedicated `/position-history/:plantillaId` detail page read real plantilla/service-record data. Historical holders come from `service_record.plantilla_id` when recorded, otherwise normalized designation + station, with ambiguous title+station matches labelled potential. Additive migration `migrate_service_record_plantilla.js` (already applied to the working DB) is required on any other environment. Previous-holder counts follow the item's succession: a matching record whose dates overlap the current holder is excluded from the count and named in the detail notes. The detail page is a structured dashboard: compact header (Back/Refresh, label, title + occupancy badge, item number + unit), a two-block summary card (Position Information, then Current Occupancy Information in its own column strip) and a personnel-history timeline of cards with Appointment Information and Service Information groups; the former "About this history" section was removed from the page. Current data limitation: only 15 of 136 official employees have service records, so confirmed succession exists for 4 items and potential (uncounted) matches for 43. See [CHANGELOG.md](CHANGELOG.md).
- 2026-11-07: **Notification Center redesign** (backend + frontend): per-recipient `user_notifications` table + idempotent migration (30 backfilled rows), per-user read/archive lifecycle endpoints (no permanent delete), redesigned bell dropdown + `/settings/notifications` center with All/Unread/Archived tabs. See [CHANGELOG.md](CHANGELOG.md).
- 2026-11-07: **Backup & Restore page redesigned** (UX task): settings-shell pattern, overview strip, primary/secondary section hierarchy, restore confirm hardened, toast feedback. Mock-data placeholder preserved (real backend tracked as B-009). See [CHANGELOG.md](CHANGELOG.md).
- 2026-11-07 (session 2): added `CURRENT_STATE.md`, `TASK_TRACKER.md`, `CODING_CONVENTIONS.md`, ADR system, docs-check automation, and mandatory governance rules (Git safety, dependency impact analysis, UI/UX consistency, no-assumptions, QA). See [CHANGELOG.md](CHANGELOG.md).
- 2026-11-07 (session 1): full audit, README rewrite, AGENTS.md, guide set, `.opencode/` config (permissions, reviewer subagents, commands).

## Known blockers

- None reported. Backend integration tests and e2e auth tests need a configured `backend/.env.local` database + running server.

## Outstanding issues (tracked as tasks in [TASK_TRACKER.md](TASK_TRACKER.md))

- 🔴 `pending_email_changes` used by the login-email-change flow has **no in-repo migration** — breaks on a fresh environment.
- 🟡 `POST /api/notifications/maintenance/trigger` is disabled (404) unless `MAINTENANCE_TRIGGER_TOKEN` is configured; the sweep still runs on startup and per-job schedulers run hourly.
- 🟡 `#17`, `#18` and `#19` now have focused tests: `tests/notificationPagination.test.js`, `tests/maintenanceTriggerGate.test.js`, `tests/requestLogRedaction.test.js` (all passing).
- 🟠 Backend `npm test` is an error stub; tests run manually (`node tests/<file>.test.js`).
- 🟡 Employee/contract/archive/trash list endpoints still return every row (no pagination); the frontend filters, sorts and builds exports in memory. Dead duplicate `/employees/official` removed 2026-11-10; the remaining #28 work is scoped in `BUG_AUDIT.md`.
- 🟡 Frontend `npm test`: 20 pre-existing failing tests in 9 export/org-unit/TIN files (tracker B-010) — none in areas touched 2026-11-07 by agents.
- 🟡 One live contract contact still has a legacy 9-character mobile number; the new contract mobile rule rejects it when the contact box is saved. Correct it through a single-field edit.
- 🟡 Dead code: `backend/controllers/authsController.js`, unrouted `deleteSuspension` export; scratch files (`frontend/tests/tmp_*`, `src/App.jsx.bak`, `backend/schema_tmp.js`, `server.log`, root `lint-out.txt`).

## Known blockers

- None reported. Backend integration tests and e2e auth tests need a configured `backend/.env.local` database + running server.

## Relevant files for next work

- Schema additions → new idempotent `backend/migrate_*.js` in the established pattern.
- New endpoints → matching `backend/routes/*.js` + controller; the mapping caveat in [BACKEND_GUIDE.md](BACKEND_GUIDE.md) §Field casing.
- AI config changes → `.opencode/` (committed) not root `opencode.json` (machine-local).

## Important warnings

- **Do not discard uncommitted user changes.** As of 2026-11-07 the working tree carries user edits in `frontend/src` (`AccountSecurity.jsx`, `Navbar.jsx`, `SaveButton.jsx`, `SettingsRetirement.jsx`, `SettingsSecurity.jsx`, `SecurityPasscode.css`, `Settings.css`) and deletions of `docs/*.svg/xlsx/csv` that predate the governance sessions — untouched by agents; confirm intent with the user before acting on them.
- Destructive scripts exist: `backend/scripts/resetData.js` (`npm run reset*`) wipes personnel data — permission-gated to `ask`.

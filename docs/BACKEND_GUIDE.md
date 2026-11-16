# Backend Guide

> Verified against the code (2026-11-07). Express 5, Node 20+, CommonJS. See also the [AI Guidebook](AI_GUIDEBOOK.md) and [Database Guide](DATABASE_GUIDE.md).

## App assembly (`server.js` → `app.js`)

- `server.js` loads `backend/.env.local` (path override `ENV_FILE`), tests the DB connection, binds `0.0.0.0`, registers `unhandledRejection` logging, and starts the seven schedulers + `hrMaintenanceService.runAllChecks()` at startup.
- `app.js` wires, in order: CORS (localhost/LAN-IP pattern + `CORS_ORIGINS`), `requestLogger`, SESSION_SECRET boot check (missing → refuse to start), MySQL session store, passport init, `auditHistoryRoutes` **before** the global JSON parser (large base64 bodies, own 60 mb limit), `express.json()`, then routes: `/api/auth` → `middleware/auth.js`, `/api/account` → `accountRoutes` + `securityPasscodeRoutes`, `/api` → employee/lookup/activity/notification routes, and finally the global `errorHandler`.

## Routes and endpoints

| Group | Mount | Representative endpoints |
| --- | --- | --- |
| Auth | `/api/auth` | `register`, `verify-email`, `resend-verification`, `login`, `logout`, `me`, `forgot-password`, `reset-password` — implemented inline in `middleware/auth.js` |
| Account | `/api/account` | `update-profile`, `preferences` GET/PUT, `change-password`, `request-email-change`, `confirm-email-change` |
| Passcode | `/api/account` | `security-passcode` GET/POST/PUT, `security-passcode/verify`, `security-settings` |
| Employees | `/api` | CRUD `/employees`, `/employees/bulk`, contract profile + decision + history + service records, service-record append/promotions (`POST :id/service-record`), audited corrections (`PUT :id/service-record/:srId`, required `reason`), voiding (`POST :id/service-record/:srId/void`; DELETE answers 405), suspensions CRUD; previous-service batch (`POST :id/service-record/previous`, accepts optional `separation {date, reason}` — may send only `separation` to edit end-of-service details), end-of-service details (`GET/DELETE :id/service-record/separation`) |
| Record state | `/api` | `:id/archive|restore|trash|permanent`, `state/archived`, `state/trash*`, purge/restore bulk endpoints, `:id/historical` |
| Leave ledger | `/api` | `GET /employees/:id/leave-ledger` (`?year=YYYY`; returns year-filtered rows with running balances, `recordsByYear`, summary and per-account balances), `GET :id/leave-balance`, `GET :id/leave-ledger/:entryId/history` (corrections + in-place edits), `POST :id/leave-ledger` (`ACCRUAL`/`LEAVE_DEDUCTION`/`ADJUSTMENT`; adjustment needs a reason), `PUT :id/leave-ledger/:entryId` (**edits a manually entered line in place**; a `reason` is required, the previous values are kept in `employee_leave_ledger_audit`, and accrual rows are rejected), `POST :id/leave-accrual`, `GET /employees/leave-ledger/summary`, `POST /employees/leave-accruals` — balances are always recomputed from rows in `utils/leaveLedger.js`, never accepted from the request |
| Settings | `/api` | `/settings/retirement` GET/PUT |
| History | `/api` | `GET /activity-logs`, `activity-logs/preview|purge` |
| Certificates | `/api` | `GET/POST /employees/:id/certificates`, `GET /certificates/:id/file`, `DELETE /certificates/:id`, `DELETE /employees/:id/certificates` |
| Position history | `/api` | `GET /positions/history` (plantilla listing + summary counts + filter options; `search` matches position title, item number or any holder name, plus operatingUnit/employmentStatus/occupancy filters), `GET /positions/history/:plantillaId` (one item's current/previous/potential holders) — `controllers/positionHistoryController.js`, session-guarded, three read queries per request (no per-row queries); matching helpers live in `utils/positionMatching.js` |
| Notifications | `/api` | list, archived, unread-count (unread + archived), mark-read/unread, archive/restore, mark-all-read, `POST /notifications/maintenance/trigger` — per-user state in `user_notifications`; no permanent delete. List pagination is clamped server-side (`limit` 1–200, `offset` ≥ 0); the maintenance trigger is ops-only: disabled (404) unless `MAINTENANCE_TRIGGER_TOKEN` is set, and the caller must send it as `X-Maintenance-Token` (never in the URL/body, so it cannot reach access logs) |

(Certificate POST parses its own `express.json({limit:'60mb'})`; both certificate DELETE routes parse `100kb` — abuse-guarded by rate limiting.)

Lookup/reference tables are **read-only at runtime**: employee forms consume `GET /api/employees/dropdowns`, and there is no `/api/lookups` write API (the unused router/controller were removed 2026-11-10).

## Handlers, services, utilities

- **Controllers own business logic + SQL.** `employeeController.js` (~3500 lines) is the core; it exports reusable helpers (`selectPromotionBaseline`, `deriveCurrentStep`, `contractQuery`, `currentServiceRecordJoin`) — import those before writing parallel logic.
- **Shared services:** `utils/plantillaGuard.js` (one-active-per-plantilla, row lock + 409), `utils/personnelArchive.js` (single archive UPDATE), `utils/contractServiceRecord.js` (`LATEST_CSR_JOIN`), `utils/retirementSettings.js` (single-row config loader with defaults), `utils/notificationService.js`, `utils/auditLogger.js` (fire-and-forget `audit_log`/`system_log` writers), `utils/mailer.js` (results `{sent, reason}`), `utils/recordFileStore.js` (certificates on disk, sha256 + extension whitelist), `utils/leaveLedger.js` (plantilla leave eligibility, VL/SL account creation, monthly accrual generation, ledger view + running balances), `services/hrMaintenanceService.js`.
- **Jobs** (`utils/*NotificationJob.js`, `contractSeparationJob.js`, `mandatoryRetirementJob.js`, `leaveAccrualJob.js`): catch-up on startup + `setInterval` (1 h default, each exposed behind its own `*_INTERVAL_MS` env var; leave accrual defaults to 6 h via `LEAVE_ACCRUAL_INTERVAL_MS`). Idempotent; never delete data.
- **The leave ledger is MANUAL**: the office enters the credits and absences that actually happened, and the balance is computed from those entries. The automatic monthly sweep is therefore **off unless `LEAVE_AUTO_ACCRUAL` is set** — otherwise it would invent a 1.250 credit per month per leave type that nobody recorded. Accounts (VL/SL) are still created automatically; they are structure, not data. `backend/scripts/clearLeaveAccruals.js` removes the rows an earlier automatic sweep generated (dry run by default; `--yes` to delete; manually entered rows are never touched).

## Middleware

- `middleware/auth.js` — `requireSession` (401 unless `req.user`), inline auth handlers, password policy (≥8 chars with upper/lower/digit/special), `verifyAccountPassword`.
- `middleware/validators.js` — express-validator chains mirroring the schema (names, PH mobile `+639…`, TIN 12 digits, salary bounds, ISO date-range guards, step 1–127, bulk wildcards).
- `middleware/validate.js` — `handleValidationErrors` → log `validation_failed` → 400 `{error, fields}`.
- `middleware/requestLogger.js` — correlation id (honors `X-Request-Id`, echoed back), AsyncLocalStorage context, request start/end logging, and the final `errorHandler` (500 `{error:'Internal server error'}`, full details only in logs).

## Authentication and authorization

- Passport **session serialization only** (no strategy): `serializeUser` stores `user.id`; `deserializeUser` re-reads `users` and rejects rows that are missing or `status !== 'active'` (server-side session revocation). Login is manual email+bcrypt compare with timing flattening and a generic 401.
- Guards: `requireSession` via `router.use` on employee/lookup/activity/notification routers; per-route on account/passcode/certificate routes. Security Passcode recovery is `POST /api/account/security-passcode/reset` (`{ password, newPasscode }`): session-guarded, per-user limited to 5 / 15 min, compares the account password with bcrypt (flat timing), then applies `utils/passcodePolicy.js` and clears the passcode lockout. No email/link is sent — the session already exists. There is **no role middleware** — `role` stays `'user'`; do not invent `requireAdmin`.
- Destructive extras: trash purge requires the signed-in user's Security Passcode in the request body and re-verifies it server-side (`middleware/requirePasscode.js` → `utils/passcodeGuard.js`) behind a per-user limiter, so a direct `curl` with the session cookie cannot delete anything; both certificate deletions re-verify the session password server-side (`verifySessionPassword`, `code: 'INCORRECT_PASSWORD'`); the clear-all route additionally requires the typed confirmation word `DELETE`, and returns 400 before touching rows when either is missing.

## Rate limiting

Per-route `express-rate-limit` instances (no global limiter): login 10 / register 20 / forgot 10 / resend 15 / verify-email 30 per 15 min per IP; email change 10; certificate delete 10; passcode verify 20, change 10 and destructive purge 20 **per user** (`keyGenerator: req.user.id` — LAN shares one public IP). New credential endpoints follow this exact pattern; DB-side backstops (PIN attempt cap, resend cooldown, token TTL) complement it. Passcode verify and change both share a DB-backed lockout: 20 failed attempts lock the user for 15 min (`security_passcode_locked_until`); while locked, both return 423 with `lockedUntil`/`remainingSeconds` without counting or extending, and success resets the counter. Both verify and change record a failed attempt through the atomic `recordFailedAttempt` (`utils/passcodeLockout.js`): increment and lockout threshold in one UPDATE, read back for the response, so concurrency cannot lose attempts. The purge guard shares that counter and lockout (`utils/passcodeLockout.js`), so wrong passcodes on a delete count exactly like wrong passcodes on the lock screen.

## Input validation and error handling conventions

- Chain validators per route then `handleValidationErrors`. Failures → 400 `{error, fields}`; field messages come from the chain rules. Inline validation in auth/account/certificate routes keeps the same response shape.
- `PUT /employees/contract/:id` is a **partial** update: it writes only the keys in the body, and every writable column now has a rule in `updateContractEmployeeRules` (names — including `maiden_name` —, sex/citizenship allowlists, DOB, email, PH mobile, ISO dates, separation cause, eligibility, position). Rules are conditional (`bodyHas(...)`/`optional`) so an omitted key is never re-validated — keep it that way so legacy values in untouched fields cannot block an unrelated save. The start/end date ordering is checked in `updateContractEmployee` against the **effective** dates (body value, else stored), because the request may carry only one side. Contract records are created by the renewal decision path, not by `POST /employees`; the optional `contractEmploymentTypeId` on the create/bulk payloads is therefore not part of this flow.
- Errors: `{error}` body; tagged errors (`PlantillaConflictError`, `DuplicateTinError`) → 409. Transactions with rollback for multi-write ops. Never throw after headers sent; the global `errorHandler` answers escaped exceptions.
- 500 responses never echo `err.message` from arbitrary errors: controllers log `formatError(err)` and return a stable, generic `{error}` message. An error's own message is surfaced only when the code set an explicit `status`/known error type (`PlantillaConflictError`, `DuplicateTinError`, tagged HTTP errors). Bulk import reports a per-row message through the same allow-list (`safeBulkRowMessage`). `accountRoutes.js` still returns plain `{message}` 200s and email-change confirm returns inline HTML — new code uses the `{error}` convention.

## Field casing (read before touching an API contract)

Backend writes/persists snake_case personnel fields. **[Partially verified]** An older audit found several *update* endpoints nulled fields when the frontend sent camelCase — the create path had explicit mapping, updates did not. If you change a payload shape, trace it end-to-end: frontend `buildPayload`/API module ↔ route validators ↔ controller column bindings. `frontend/tests/authApi.test.mjs` exercises the auth wrappers.

## Implementation constraints and conventions

- Log through `createLogger(name)`; never log parameter values or secrets (logger redacts a fixed key pattern; queries log only the parameter count). `middleware/requestLogger.js` masks the values of `token`, `key`, `secret`, `password`, `passcode` and `code` query parameters in both the start line and the finished-request path, because secrets (e.g. the email-change token) travel in URLs.
- Certificate files: delete the DB rows **before** unlinking stored files (a failed unlink is a logged orphan; a rollback must never lose a document). Stored names are `sha256(key)`-derived, never sanitised, and `request_key` lookups are scoped by `personnel_id` (cross-employee replay → 409 `REQUEST_KEY_CONFLICT`).
- Registration is **enumeration-visible by design**: `/api/auth/register` differentiates unknown (201), pending (200/503) and active/verified (409) addresses. `SECURITY_RULES.md` documents this trade-off; do not claim the endpoint hides account existence. Password reset remains uniform.
- Audit attribution: always `resolveAuditActor(req.user)` from `utils/auditActor.js`; never read `X-Actor` for `audit_log.performed_by` / `system_log.performed_by`. There is **no client-facing system-log write endpoint**: `POST /auth/login` writes the `user logged in` row itself (the server is the only side that knows a session was created), and other `system_log` rows come from server code via `utils/auditLogger.js`. Do not reintroduce a browser-reported audit writer.
- Password writes revoke sessions: `/api/account/change-password` calls `destroyUserSessions(req.user.id, { exceptSessionId: req.sessionID })` and `/api/auth/reset-password` calls it without an exception. `utils/sessionStore.js` matches `hris_sessions` rows on `session.passport.user` (no `user_id` column exists) and skips malformed JSON. Any future credential rotation must do the same.
- Mail is opt-in: `utils/mailer.js` returns `{sent:false, reason:'not_configured'}` without credentials; verification PINs/tokens are sha256-hashed, single-use, and TTL-limited (PIN 10 min; reset link 1 h).
- Leave ledger rules: a plantilla employee is one with an `official_employment` row; the hire date is the earliest non-voided `service_record.date_from` (`personnel` has no hire-date column); monthly accrual is 1.250 VL + 1.250 SL from the hire month through `service_record_separation.separation_date` (or the last service-record end date for archived/trashed staff). `ensureLeaveAccounts` runs on plantilla creation, on ledger reads and in the job, and the UNIQUE keys make every repeat a no-op. Balance is always `SUM(earned - absence_with_pay)` over the account's rows — there is no stored balance column.
- `/api/auth/register` on an address that is still pending (`pending_verification` / unverified) is a **refresh**, not a no-op: it issues a new PIN and replaces `password_hash` in the same UPDATE (rate limits answer 429 before anything is written). Never restore the old behavior of keeping the stored password — that hash predates proof of inbox ownership. `registerForAddress` is exported for `tests/pendingRegistrationPassword.test.js`.
- `pending_email_changes`, `users`, `audit_log`, `system_log` have no in-repo migration — verify live columns before extending them.
- Dead code (do not rely on / do not extend): `controllers/authsController.js`, unrouted `deleteSuspension` export.

## Testing

- Run a file with `node tests/<file>.test.js` (backend has no `npm test` — the script currently prints an error stub). Style: standalone Node scripts, either custom `check()`/`test()` harnesses or `node:test`; see `backend/tests/*` for the ~26 examples.
- Categories: pure unit (e.g. `appUrl`, `lanAddress`, `promotionBaseline`), DB-backed integration (require a configured `.env.local` database, e.g. `sessionGuard`, `historicalRecord`, `suspensionSync`), and true E2E (`auth.e2e.js` boots the server + an in-file SMTP sink to exercise register→PIN→verify→login end-to-end).
- New business logic: add a focused test file in the matching style in the same change.

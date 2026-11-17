# HRIS Loophole & Bug Audit

**Date:** 2026-11-09
**Branch audited:** `backend` (working tree included the uncommitted Security Passcode lockout work)
**Scope:** backend trust boundary, every route/controller, DB-state machine, file storage, logging, frontend auth/lock/API layer, both test suites
**Method:** source reading, one targeted Express 5 reproduction harness, `node tests/passcodeLockout.test.js`, `node --test tests/securityPasscodeLockout.test.mjs`, `cd frontend && npm test`
**Changes made:** the findings marked ✅ below were fixed in place on 2026-11-09 (each entry links its fix). No migrations were run and no git operations were performed; pre-existing uncommitted work was left untouched.

> Severity key: 🔴 Critical (security / irreversible data loss) · 🟠 High · 🟡 Medium · 🟢 Low / latent
> Status key: **✅ Fixed** = code changed and confirmed (test/build/static check listed in §Fix verification) · **✅ Closed** = resolved by a documented decision without changing behavior

---

## Summary

| # | Severity | Finding | Primary location |
|---|---|---|---|
| 1 | 🔴 | ~~Trash purge has no server-side passcode/password~~ **✅ Fixed 2026-11-09** | `backend/routes/employeeRoutes.js`, `recordStateController.js`, `utils/passcodeGuard.js` |
| 2 | 🔴 | ~~Pre-registration account takeover (pending password never replaced)~~ **✅ Fixed 2026-11-09** (ordering caveat noted) | `backend/middleware/auth.js` |
| 3 | 🔴 | ~~Certificate deletion always returns 400 (body parser order)~~ **✅ Fixed 2026-11-09** | `backend/app.js`, `routes/auditHistoryRoutes.js` |
| 4 | 🔴 | ~~Clear-certificate-history needs only the word "DELETE"~~ **✅ Fixed 2026-11-09** | `controllers/auditHistoryController.js` |
| 5 | 🔴 | ~~Password change/reset does not revoke other sessions~~ **✅ Fixed 2026-11-09** | `utils/sessionStore.js`, `middleware/auth.js`, `routes/accountRoutes.js` |
| 6 | 🟠 | ~~Passcode lockout bypassable via change-passcode endpoint~~ **✅ Fixed 2026-11-09** | `routes/securityPasscodeRoutes.js` |
| 7 | 🟠 | ~~Lockout counter is a lost-update race~~ **✅ Fixed 2026-11-09** | `routes/securityPasscodeRoutes.js` |
| 8 | 🟠 | ~~Email PIN verification has no rate limit + non-atomic attempt cap~~ **✅ Fixed 2026-11-09** | `middleware/auth.js` |
| 9 | 🟠 | ~~Dev lockout bypass is live in this environment~~ **✅ Fixed 2026-11-17** | `backend/routes/securityPasscodeRoutes.js` |
| 10 | 🟠 | ~~Audit trail can be forged/polluted (`X-Actor`, system-logs)~~ **✅ Fixed 2026-11-09** | `utils/auditActor.js`, `employeeController.js`, `activityLogController.js` |
| 11 | 🟠 | ~~Account enumeration contradicts documented policy~~ **✅ Closed 2026-11-09 — docs corrected, behavior kept** | `middleware/auth.js`, `docs/SECURITY_RULES.md` |
| 12 | 🟠 | ~~Certificate file/history integrity (4 defects)~~ **✅ Fixed 2026-11-09** | `controllers/auditHistoryController.js`, `utils/recordFileStore.js` |
| 13 | 🟠 | ~~Audit-trail purge has no guard and is non-transactional~~ **✅ Fixed 2026-11-09** | `controllers/activityLogController.js`, `routes/activityLogRoutes.js` |
| 14 | 🟡 | ~~`PUT /employees/:id` can double-assign a plantilla item~~ **✅ Fixed 2026-11-09** | `controllers/employeeController.js` |
| 15 | 🟡 | ~~`PUT /employees/:id` is not transactional~~ **✅ Fixed 2026-11-09** | `controllers/employeeController.js` |
| 16 | 🟡 | ~~Raw DB errors leak in 66 responses~~ **✅ Fixed 2026-11-09** | six controllers |
| 17 | 🟡 | ~~Notification pagination params unvalidated~~ **✅ Fixed 2026-11-09** | `controllers/notificationController.js` |
| 18 | 🟡 | ~~Any user can trigger the full maintenance sweep~~ **✅ Fixed 2026-11-09 — token-gated (no role system exists)** | `routes/notificationRoutes.js`, `controllers/notificationController.js` |
| 19 | 🟡 | ~~Email-change/reset tokens written to logs~~ **✅ Fixed 2026-11-09** | `middleware/requestLogger.js` |
| 20 | 🟡 | ~~App lock is cosmetic on the server~~ **✅ Closed 2026-11-09 — documented as UI-only** | `components/SecurityPasscodeGate.jsx`, `docs/SECURITY_RULES.md` |
| 21 | 🟡 | ~~Purge dialogs misreport lockout~~ **✅ Fixed 2026-11-09** | `context/SecurityPasscodeContext.jsx`, purge dialogs |
| 22 | 🟡 | ~~Frontend crashes when `VITE_API_URL` is unset~~ **✅ Fixed 2026-11-09** | `frontend/src/api/apiBase.js` |
| 23 | 🟡 | ~~Migration instructions wrong; required migration undocumented~~ **✅ Fixed 2026-11-09** | `README.md`, `AGENTS.md` |
| 24 | 🟡 | ~~Soft delete can orphan an archived record~~ **✅ Fixed 2026-11-09** | `controllers/employeeController.js` |
| 25 | 🟡 | ~~"Append-only" service history is editable/deletable~~ **✅ Fixed 2026-11-09 — audited corrections + voiding** | `controllers/employeeController.js`, `migrations/migrate_service_record_corrections.js` |
| 26 | 🟡 | ~~Lookup writes have no authorization/validation/audit~~ **✅ Closed 2026-11-10 — dead write API removed** | `routes/lookupRoutes.js`, `controllers/lookupController.js` (deleted) |
| 27 | 🟡 | ~~Contract update validation gaps~~ **✅ Fixed 2026-11-10 — full field rules + period ordering** | `middleware/validators.js`, `employeeController.js` |
| 28 | 🟡 | Unbounded list endpoints — **dead duplicate removed 2026-11-10; pagination/exports open** | `employeeController.js`, `recordStateController.js` |
| 29 | 🟡 | 20 failing frontend tests hide drift | `frontend/tests/` |
| 30–37 | 🟢 | Hardening and hygiene items | see §Low |
| 38 | 🔴 | Google OAuth callback redirect origin derived from request headers | see §Google Sign-In audit |
| 39 | 🟠 | ~~Google sign-in/link overwrites manually edited profile names~~ **✅ Fixed 2026-11-17** | see §Google Sign-In audit |
| 40 | 🟠 | Packaged (Electron) Google flow is dev-only (hardcoded localhost URIs) | see §Google Sign-In audit |
| 41 | 🟠 | No rate limiting on `/api/auth/google`, `/google/callback`, `/google/status` | see §Google Sign-In audit |
| 42 | 🟡 | Session not regenerated on Google login (session-fixation hardening) | see §Google Sign-In audit |
| 43 | 🟡 | Only one OAuth flow per session (state overwrite) | see §Google Sign-In audit |
| 44 | 🟡 | New-Google-user creation race answers a generic failure | see §Google Sign-In audit |
| 45 | 🟢 | ~~Stale `provider_email` after a login-email change~~ **✅ Fixed 2026-11-17** | see §Google Sign-In audit |
| 46 | 🟢 | ~~Password-less Google accounts: unlink guidance~~ **✅ Fixed 2026-11-17** | see §Google Sign-In audit |
| 47 | 🟢 | ~~localStorage profile cache survives sign-out~~ **✅ Fixed 2026-11-17** | see §Google Sign-In audit |
| 48 | 🟢 | ~~Nonce check is conditional~~ **✅ Fixed 2026-11-17** | see §Google Sign-In audit |
| 49 | 🟢 | ~~Backend JSON errors render raw inside the Electron auth window~~ **✅ Fixed 2026-11-17** | see §Google Sign-In audit |

---

## 🔴 Critical

### 1. Trash purge has no server-side passcode or password — permanent deletion is one authenticated request

**Status: ✅ Fixed 2026-11-09.** The three endpoints now require the signed-in user's Security Passcode in the request body and re-verify it server-side (`middleware/requirePasscode.js` → `utils/passcodeGuard.js`) before any row is read for deletion, behind a per-user 20/15-minute limiter. The guard shares the unlock screen's lockout policy (`utils/passcodeLockout.js`), returns 400 missing / 401 incorrect / 409 no passcode / 423 locked with `lockedUntil` + `remainingSeconds`, and counts attempts in one SQL statement so parallel guesses cannot lose increments. The frontend forwards the already-confirmed passcode with the purge call (`purgeTrash(scope, passcode)`, `purgeTrashSelected(ids, passcode)`, `purgeEmployee(id, passcode)`). Regression test: `backend/tests/purgePasscodeGuard.test.js`.

**Where:** `backend/routes/employeeRoutes.js:48–53` (the comment states the passcode "is not part of the purge payload"), `backend/controllers/recordStateController.js` — `purgeTrashSelected`, `purgeTrash`, `purgeEmployee`; frontend `SecurityPasscodeConfirmDialog.jsx` / `TrashCleanupDialog.jsx` verify the passcode in a separate call, then call the purge endpoint without any proof.

**Mechanism:** `POST /api/employees/state/trash/purge` (scope `all`), `POST /api/employees/state/trash/purge-selected` and `DELETE /api/employees/:id/permanent` are guarded only by `requireSession`. Any tool (curl, devtools console on an already-unlocked page, a replayed cookie) can irreversibly delete personnel plus `service_record` and contract history with no secret at all.

**Impact:** destroys the system's most valuable data; also makes the app lock meaningless for the most destructive action. It contradicts the project's own rule that frontend confirmations are UX only and the server must re-check anything critical.

**Fix:** require `passcode` (or password) in the purge payload and bcrypt-compare it server-side, the way `deleteCertificate` does; or issue a short-lived server-side "recently verified" session grant (TTL 2–5 minutes) after `/security-passcode/verify` and require it on purge. Add a rate limiter and an audit row.

---

### 2. Pre-registration account takeover in the email-verification flow

**Status: ✅ Fixed 2026-11-09 (primary path).** The pending branch of `registerForAddress` now bcrypt-hashes the submitted password and writes `password_hash` together with the new PIN/try-reset in one UPDATE (`backend/middleware/auth.js`). The 200 and 503 responses tell the user the password was updated; 429 (cooldown / 5-code cap) and 409 (already registered) paths write nothing. Regression test: `backend/tests/pendingRegistrationPassword.test.js` (4/4) asserts the stored hash matches the newly submitted password and that active/rate-limited paths are untouched.

**Residual limitation:** a hostile registration that arrives *after* the legitimate one but *before* verification still supplies the password that activation uses (last-writer-wins). Fully closing that ordering race requires the verify step to accept/set the password at activation; logged in `docs/PROJECT_KNOWLEDGE.md`.

**Where:** `backend/middleware/auth.js:174–230` (`registerForAddress`), specifically the pending-account branch (line ~180: *"never touching the stored password"*).

**Mechanism:** if a `pending_verification` row already exists for an address, re-registration only re-issues the PIN; `password_hash` stays whatever the **first** registrant set. So:

1. Attacker registers `victim@agency.gov` with the attacker's password (knowing only the address).
2. The victim receives "verify your account", or later tries to register and gets *"This registration is still pending. We sent a new 6-digit verification code"* — their chosen password is silently discarded.
3. The victim enters the PIN (they own the inbox). The account becomes `active` with the **attacker's** password.
4. The attacker logs in as the victim; the victim cannot log in with the password they typed.

**Impact:** full account takeover of any known email address, plus confusing lockout of legitimate users.

**Fix:** on re-registration of a pending address, **replace** `password_hash` (ownership was never proven, so the old hash is untrusted), or store the hash only after verification. Tell the user the password was replaced.

---

### 3. Certificate deletion is completely broken (verified empirically)

**Status: ✅ Fixed 2026-11-09.** Both DELETE routes now run their own `express.json({ limit: '100kb' })` parser (`smallJson` in `routes/auditHistoryRoutes.js`) after the rate limiter and before the controller, so `req.body` is populated while the router stays mounted before the global parser (the 60 MB parser remains on the POST only). Pre-fix, both handlers answered 400 unconditionally. Regression test: `backend/tests/certificateDeleteBody.test.js` (2/2), which recreates the `app.js` mount order with the real router and asserts the controller receives `{ password }` and `{ confirmation: 'DELETE' }`.

**Where:** `backend/app.js:91` mounts `auditHistoryRoutes` **before** `express.json()` at line 93; the DELETE handlers in `routes/auditHistoryRoutes.js:31–32` have no body parser (only the POST gets `largeJson`).

**Mechanism:** for `DELETE /api/certificates/:id` and `DELETE /api/employees/:id/certificates`, `req.body` is `undefined`, so `verifySessionPassword` (`controllers/auditHistoryController.js:382`) always answers `400 "The current password is required."`, and `clearEmployeeCertificates` always answers `400 "Type DELETE to confirm clearing the certificate history."`.

Reproduced locally with the project's Express version and this exact mount order — response body:

```json
{"bodyType":"undefined","body":null}
```

`frontend/src/components/CertificateHistory.jsx:210` calls this endpoint, so the UI delete action can never succeed.

**Fix:** give those two routes `express.json({ limit: '100kb' })` (or mount the audit router after the global parser and keep the 60 MB parser on the POST).

---

### 4. Clearing an employee's certificate history needs only the word "DELETE"

**Status: ✅ Fixed 2026-11-09.** `clearEmployeeCertificates` now calls the same `verifySessionPassword` as single-record deletion, after the typed-word intent check and before any row is read: missing password → 400, wrong → 401 (`INCORRECT_PASSWORD`), correct word + password → clear. No frontend caller exists for the endpoint, so no UI change was needed. Regression test: `backend/tests/clearCertificateHistoryGuard.test.js` (4/4).

**Where:** `backend/controllers/auditHistoryController.js:467–473` (`clearEmployeeCertificates`).

**Mechanism:** the single delete requires the account password (good); the bulk clear requires only `confirmation === 'DELETE'`. Once issue #3 is fixed, a hijacked session can wipe an employee's entire certificate ledger in one call. It has no limiter of its own — it shares the 10/15-minute delete bucket with the single delete.

**Fix:** require the current password/passcode like the single delete, or retire the endpoint (no frontend caller exists today). **Applied:** password requirement (word retained as intent confirmation).

---

### 5. Password change/reset does not revoke existing sessions

**Status: ✅ Fixed 2026-11-09.** `utils/sessionStore.js` gained `destroyUserSessions(userId, { exceptSessionId })`, which selects live `hris_sessions` rows and deletes those whose JSON payload carries the matching `passport.user` (malformed rows are skipped). `/change-password` revokes every session except the caller's own browser; `/reset-password` revokes all of the account's sessions. Both log the revoked count. Regression test: `backend/tests/sessionRevocation.test.js` (5/5). No schema change was needed — the user id was already inside the session payload, so the `user_id` column suggested below was unnecessary.

**Where:** `backend/middleware/auth.js` `/reset-password` (~line 585) and `backend/routes/accountRoutes.js` `/change-password` update only `password_hash`. Only `/logout` calls `req.session.destroy()` (`middleware/auth.js:617`). `hris_sessions` (`utils/sessionStore.js`) has no `user_id` column, so per-user revocation is not possible.

**Impact:** the classic remediation "reset the password to kick the attacker out" does not work — a stolen httpOnly cookie stays valid for up to 7 days, through password resets, password changes and passcode changes. There is also no "sign out everywhere".

**Fix:** add `user_id` (and optionally `created_at`, `user_agent`) to `hris_sessions` via an idempotent migration and delete that user's rows on password change/reset (and optionally on passcode change), keeping the current session if desired.

---

## 🟠 High

### 6. The DB passcode lockout is bypassable through the change-passcode endpoint

**Status: ✅ Fixed 2026-11-09.** `PUT /api/account/security-passcode` now honours the same DB lockout as `/verify`: a locked account gets 423 with `lockedUntil`/`remainingSeconds` before the bcrypt comparison, wrong `currentPasscode` answers increment the shared counter and return 423 when they tip the threshold, an expired lockout is cleared first, and a successful change resets the counter plus `security_passcode_locked_until` in the same UPDATE. Accounting uses the new atomic `recordFailedAttempt(db, userId)` in `utils/passcodeLockout.js`, so parallel guesses cannot lose increments. The dev bypass is honoured on this path too (compare only, no counting). Regression test: `backend/tests/passcodeChangeLockout.test.js` (6/6).

**Where:** `backend/routes/securityPasscodeRoutes.js:288` (`PUT /security-passcode`).
`currentPasscode` is bcrypt-compared with **no lockout check and no attempt accounting** — only `/verify` honours `security_passcode_locked_until`. A locked-out attacker keeps guessing at 10 attempts / 15 minutes via PUT, and incorrect guesses are reported per field.
**Fix:** apply the same `getLockoutInfo` / `countFailedAttempt` logic to PUT. **Applied:** lockout check + atomic attempt accounting.

### 7. Lockout counter is a lost-update race (lockout can be evaded by concurrency)

**Status: ✅ Fixed 2026-11-09.** The verify failure path now calls the same `recordFailedAttempt(pool, userId)` used by change-passcode and the destructive-action guard: one UPDATE does `failed_attempts + 1` and the `IF(failed_attempts + 1 >= 20, NOW() + INTERVAL 15 MINUTE, locked_until)` decision, then reads the row back for the response. No JS-computed absolute count is written anymore. Regression test: `backend/tests/passcodeVerifyConcurrency.test.js` (4/4) uses a read barrier so two requests hold the same stale snapshot before both write — the final count is start+2, where the old code produced start+1.

**Where:** `backend/routes/securityPasscodeRoutes.js:206–262`.
The flow is read row → `bcrypt.compare` → write `security_passcode_failed_attempts = <JS-computed value>`. N parallel wrong attempts read the same count and write the same number, so 20+ simultaneous guesses may increment the counter once. The "expired lockout" clear is also outside the compare.
**Fix:** make it atomic, e.g. `UPDATE users SET failed_attempts = failed_attempts + 1, locked_until = IF(failed_attempts + 1 >= 20, NOW() + INTERVAL 15 MINUTE, locked_until) WHERE id = ?`, then read the result back. **Applied:** exactly that, via `utils/passcodeLockout.js` `recordFailedAttempt`.

### 8. Email-PIN verification has no rate limit and a non-atomic attempt cap

**Status: ✅ Fixed 2026-11-09.** `/api/auth/verify-email` now has `emailVerifyLimiter` (30 requests / 15 min per IP, matching the other credential routes) and enforces the 5-attempt cap inside the UPDATE: `SET verification_attempts = verification_attempts + 1 WHERE id = ? AND verification_attempts < 5`, answering 429 when `affectedRows === 0`. Parallel guesses that all read 4 can therefore advance the count only once. Regression tests: `backend/tests/emailPinAttemptCap.test.js` (4/4, including a forced two-request interleaving at 4 attempts) and `backend/tests/emailPinRateLimit.test.js` (1/1, 31st request throttled).

**Where:** `backend/middleware/auth.js:372` (`POST /auth/verify-email`).
It is the only auth endpoint without a limiter (login/register/forgot/resend all have one), and the cap is read-then-increment (`auth.js:419–426`). Parallel requests can exceed the 5-attempt limit per code; with 6 digits that becomes an effectively unbounded online brute force of a pending account.
**Fix:** conditional atomic increment (`... = verification_attempts + 1 WHERE id = ? AND verification_attempts < 5`, check `affectedRows`) plus a per-address/IP limiter. **Applied:** both.

### 9. The dev lockout bypass is live in this environment

Running `node tests/passcodeLockout.test.js` printed:

```
passcode_lockout_bypass_enabled {"email":"<a real gmail address>","note":"DEV ONLY — remove PASSCODE_LOCKOUT_BYPASS_EMAIL before deploying"}
```

`backend/.env.local` therefore has `PASSCODE_LOCKOUT_BYPASS_EMAIL` set — exactly what `docs/SECURITY_RULES.md` says must never happen in a deployment. That account can brute-force its passcode forever and (issue #1) then wipe data.
**Fix:** remove the variable locally; additionally gate the code on `NODE_ENV !== 'production'` and refuse to start with it outside dev.

**Status: ✅ Fixed 2026-11-17.** `PASSCODE_LOCKOUT_BYPASS_EMAIL` is now ignored (and treated as unset) when `NODE_ENV === 'production'`, and setting it in production is a fatal startup error (the module throws at load). In dev the bypass still works as before. The local value in `backend/.env.local` is the user's own concern and is not committed (gitignored); the code no longer honours it outside dev.

### 10. Audit trail can be forged or polluted

**Status: âœ… Fixed 2026-11-09.** All audit attribution now goes through `resolveAuditActor(req.user)` (`utils/auditActor.js`): every `X-Actor` read in `employeeController`, `recordStateController` (the helper already preferred the session but still fell back to the header), `retirementSettingsController`, `activityLogController` and `purgeHistory` is gone, and `auditHistoryController` already followed the same rule. `resolveAuditActor` uses session name -> first/last name -> email -> `'System'`, truncated to 150 chars. `POST /api/system-logs` now accepts only `CLIENT_REPORTED_ACTIONS` (currently `user logged in`) and always attributes the row to the signed-in user: unknown actions get 400 with no insert. Regression test: `backend/tests/auditAttribution.test.js` (4/4), including a spoofed `X-Actor` header that does not reach the INSERT.

`req.headers['x-actor']` is used as the audit actor in `controllers/employeeController.js:746, 831, 1501, 1584, 1714, 1842, 2185, 3329, 3378, 3443, 3500`, `controllers/recordStateController.js:77`, `controllers/activityLogController.js:288`. `apiFetch` fills it from `localStorage` (`frontend/src/utils/logger.js`), so it is trivially spoofable. `POST /api/system-logs` (`activityLogController.js:160`) lets any session insert arbitrary `system_log` rows.
`actorOf()` in `recordStateController` / `auditHistoryController` shows the correct pattern (session first, header never trusted).
**Fix:** derive the actor exclusively from `req.user`; restrict `system_log` actions to a server allow-list.

### 11. User enumeration contradicts the documented policy

**Status: ✅ Closed 2026-11-09 — documentation corrected; register behavior intentionally kept.** `POST /api/auth/register` really does distinguish unknown (201), pending (200/503 refresh) and active/verified (409) addresses. Rather than degrade duplicate-registration UX with a uniform answer, `docs/SECURITY_RULES.md` now states the enumeration plainly and the trade-off behind it, and `docs/BACKEND_GUIDE.md` points at that note. No code changed; if the policy later requires non-enumeration, the fix is the uniform "check your inbox" response described below.

`POST /auth/register` answers `409 "This email address is already registered."` for active/verified accounts (`middleware/auth.js:194–197`), while `docs/SECURITY_RULES.md` states registration responses do not reveal whether an email exists.
**Fix:** uniform response ("check your inbox"), or correct the doc — but the enumeration is real. **Applied:** doc correction (behavior unchanged).

### 12. Certificate file/history integrity (four defects)

**Status: ✅ Fixed 2026-11-09.** (1) Single delete now commits the row + audit deletion first, then unlinks the file; a failed unlink logs `certificate_file_cleanup_failed` and still succeeds, while a failed transaction leaves the file untouched. (2) Clear-history resolves the files first, commits all row deletions, and only then removes the files, logging any unlink failures (`filesRemoved`/`fileCleanupFailures`). (3) `certificateByRequestKey(requestKey, personnelId)` now filters by `personnel_id`; a key owned by another employee is answered `409 REQUEST_KEY_CONFLICT` instead of returning that row, and the per-employee file namespace prevents overwriting the other employee's document. (4) `storedNameFor` hashes the key (`sha256.slice(0,40)`) instead of sanitising it, so `coe-ab-12` and `coeab12` no longer collide while retries remain deterministic. Existing rows keep their recorded `stored_name`, so reads are unaffected. Regression test: `backend/tests/certificateIntegrity.test.js` (10/10).

Files: `controllers/auditHistoryController.js`, `utils/recordFileStore.js`.

- `deleteCertificate` unlinks the PDF **before** the DB transaction (`:431`): if the delete/commit fails, the row survives but the document is gone forever.
- `clearEmployeeCertificates` unlinks every file inside the transaction (`:489`) before the SQL; any later failure rolls back rows but leaves the files deleted.
- `certificateByRequestKey` (`:191`) matches on `request_key` alone, **not** `personnel_id`: a duplicate or replayed key returns another employee's certificate record (name + metadata).
- `saveStoredFile` derives the filename from the user-supplied `requestKey` via `safeStem` (`recordFileStore.js:32–44`), so two different keys that differ only in punctuation (`coe-ab-12` vs `coeab12`) collide and overwrite each other's stored PDF.

**Fix:** DB-first then file (or soft-delete + sweeper); scope the idempotency key by employee; hash the key instead of sanitising it. **Applied:** DB-first, employee-scoped lookup, hashed names.

### 13. Audit-trail purge has no guard and is non-transactional

`POST /api/activity-logs/purge` (`routes/activityLogRoutes.js:20`, `controllers/activityLogController.js:282–321`) deletes `audit_log` and `system_log` for any signed-in user with `{ scope: 'all' }` — no password, no passcode, no role — and the two `DELETE`s are independent statements (partial purge if the second fails). The "who cleaned up history" row is written afterwards, best-effort. Same critical-action rule as #1/#4. The `scope: 'before'` value is an arbitrary string compared against `DATE(created_at)` and surfaces raw MySQL errors.

**Fix:** the route now requires the Security Passcode (`requirePasscodeForDestructiveAction`, shared DB lockout, per-user limiter) and validates `before` via `normalizeBeforeDate`; both DELETEs plus the cleanup log commit in one transaction with rollback, and failures return a generic 500.

---

## 🟡 Medium

### 14. `PUT /employees/:id` can double-assign a plantilla item

`controllers/employeeController.js:1726+` checks only that the plantilla row *exists* (`:1776`) before repointing `official_employment` (`:1785`). `findPlantillaOccupant` is used by create (`:1446`) and restore (`recordStateController.js:526`) but not here. The UI sends plantilla changes through the promotion flow, so this is currently API-only — but any caller can put two active officials on the same item, which later blocks restores and corrupts occupancy statistics.

**Fix:** `updateEmployee` re-reads the plantilla row `FOR UPDATE` and calls `findPlantillaOccupant` inside the transaction; a conflict returns 409 naming the occupant before any repoint.

### 15. `PUT /employees/:id` is not transactional

Same function: the personnel row UPDATE commits, then the plantilla/eligibility steps can return `400/404`, leaving the profile half-saved with an error response. `updateContractEmployee` correctly uses a transaction; this path does not.

**Fix:** the whole update runs on one connection inside a transaction; every early return rolls back, the connection is released in `finally`, and failed commits return a generic 500 (details logged). Covered by `tests/updateEmployeeTransaction.test.js`.

### 16. Raw SQL/internal errors leak to clients in 66 responses

`res.status(500).json({ error: err.message })` count per controller:

| Controller | Occurrences |
|---|---|
| `employeeController.js` | 32 |
| `recordStateController.js` | 15 |
| `notificationController.js` | 6 |
| ~~`lookupController.js`~~ (file removed 2026-11-10) | 4 |
| `auditHistoryController.js` | 4 |
| `activityLogController.js` | 4 |
| `organizationalUnitController.js` | 1 |

Docs only flag two controllers. The real breadth leaks table/column names, SQL fragments and internal state.

**Fix:** every 500 path logs `formatError(err)` and returns a fixed, action-specific message. An error's own message is surfaced only when the code set an explicit `status` or known error type (`PlantillaConflictError`, `DuplicateTinError`); bulk import uses the same allow-list (`safeBulkRowMessage`). Remaining `err.message` uses are all `err.status`-gated or a tagged 409.

### 17. Notification pagination parameters are unvalidated

`controllers/notificationController.js:39, 61`: `parseInt(req.query.limit) || 100`, offset likewise, fed straight into `LIMIT ? OFFSET ?` (`utils/notificationService.js:195, 218`). `?limit=-1` produces a MySQL syntax error → 500 with the raw message; a huge limit/offset allows expensive scans.
**Fix (done):** `parsePagination` accepts only integers — `limit` is clamped to `1..200` (default 100) and `offset` is `>= 0` (default 0); anything else falls back to the defaults.

### 18. Any signed-in user can trigger the whole maintenance sweep

`POST /api/notifications/maintenance/trigger` (`routes/notificationRoutes.js:22`, `notificationController.js:141`): no role check, no limiter; the only guard is an in-memory per-process boolean (`services/hrMaintenanceService.js:20`). Repeated calls cause repeat emails/notifications and heavy queries. `triggeredBy: req.user?.username` never resolves, so the execution record always said `'manual'` (the column is in fact `triggered_by`).

**Fix:** the app has no role system (`role` is always `'user'`), so the route is gated by a server-side token instead: it returns 404 unless `MAINTENANCE_TRIGGER_TOKEN` is set, compares `X-Maintenance-Token` in constant time, and `triggeredBy` now uses the session user's name/email. The unused browser wrapper was removed.

### 19. Email-change/reset tokens are written to logs

`middleware/requestLogger.js:67` logs `query: safeQuery(path)` and `:81` logs `path: req.originalUrl`. `GET /api/account/confirm-email-change?token=<64 hex>` therefore writes a **still-valid** token to stdout / `LOG_FILE`. `utils/logger.js` redacts object **keys**, not string values.
**Fix (done):** `requestLogger.js` masks the values of `token`, `key`, `secret`, `password`, `passcode` and `code` query parameters in the start line, the finished-request path, and the error-handler path.

### 20. The app lock is purely cosmetic on the server

`frontend/src/components/SecurityPasscodeGate.jsx` hides children with `hidden` / `inert`; the session stays fully authorised. Removing the attribute, calling `/api/*` directly, or using another tab on the same cookie bypasses the lock entirely. For "protect the desk while unattended", the passcode does nothing against someone with devtools; for destructive actions it is also the only gate (#1).
**Closed by documentation (2026-11-09):** the gate comment, `docs/SECURITY_RULES.md` and `docs/FRONTEND_GUIDE.md` now state it is a UI convenience, not server-side authorization, and that sensitive endpoints must re-verify the passcode themselves. A server-side `locked` session flag was not added — it would change the session model and was not required to close the finding.

### 21. Purge dialogs misreport lockout

`frontend/src/context/SecurityPasscodeContext.jsx:141–144` (`verifyPasscode`) returns only `result.ok`, discarding `locked` / `lockedUntil`. After a lockout the purge dialogs display "Incorrect Security Passcode" and keep the confirm button enabled instead of showing the 15-minute countdown the unlock screen supports.

**Fix:** `verifyPasscode` now returns `{ ok, locked, lockedUntil }` and records the lockout in the context. `HistoryCleanupDialog`, `TrashCleanupDialog` and `SecurityPasscodeConfirmDialog` share `hooks/useLockoutCountdown.js`, show the same server-driven countdown as the unlock screen, and disable the field and confirm button while locked.

### 22. Frontend crashes when `VITE_API_URL` is unset

`frontend/src/api/auditHistoryApi.js:3–7` throws at module load; `employeeApi.js:4`, `contractApi.js:3`, `recordStateApi.js:3`, `retirementSettingsApi.js:3`, `loginEmailApi.js:20` have no `/api` fallback (while `authApi`, `historyApi`, `securityPasscodeApi` do). Importing `EmployeeProfile` white-screens the app on a fresh env even though the README documents `/api` as the default.
**Fix (done):** `frontend/src/api/apiBase.js` is the single base-URL source (`VITE_API_URL` or `/api`, trailing slashes trimmed) and all 12 API modules import it; the module-load `throw` blocks are gone.

### 23. Migration instructions are wrong, and a required migration is undocumented

All migrations live in `backend/migrations/` (`ls backend/migrate_*.js` → no matches). But `README.md:117–124` and `AGENTS.md` tell you to run `node migrate_user_preferences.js` from `backend/` → `MODULE_NOT_FOUND` on a clean machine. The README also omits `migrate_user_notifications.js` and the new `migrate_passcode_lockout.js`; without the latter, every passcode verify throws `ER_BAD_FIELD_ERROR` (500) because `security_passcode_failed_attempts` does not exist. (`docs/DATABASE_GUIDE.md` has the correct path — the other docs drifted.)

**Fix:** README setup commands and the directory tree now use `backend/migrations/migrate_*.js` and list all ten migrations in order, flagging `migrate_passcode_lockout.js` as required and `migrate_remove_export_logs.js` as destructive/optional. `AGENTS.md` uses the corrected path.

### 24. Soft delete can orphan an archived record

`DELETE /employees/:id` (`controllers/employeeController.js:1692–1705`) sets `deleted_at` without clearing `archived_at`. An archived record deleted through the API then matches **neither** the Archive list (`deleted_at IS NULL`) nor the Trash list (`archived_at IS NULL`) — invisible in the UI and impossible to purge; only `POST /restore` by ID recovers it. The normal UI path (`POST /trash`) clears `archived_at`, so this is a latent state-machine hole.

**Fix:** `DELETE /employees/:id` now sets `deleted_at = NOW(), archived_at = NULL`, so the record appears in the Trash list and can be purged; documented in `docs/DATABASE_GUIDE.md`.

### 25. "Append-only" service history is editable and deletable

Docs (`docs/DATABASE_GUIDE.md`, `docs/SECURITY_RULES.md`, `AGENTS.md`) call `service_record` append-only, but `PUT /employees/:id/service-record/:srId` rewrites dates/designation/salary in place (`controllers/employeeController.js:2348–2400`) and `DELETE …/service-record/:srId` physically removes rows (`:2452+`). Only the Original Appointment flag is protected.

**Fix (2026-11-09):** corrections are allowed only as auditable data fixes, and nothing is physically deleted.
- `PUT` now requires `reason` (5–255 chars), locks the row, rejects a voided entry (409), rejects active-date overlaps when dates change (409), and writes old/new values, reason, session actor and timestamp to the new `service_record_audit` table in the same transaction.
- `DELETE` answers `405`; the new `POST /employees/:id/service-record/:srId/void` sets `voided_at`/`voided_by`/`void_reason`, audits it, moves the Original Appointment flag to the earliest remaining active row and reopens the latest active entry when the open row was voided.
- Every ledger read filters `voided_at IS NULL` (current-appointment join, derived step, promotion baseline, history, suspensions, dashboard promotions, mandatory-retirement job), so voided rows never influence current data. Employment changes/promotions/renewals still append through their existing endpoints.
- Migration `migrations/migrate_service_record_corrections.js` adds the columns + audit table (idempotent). Physical deletes remain only in the employee permanent-purge cascade and suspension mirror cleanup.

### 26. Lookup writes have no authorization, validation or audit

`controllers/lookupController.js` (`POST/PUT/DELETE /api/lookups/:key[/:id]`, `/bulk`): any session can rename or delete shared reference rows (positions, operating units, employment statuses) with no `audit_log` entry; FK failures are echoed raw; `/bulk` has no cap on `values`.

**Closed (2026-11-10) — the write API was dead code and has been removed.** Its only consumer was `frontend/src/pages/DropdownOptionPage.jsx` (`/dropdown-options`), deleted on 2026-08-07 in `34a292d`; the API client (`lookupApi.js`), `DropdownCard.jsx`, the backend router/controller and the lookup validators were left behind, but nothing in the current frontend calls them. Lookup tables are read-only reference data served through `GET /api/employees/dropdowns`, so hardening an unused mutation surface made less sense than deleting it:
- Removed `backend/routes/lookupRoutes.js`, `backend/controllers/lookupController.js`, the lookup rules in `backend/middleware/validators.js`, and the router mount in `backend/app.js`; `POST/PUT/DELETE /api/lookups/*` now answer 404.
- Removed the orphaned frontend `api/lookupApi.js` and `components/DropdownCard.jsx`, plus the uncommitted `migrate_lookup_audit.js` / `lookup_audit` audit table that only those writes used.
- The service-record importer previously said "Please add them via Settings first" for unknown statuses, although that Settings screen no longer exists; it now asks the user to change those rows to an existing status and import again.
- The original "FK failures are echoed raw" claim no longer applied: `deleteLookup` already mapped FK errors to a 409, and generic 500 bodies landed in `e108bf4`.

### 27. Contract update validation gaps

`updateContractEmployeeRules` (`middleware/validators.js`) validates only `civil_status`, `tin_id` and `position`. `email` / `contact_number` are written unchecked (`employeeController.js:655–672`) → invalid/overlong values become 500s or silent truncation; `contractEmploymentTypeId` is accepted on other paths without an allow-list check.

**Closed (2026-11-10) — every writable contract field is now validated.** The endpoint writes names, `sex`, `date_of_birth`, `citizenship`, `email`, `contact_number`, contract dates, `separation_cause` and `eligibility`, but only three keys had rules. Added to `updateContractEmployeeRules`: first/last name required when carried, optional middle name, sex/citizenship allowlists, date of birth (real calendar date, 1900+, not future), email format/length (254), PH mobile format, ISO dates, separation-cause length (255), eligibility length (150) — all conditional so a single-field edit never re-validates an untouched legacy value. The controller now also rejects an inverted period (`date_to < date_from`) using the effective dates, so editing only one side is checked against the stored side.

The `contractEmploymentTypeId` clause was left as-is by decision: contract records are created through the renewal decision path, not the create/bulk employee endpoints. One live contract contact still carries a legacy 9-character mobile number; the strict mobile rule now surfaces it when that contact box is saved (fix the number with a single-field edit). Covered by `tests/tinCivilStatusValidation.test.js` (29 cases) and `tests/contractProfileSave.test.js` (12 cases).

### 28. Unbounded list endpoints

`GET /employees`, `GET /employees/contract` and the archive/trash lists return **every** row with correlated subqueries and no pagination (`employeeController.js:397+`, `recordStateController.js:26+`). History/notifications cap at 500 client-side. Fine at today's volume; a LAN-wide latency and memory problem as data grows.

**Partially fixed (2026-11-10) — dead duplicate list endpoint removed.** `GET /employees/official` had no caller in the frontend or scripts and was byte-for-byte identical to `GET /employees`; the route and `getAllOfficialEmployees` were deleted, leaving one official-list query.

**Still open (to be fixed):**
- **Pagination/filtering:** neither list endpoint accepts filters, sort or `page`/`pageSize`. The Employees and Contract pages search, filter, sort and "select all filtered" in memory, and exports read the same array — a bare `LIMIT` would silently break all three.
- **Exports:** PDF/XLSX generation runs in the browser over the full list; it needs dedicated server-side endpoints that stream every matching row.
- **Aggregate consumers:** `Dashboard` downloads both full lists just to count/group, and `PositionHistory` downloads the full archived list for name lookups.
- **Archive/trash lists:** `recordStateController.js` lists are also unbounded and add per-row plantilla-occupant subqueries on top of the latest-record joins.
- **Index gap:** `personnel.deleted_at` has no index, and the Trash filter ORs `trashed_at` with `deleted_at`, so it cannot use the existing state indexes cleanly.
- **Measured 2026-11-10 (local DB):** `GET /employees` 135 rows, ~144 ms, 166 KB; `GET /employees/contract` 1 active row, ~8 ms. Per-row payload is ~1.2 KB and cost grows roughly linearly.

### 29. Failing tests hide drift in real UI/assets

**Status: ✅ Fixed 2026-11-17.** Root cause was split: (a) **one real regression** — `DatePicker.jsx` had lost the `selectedDate &&` guard on the month/day/year highlights in commit `df89f40` (CSS cleanup), so the middle option was always highlighted as selected even with no date; the guard is restored (tests now pass again). (b) **all remaining failures were stale tests** asserting pre-redesign behavior, updated to the current intended behavior: TIN exactly-12-digit rule (`tin.js` single source of truth), surname-first → natural name order (`formatEmployeeName`, commit `f9c836a`), birthday rows now print `placeOfAssignment || "Not Specified"` (`ebd856d`), org table redesign headers + 5-column breakdown (`afbfbcd`/`582a4d4`), and the forced Arial font (`bcea985`). The `employeeListExport` failure was a brittle substring assertion (`"Dela Cruz"`) broken by the new name wrapping in the narrow roster column — now matches the printed name head.

Full list: `contractExport` (2), `dashboardReport` (3), `employeeListExport` (1), `exportPreview` (2), `fullDataPdf` (1), `fullDetailsServiceRecord` (2), `organizationalUnitBreakdownLayout` (1), `organizationalUnitPlantillaTable` (2), `profileXLSX` (1), `tinValidation` (5). All fixed 2026-11-17 via the stale-test updates plus the DatePicker guard restore; `cd frontend && npm test` → **370/370 pass**.

---

---

## 🟢 Low / latent

30. ~~**CORS** accepts any `localhost/127.0.0.1/10/8/172.16-31/192.168/16` origin with `credentials: true` (`backend/app.js:24-41`).~~ **✅ Fixed 2026-11-17** — when `CORS_ORIGINS` is set, only those origins are accepted (strict allow-list); otherwise the dev-friendly private-origin behavior is retained. Contained today by `SameSite=Lax`, but CORS is not authorization — prefer setting `CORS_ORIGINS` in any deployment.
31. ~~`POST /api/system-logs` accepts arbitrary `action` / `description` from any user (audit pollution; see #10).~~ **✅ Closed 2026-11-10 — endpoint removed.** After #10 the endpoint accepted only `user logged in`, but the `description` was still client text (self-attributed graffiti), there was no rate limit (any session could flood `system_log` and push real events out of the History page's 500-row window), and storing the client's casing broke the History classifier (`User Logged In` → method `PUT`, module `System`). The sole consumer was the browser reporting its own login, so the writer moved to `POST /auth/login` (`logSystemEvent` + `resolveAuditActor(user)` after `establishSession`), and the route, `createSystemLog`, `CLIENT_REPORTED_ACTIONS` and `frontend historyApi.recordSystemLog` were deleted. Covered by `tests/auditAttribution.test.js` (3/3).
32. `GET /certificates/:id/file` has no employee/ownership scoping — any session can fetch any certificate. Consistent with the session-wide model, but it is PII exposure if a session leaks.
33. ~~`POST /account/security-passcode` (first registration) has no rate limiter; `/security-settings` has none either.~~ **✅ Fixed 2026-11-17** — first-time registration now uses a per-user `registerPasscodeLimiter` (10/15min); `/security-settings` (PUT) already routes through `changeLimiter` (10/15min).
34. ~~`sendResetEmail` can send an email with an **empty** link when `appUrl` detection fails (`buildResetUrl` returns `""`), producing an unusable reset.~~ **✅ Fixed 2026-11-17** — `sendResetEmail` now throws when `buildResetUrl` returns `""`, so the forgot-password route's try/catch surfaces a 500 instead of mailing an empty link.
35. ~~`sessionStore.touch` only extends rows with an explicit `cookie.expires`; "remember me off" sessions are stored with a 7-day fallback TTL (`utils/sessionStore.js:70`), so server rows outlive the browser session cookie.~~ **✅ Fixed 2026-11-17** — browser-session rows now use a 1-day fallback TTL (`BROWSER_SESSION_TTL_MS`) in both `set()` and `touch()`, so orphaned rows are swept within a day.
36. ~~`process.on('unhandledRejection')` keeps the server alive (`server.js`), which can mask real bugs as "log and continue".~~ **✅ Fixed 2026-11-17** — handler now logs with full context and calls `process.exit(1)` so the process manager restarts instead of silently running degraded.
37. ~~Docs hygiene: duplicate `docs/superpowers/specs/` rows in the README docs table, duplicated "Known blockers" section in `docs/CURRENT_STATE.md`, and the `PASSCODE_LOCKOUT_BYPASS_EMAIL` value echoed into logs.~~ **✅ Fixed 2026-11-17** — removed the duplicate README docs-table row and the duplicated "Known blockers" section in CURRENT_STATE.md; the bypass email is no longer echoed to logs (only a dev-only warning).

---

## Google Sign-In / OAuth audit (2026-11-17)

**Scope:** Google OAuth setup reviewed after implementation — `backend/middleware/auth.js` (`/google/status`, `/google`, `/google/callback`, `upsertGoogleLinkForUser`, `createUserFromGoogle`), `backend/utils/googleOAuth.js`, `backend/utils/avatar.js`, `backend/routes/accountRoutes.js` (linked providers / unlink / custom picture), `desktop/main.js` auth window, frontend `authApi.js`/`accountApi.js`.
**Method:** source reading + live DB inspection (`jerickomilig@gmail.com` rows) + reproduction of the name-parsing defect. Statuses below are **Open** unless marked otherwise; nothing changed in this pass.

### 38. 🔴 Google callback redirect origin is derived from request headers

**Status: ✅ Fixed 2026-11-17.** The post-auth redirects now build their base from the allow-listed `saved.redirectUri` origin (`new URL(saved.redirectUri).origin`, via the new `baseOverride` on `safeFrontendRedirect`), falling back to the request-origin base / `APP_BASE_URL`. A Referer/Origin-derived base can no longer bounce the post-auth redirect to a foreign host.

**Where:** `backend/middleware/auth.js` — `frontendOriginFromRequest` (`Origin` → `Referer` fallback) used by `safeFrontendRedirect` on every callback outcome.

**Mechanism:** the success/failure redirect target is built from `req.headers.origin`/`req.headers.referer`. For a browser navigation arriving from Google's authorize endpoint, the `Referer` is `https://accounts.google.com/…` (when not stripped), which would redirect the user to `https://accounts.google.com/dashboard` after a successful sign-in. It currently works most likely because Google sends `Referrer-Policy: no-referrer` on that flow — luck, not design — and the header-derived origin is also a mild open-redirect surface.

**Fix:** build the redirect base from the allow-listed `saved.redirectUri` origin (already stored in the state record), falling back to `APP_BASE_URL`.

### 39. 🟠 Google sign-in/link silently reverts manually edited profile names

**Status: ✅ Fixed 2026-11-17 (option (a): overwrite only on explicit link).** `upsertGoogleLinkForUser` already supported `preferGoogleNames` (true = overwrite when Google provides, false = fill only empty fields). The explicit link path (`/google` mode=link → callback) keeps `preferGoogleNames: true`; the login path (existing linked account) and the concurrent-race fallback now use `preferGoogleNames: false`, so a subsequent Google sign-in keeps manually edited names and only fills gaps. New Google-created accounts still get Google names (via `createUserFromGoogle`).

**Mechanism:** any name edited in Profile Settings is overwritten with the Google profile values (`given_name`/`family_name`/`name`) on the next Google sign-in or re-link. Verified live: manual edits are replaced on the next Google auth.

**Fix (needs a decision):** (a) overwrite only on explicit link, (b) fill only empty fields, or (c) keep current behavior and document it.

### 40. 🟠 Packaged (Electron) Google flow is dev-only in practice

**Status: ✅ Partially fixed 2026-11-17 (2).** The auth window's `doneOrigins` set is now derived from the configured `GOOGLE_REDIRECT_URIS` (plus dev fallbacks and the main window origin) instead of being hardcoded to `localhost:5173`/`127.0.0.1:5173`. Completion detection now also finishes when a redirect carries a `google=` status query param, so a packaged build whose frontend is served from a custom scheme or loopback origin can still complete. A fully packaged build still needs a registered redirect URI pointing at a reachable frontend origin (and, for file:// frontends, a loopback/custom-protocol completion path) before release.

**Where:** `desktop/main.js` — auth-window completion detection uses hardcoded origins (`http://localhost:5173` / `127.0.0.1:5173`) plus main-window origin; redirect URIs allowed by `GOOGLE_REDIRECT_URIS` are dev URIs.

**Mechanism:** a packaged build has no Vite dev server, so the callback URI (`http://localhost:5173/api/auth/google/callback`) never resolves and the auth window can't detect completion — Google sign-in cannot finish in a production build unless custom URIs are registered and the detection logic is made config-driven.

**Fix:** derive allowed origins/redirect URIs from config/env; add a packaged-mode path (loopback redirect or explicit "finish" page the window can detect) before any packaged release.

### 41. 🟠 No rate limiting on the Google OAuth routes

**Status: ✅ Fixed 2026-11-17.** `makePasswordRouteLimiter(30)` buckets added for `/google` (30/15min per IP) and `/google/callback` (30/15min per IP); `/google/status` stays open (cheap, read-only). Same limiter factory as the credential endpoints, so the buckets are per-route (not shared). Closes audit finding #41.

**Where:** `backend/middleware/auth.js` — `/google/status`, `/google`, `/google/callback` have no limiter (login/register/verify/forgot all have one).

**Mechanism:** `/google` triggers token-exchange traffic against Google's token endpoint per callback; unbounded abuse can get the OAuth client throttled/flagged, and `/google/status` is publicly scrapeable.

**Fix:** modest per-IP limiters on `/google` + `/google/callback` (status can stay open or share the bucket).

### 42. 🟡 Session is not regenerated on Google login

**Status: Open — hardening batch.**

**Where:** `backend/middleware/auth.js` — `establishSession` → `req.logIn` without `req.session.regenerate()`.

**Mechanism:** standard session-fixation hardening gap. It pre-exists on the email login path; the Google callback newly creates sessions from an unauthenticated endpoint. SameSite/httpOnly cookies keep exploitation difficult, so this is hardening rather than an exploitable hole.

**Fix:** regenerate the session before `logIn` (ideally on both login paths).

### 43. 🟡 Only one OAuth flow per session

**Status: ✅ Fixed 2026-11-17.** `req.session.googleOAuth` is now a map keyed by the OAuth `state` (instead of a single record that gets overwritten). Entries are pruned by their 10-minute TTL and capped to the newest 5; `redirectFail` and the success path delete only the entry for the current state. Starting a second flow (login tab + link tab, or a retry in another tab) no longer invalidates the first; its callback resolves against its own state record.

**Where:** `backend/middleware/auth.js` — `req.session.googleOAuth = stateRecord` overwrites any in-flight record.

**Mechanism:** starting a second flow (login tab + link tab, or a retry in another tab) invalidates the first; its callback then fails with `invalid_state`. UX annoyance, not a security issue (single-use delete still holds).

**Fix:** store a map of state→record (cap entries, keep the 10-min TTL) or accept the limitation.

### 44. 🟡 Concurrent first Google sign-ins race account creation

**Status: ✅ Fixed 2026-11-17.** `createUserFromGoogle` is now wrapped in try/catch; on `ER_DUP_ENTRY` the loser re-reads the provider link the winner created (`findGoogleProviderLink`), upserts the link, and continues the normal login path. If no provider link exists (email-conflict case), it falls back to `account_exists`. `google_account_created` is logged only on actual creation.

**Where:** `backend/middleware/auth.js` — login-mode branch: "no link + no account by email" → `createUserFromGoogle` outside any lock.

**Mechanism:** two simultaneous first sign-ins for the same new email both pass the existence check; the loser hits `ER_DUP_ENTRY` on `users.email` and the user sees a generic `failed` page instead of being signed in. The unique index on `users.email` and `user_auth_providers (provider, provider_user_id)` prevent duplicates — the only cost is the confusing error.

**Fix:** catch dup-entry, re-read the link, and continue the normal login path.

### 45. 🟢 Stale `provider_email` after a login-email change

**Status: ✅ Fixed 2026-11-17.** `confirm-email-change` now also updates `user_auth_providers.provider_email` for the Google link inside the same transaction, so the settings page shows the new email immediately.

`confirm-email-change` updates `users.email` but not `user_auth_providers.provider_email`; the settings page shows the old Google email until the next Google auth refreshes it. Display-only (link resolution is by `provider_user_id`).

### 46. 🟢 Password-less Google accounts: unlink guidance

**Status: ✅ Fixed 2026-11-17.** The 400 error text now points the user at "Forgot password?" on the login page to set a password first.

Unlinking requires a password; a Google-created account has `password_hash = NULL` and its only path to set one is the forgot-password email flow. The 400 error text ("Set a password for this account before unlinking") is accurate but doesn't tell the user how; consider pointing at forgot-password.

### 47. 🟢 localStorage profile cache survives sign-out

**Status: ✅ Fixed 2026-11-17.** `logout()` now removes `hris_account_profile` from localStorage, and `getMe()` clears it on 401, so a shared desktop never shows the previous account's name/avatar.

`frontend/src/api/accountApi.js` caches the account (`hris_account_profile`) and never clears it on logout; on a shared desktop the next user can briefly see the previous account's name/avatar before `/auth/me` responds.

**Fix:** remove the key on logout (and optionally on 401).

### 48. 🟢 Nonce check is conditional

**Status: ✅ Fixed 2026-11-17.** `verifyGoogleIdToken` now logs a warning when a nonce was sent but the ID token lacks a `nonce` claim, while a present-but-mismatched nonce still throws (fatal).

`verifyGoogleIdToken` skips the nonce comparison if the ID token lacks a `nonce` claim (`if (nonce && payload.nonce && ...)`). We always send `nonce`, and the code-flow replay surface is small, but a missing claim should at least be logged; a mismatch should stay fatal.

### 49. 🟢 Backend JSON errors render raw inside the Electron auth window

**Status: ✅ Fixed 2026-11-17.** The auth window now listens for `did-finish-load` and, when the loaded body parses as JSON with an `error`/`message` field, replaces it with a friendly HTML page (the `did-fail-load` path already rendered HTML).

Backend 4xx JSON (e.g. `{"error":"Invalid Google redirect URI configuration."}`) is displayed as raw JSON in the Google auth window instead of a friendly page. Cosmetic; the did-fail-load path already renders an HTML error page.

### Suggested fix order (Google audit)

1. ~~**#38** — redirect from `saved.redirectUri`.~~ **✅ Done 2026-11-17** (post-auth redirects now use the allow-listed redirect URI origin; `safeFrontendRedirect` gained a `baseOverride`).
2. ~~**#41** — rate limit the three routes.~~ **✅ Done 2026-11-17** (per-IP 30/15-min buckets on `/google` + `/google/callback`; `/google/status` left open).
3. ~~**#39** — name-overwrite policy.~~ **✅ Done 2026-11-17** (option (a): overwrite only on explicit link; login path fills gaps only).
4. **#40** — before any packaged release.
5. ~~**#42/#43/#44** — quick hardening batch.~~ **✅ Done 2026-11-17** (session regeneration on both login paths; state-keyed OAuth flow map with TTL/cap; dup-entry race handled).
6. **#45–#49** — opportunistic.

---

## Verification performed

- **Read** every route, controller, middleware and util relevant to auth/authz, DB writes, file storage, logging, plus the frontend API/context/gate/route layer.
- **Reproduced** the certificate-DELETE body-parsing failure with a minimal Express 5 harness matching `app.js` mount order (result: `req.body === undefined`).
- **Ran** `node tests/passcodeLockout.test.js` (passes — and exposed the live `PASSCODE_LOCKOUT_BYPASS_EMAIL` warning) and `node --test tests/securityPasscodeLockout.test.mjs` (2/2 pass).
- **Ran** `cd frontend && npm test` (20 failures, listed in #29).
- **Did not run** DB-backed backend suites (`auth.e2e.js`, `rememberMeSession.test.js`, …) because they need a disposable database; running them against the configured `.env.local` would write to real data.
- **After the #13–#24 fixes ran** `node tests/updateEmployeeTransaction.test.js` (5/5), `node tests/historyPurgeGuard.test.js` (6/6), `node tests/passcodeLockout.test.js` (pass), `node --check` on every changed backend file, and `cd frontend && npm run build` (passes; the pre-existing chunk-size warning remains). Follow-up tests added for #17/#18/#19: `tests/notificationPagination.test.js` (8/8 — clamp/defaults on both lists), `tests/maintenanceTriggerGate.test.js` (7/7 — disabled, missing/wrong/mismatched token, query/body not accepted, attribution) and `tests/requestLogRedaction.test.js` (2/2 — start + finish lines masked, non-sensitive params preserved).

## Suggested fix order

1. ~~**#1** — server-side proof for the Trash Bin purge endpoints.~~ **✅ Done 2026-11-09.**
2. ~~**#2** — replace the pending-registration password hash (exploitable today).~~ **✅ Done 2026-11-09.**
3. ~~**#3** — parse request bodies on the certificate DELETE routes (broken user-facing feature).~~ **✅ Done 2026-11-09.**
4. ~~**#4** — require the password for clear-certificate-history.~~ **✅ Done 2026-11-09.**
5. ~~**#5** — revoke sessions on password change/reset.~~ **✅ Done 2026-11-09.**
6. ~~**#6** — lockout on the change-passcode endpoint.~~ **✅ Done 2026-11-09.**
7. ~~**#7** — atomic verify attempt counter.~~ **✅ Done 2026-11-09.**
8. ~~**#8** — PIN verify rate limit + atomic attempt cap.~~ **✅ Done 2026-11-09.**
9. **#9** — remove the dev passcode bypass from the local environment before any deployment *(skipped by user)*.
10. ~~**#10** — session-only audit attribution + system-log allow-list.~~ **✅ Done 2026-11-09.**
11. ~~**#11** — account enumeration vs documented policy.~~ **✅ Closed 2026-11-09 by correcting the documentation** (behavior intentionally unchanged).
12. ~~**#12** — certificate file/history integrity.~~ **✅ Done 2026-11-09.**
13. ~~**#13** — guard and transact the audit-trail purge.~~ **✅ Done 2026-11-09.**
14. ~~**#14** — plantilla occupancy check in `PUT /employees/:id`.~~ **✅ Done 2026-11-09.**
15. ~~**#15** — make `PUT /employees/:id` transactional.~~ **✅ Done 2026-11-09.**
16. ~~**#16** — stop raw internal errors in 500 responses.~~ **✅ Done 2026-11-09.**
17. ~~**#17** — clamp notification pagination.~~ **✅ Done 2026-11-09.**
18. ~~**#18** — restrict and attribute the maintenance trigger.~~ **✅ Done 2026-11-09.**
19. ~~**#19** — redact secrets from access logs.~~ **✅ Done 2026-11-09.**
20. ~~**#20** — document the app lock as UI-only.~~ **✅ Closed 2026-11-09.**
21. ~~**#21** — show lockout state in purge dialogs.~~ **✅ Done 2026-11-09.**
22. ~~**#22** — shared frontend API base URL.~~ **✅ Done 2026-11-09.**
23. ~~**#23** — correct migration paths and required list.~~ **✅ Done 2026-11-09.**
24. ~~**#24** — clear `archived_at` on soft delete.~~ **✅ Done 2026-11-09.**
25. ~~**#25** — auditable service-record corrections + voiding (no physical delete).~~ **✅ Done 2026-11-09.**

## Fix verification (#13–#26)

Every entry below was checked after the change; "static" means code inspection plus syntax/build verification, not an automated behavioral test.

| # | Status | Evidence (re-run after the fix) |
|---|---|---|
| 13 | ✅ Fixed | `node tests/historyPurgeGuard.test.js` — 6/6 (passcode required, locked → 423, transactional purge, invalid date, no SQL leak) |
| 14 | ✅ Fixed | `node tests/updateEmployeeTransaction.test.js` — 5/5 (plantilla conflict rolls back and names the occupant) |
| 15 | ✅ Fixed | `node tests/updateEmployeeTransaction.test.js` — 5/5 (commit-once, rollback on every early return, generic 500) |
| 16 | ✅ Fixed | Covered by the two suites above ("a failed commit … never leaks the SQL error", "hides the internal error text"); `node --check` clean on all six controllers + the conditional-message sites inspected |
| 17 | ✅ Fixed | `node tests/notificationPagination.test.js` — 8/8 (clamp, floors, defaults, valid pass-through on both lists) |
| 18 | ✅ Fixed | `node tests/maintenanceTriggerGate.test.js` — 7/7 (404 when unset, wrong/missing/mismatched token, query/body rejected, attribution) |
| 19 | ✅ Fixed | `node tests/requestLogRedaction.test.js` — 2/2 (start + finish lines masked, non-sensitive params preserved) |
| 20 | ✅ Closed | Documentation decision; `node docs/check-docs.mjs` OK. No behavior change, so no runtime test applies |
| 21 | ✅ Fixed | `cd frontend && npm run build` passes and `node --test tests/securityPasscodeLockout.test.mjs` 3/3 (countdown helper); the three dialogs' lockout wiring is **static** — no DOM test exists |
| 22 | ✅ Fixed | `node --test tests/authApi.test.mjs` 14/14 (imports resolve outside Vite) + frontend build passes |
| 23 | ✅ Fixed | `node docs/check-docs.mjs` OK; README/AGENTS paths checked against `ls backend/migrations` |
| 24 | ✅ Fixed | **Static** — SQL inspected (`deleted_at = NOW(), archived_at = NULL`); no automated state-machine test exists |
| 25 | ✅ Fixed | `node tests/serviceRecordCorrections.test.js` — 6/6 (reason required, audit old/new/actor/reason, voided rejected, overlap rejected, void writes no DELETE). Migration/route/controller also `node --check` clean; frontend build passes. The DB-backed `tests/suspensionSync.test.js` edit path was updated for the required reason but was not run (needs a disposable DB). |
| 26 | ✅ Closed | No runtime lookup-write test applies (routes/controller deleted). Verified: `grep -rn "lookups/" backend frontend/src` returns no hits; `node tests/sessionGuard.test.js` 13/13 after swapping the removed route in its guard list; frontend build passes. The draft `lookup_audit` table was dropped with the approved one-time `migrations/migrate_remove_lookup_audit.js` (it refuses to drop a non-empty table). |


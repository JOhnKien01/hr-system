# Security Rules

> Grounded in actual implementation (2026-11-07). 🔴 items are non-negotiable. See also [BACKEND_GUIDE.md](BACKEND_GUIDE.md) and [DATABASE_GUIDE.md](DATABASE_GUIDE.md).

## Authentication

- **Mechanism:** email + password → bcrypt compare (timing-flattened against a static fake hash, generic 401) → passport `req.logIn` → httpOnly session cookie. Sessions are stored **in MySQL** (`hris_sessions` via `utils/sessionStore.js`), cookie sameSite `lax`, 7-day maxAge (`secure` flag only when `SESSION_COOKIE_SECURE==='1'`), remember-me downgrades to a browser-session cookie.
- The frontend holds **no token**; every auth decision is server-side. Route guards only read `GET /api/auth/me`.
- **Credential changes revoke sessions:** `/api/account/change-password` deletes every `hris_sessions` row for the user except the caller's own (`destroyUserSessions(userId, { exceptSessionId: req.sessionID })`); `/api/auth/reset-password` deletes all of them. Rows are matched on `session.passport.user`, so no schema change is involved; malformed session rows are skipped. A rotated password therefore invalidates stolen cookies within one request instead of leaving them valid for the cookie's 7-day lifetime.
- Email verification: 6-digit secure PIN, sha256-hashed at rest, 10-min expiry, ≤5 attempts then 429. `POST /api/auth/verify-email` has its own 30 / 15-minute per-IP limiter (it was the last credential endpoint without one), and the attempt cap is enforced by a conditional UPDATE (`... WHERE verification_attempts < 5`, 429 when `affectedRows === 0`), so parallel guesses cannot exceed 5 per code. Password reset / login-email change: 32 random-byte tokens, sha256-hashed, 1-hour TTL, single-use, serialized per-address with `GET_LOCK`.
- **Pending registrations are refreshed, not trusted:** re-registering an address that is still unverified issues a new PIN **and replaces `password_hash`** with the newly submitted password (one UPDATE, same 5-code/60-second limits). Ownership is unproven until the PIN is entered, so a hash left by an earlier registration must never survive activation; the response states that the password was updated. Last-writer-wins by design — the account activates with the password from the most recent `/register` attempt (a resend does not change it). Closing the remaining ordering race (a hostile registration arriving between the legitimate one and verification) would require the verifier to set/confirm the password at activation; see #2 in `BUG_AUDIT.md`.
- Security passcode (app lock): bcrypt hash per user; verify endpoint enforces a DB-backed lockout — 20 failed attempts lock the account for 15 min (`security_passcode_locked_until`, same thresholds as the verify rate limiter). During the lockout the endpoint returns 423 with `lockedUntil`/`remainingSeconds` and rejects **before** comparing — no new attempt is counted and the lockout is never extended. A failed verify persists the attempt with one atomic statement (`failed_attempts + 1` and the threshold decision in the same UPDATE, `recordFailedAttempt`), so concurrent guesses cannot lose increments; success (or lockout expiry) resets the counter. `PUT /api/account/security-passcode` (change) compares the current passcode, so it enforces the same lockout and counter (423 before comparing while locked, wrong attempts counted atomically, success clears both); the dev bypass applies there too. The unlock screen disables input/submit and shows a server-driven countdown; `GET /api/account/security-passcode` reports the lockout so a refresh restores it. **Dev only:** `PASSCODE_LOCKOUT_BYPASS_EMAIL` (unset by default) makes one account immune to lockout counting so the UI can be tested with wrong passcodes; 🔴 it must never be set in a deployed environment (the backend logs a warning while active, and `backend/scripts/resetPasscodeLockout.js` remains the supported per-account reset). **The Application Lock is a UI convenience, not server-side authorization:** `SecurityPasscodeGate` only hides/inerts the page, and the session cookie remains fully valid while locked — another tab, devtools, or a direct API client bypasses it. It protects an unattended desk from casual access, not the API; anything that needs protection must re-verify the passcode server-side (the destructive-action pattern above).
- **Enumeration (actual behavior, 2026-11):** registration distinguishes three outcomes — unknown address → 201 creates a pending account, unverified address → 200/503 pending refresh, active/verified address → **409 "This email address is already registered."** Password reset remains silent on unknown addresses. The 409 is a deliberate UX trade-off (a legitimate user learns why registration failed), so registration **does reveal whether an address has an active account**. Do not describe the flow as non-enumerating. If the policy tightens, replace the 409 with a uniform "check your inbox" answer; the enumeration itself is real (see finding #11 in `BUG_AUDIT.md`).

## Authorization

- Every non-public endpoint sits behind `requireSession` (401 `{error:'Not signed in.'}`) — either per-router or per-route.
- **There is no role-based middleware.** `users.role` exists (always `'user'`) but nothing enforces distinct roles; authorization is session-presence. 🔴 Do not add routes that skip `requireSession`, and do not claim RBAC behavior that doesn't exist.
- Destructive extras: both certificate deletions re-verify the account password (`verifySessionPassword` → `INCORRECT_PASSWORD`) — single-record delete, and clear-all which additionally requires the typed word `DELETE` as an intent confirmation; every trash purge endpoint (`POST /api/employees/state/trash/purge`, `.../purge-selected`, `DELETE /api/employees/:id/permanent`) sends the user's Security Passcode in the request body and re-verifies it server-side (`middleware/requirePasscode.js` → `utils/passcodeGuard.js`; bcrypt compare, shared lockout, 400/401/423 answers) behind a per-user limiter. The confirmation dialogs' earlier `/security-passcode/verify` call is immediate feedback only, never the gate.

## Role/permission enforcement

Permission checks are structural: guard presence in `routes/*.js`, per-user passcode + rate limiters, and audit logging. Any new sensitive endpoint must inherit all three. There is still **no role system** — `users.role` stays `'user'` and no `requireAdmin` exists.

## Sensitive data handling

- 🔴 Plaintext credentials, PINs, and tokens never reach the database, logs, or responses — only sha256 hashes (PIN/token) and bcrypt hashes (passwords/passcodes).
- Paraeters are never logged with values: `config/db.js` logs SQL + parameter **count** only; `utils/logger.js` redacts secret-shaped keys; auth logs bodies as consumed-token summaries.
- Certificate binaries live outside the web root (`backend/storage/certificates/`, gitignored) and download through an authenticated endpoint after sha256 + magic-signature checks.
- PII in exports/PDFs is generated client-side; don't add endpoints that dump raw PII without the existing guards.
- Timezone/correlation fields (`X-Request-Id`, `X-Actor`) are convenience headers — never trust them for authorization **or audit attribution**. Audit `performed_by` comes from `resolveAuditActor(req.user)` (`utils/auditActor.js`). History logins are written by the server in `POST /auth/login`; there is no client-facing system-log write endpoint, so arbitrary history rows cannot be injected.

## Environment variables

- 🔴 Never commit real credentials. Tracked-and-safe: `backend/.env.example`. Gitignored: `backend/.env.local`, `backend/.env.aiven`, `frontend/.env`.
- `SESSION_SECRET` is mandatory on boot (no default fallback — the server refuses to start). Generate with `openssl rand -hex 32`.
- All backend env vars actually consumed: `PORT`, `ENV_FILE`, `DB_*`, `DB_SSL_CA`, `SESSION_SECRET`, `SESSION_COOKIE_SECURE`, `CORS_ORIGINS`, `APP_*` (link-building allow-list), `EMAIL_*`, `LOG_LEVEL/FORMAT/FILE`, `FORCE_PUBLIC_DNS`/`PUBLIC_DNS`, `API_BASE_URL`, `*_INTERVAL_MS` job overrides, `SEED`. Frontend: `VITE_API_URL`, `VITE_API_PROXY_TARGET`/`VITE_BACKEND_URL`, `VITE_REFRESH_INTERVAL_MS`, `VITE_AUTO_REFRESH_MS`, `VITE_APP_VERSION`, `VITE_LOG_LEVEL`. Nothing secret belongs in `VITE_*` (it ships to the browser).

## Secure database operations

- 🔴 Parameterized queries only — `mysql2` placeholders everywhere; no concatenation of user input into SQL.
- 🔴 Destructive operations (`resetData.js`, TRUNCATE/DROP/broad DELETE) require explicit user authorization and live behind permission rules (see below). Soft-delete lifecycle precedes any hard delete.
- Transactions with rollback for multi-write operations; row locks (`FOR UPDATE`) for resource contention (plantilla occupancy).
- Service history is tamper-evident: `PUT` corrections require a `reason` and write old/new values + actor + timestamp to `service_record_audit`; erroneous/duplicate entries are voided (`voided_at`), and `DELETE` answers 405. Employment changes use the append/promotion endpoints, not the correction path.
- Migrations are idempotent scripts, additive by default; destructive migrations only with approval (precedent: `migrate_remove_export_logs.js`).

## Common security pitfalls in this codebase

1. Echoing `err.message` from an arbitrary error into a response — controllers log `formatError(err)` and return a stable `{error}` message (only explicit-status/tagged errors carry their own text).
2. Reusing one shared per-IP rate limiter for a new credential route — the LAN shares one public IP; size buckets per route, or per user for passcode endpoints.
3. Trusting the browser: the security passcode and confirmations are UX and rate-limiting aids; the server must re-check anything critical (the certificate-delete pattern is the model).
4. Building reset/change links without `utils/appUrl.js` — its allow-list is what stops attacker-supplied origins.
5. Storing anything sensitive in `localStorage` (only non-secret actor email is stored there).
6. Writing scheduled notifications outside the server-side jobs — browser timers skip restarts and hidden tabs.

## Agent configuration guardrails

Project permission rules (`.opencode/opencode.json`) put `git push`, `git reset --hard*`, `git clean*`, and the destructive `npm run reset*` / `node scripts/resetData.js*` behind approval prompts. Agents must also self-enforce the rules in [AGENTS.md](../AGENTS.md) whenever tooling changes.

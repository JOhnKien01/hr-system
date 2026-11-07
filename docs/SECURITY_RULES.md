# Security Rules

> Grounded in actual implementation (2026-11-07). 🔴 items are non-negotiable. See also [BACKEND_GUIDE.md](BACKEND_GUIDE.md) and [DATABASE_GUIDE.md](DATABASE_GUIDE.md).

## Authentication

- **Mechanism:** email + password → bcrypt compare (timing-flattened against a static fake hash, generic 401) → passport `req.logIn` → httpOnly session cookie. Sessions are stored **in MySQL** (`hris_sessions` via `utils/sessionStore.js`), cookie sameSite `lax`, 7-day maxAge (`secure` flag only when `SESSION_COOKIE_SECURE==='1'`), remember-me downgrades to a browser-session cookie.
- The frontend holds **no token**; every auth decision is server-side. Route guards only read `GET /api/auth/me`.
- Email verification: 6-digit secure PIN, sha256-hashed at rest, 10-min expiry, ≤5 attempts then 429. Password reset / login-email change: 32 random-byte tokens, sha256-hashed, 1-hour TTL, single-use, serialized per-address with `GET_LOCK`.
- Resistance to enumeration: registration responses don't reveal whether an email exists; password-reset is silent on unknown addresses.

## Authorization

- Every non-public endpoint sits behind `requireSession` (401 `{error:'Not signed in.'}`) — either per-router or per-route.
- **There is no role-based middleware.** `users.role` exists (always `'user'`) but nothing enforces distinct roles; authorization is session-presence. 🔴 Do not add routes that skip `requireSession`, and do not claim RBAC behavior that doesn't exist.
- Destructive extras: certificate delete re-verifies the account password (`verifySessionPassword` → `INCORRECT_PASSWORD`); trash purge expects client-side passcode confirmation plus per-user rate limiting.

## Role/permission enforcement

Permission checks are structural: guard presence in `routes/*.js`, per-user passcode + rate limiters, and audit logging. Any new sensitive endpoint must inherit all three. Legacy roles (`'admin'`) appear only in test fixtures.

## Sensitive data handling

- 🔴 Plaintext credentials, PINs, and tokens never reach the database, logs, or responses — only sha256 hashes (PIN/token) and bcrypt hashes (passwords/passcodes).
- Paraeters are never logged with values: `config/db.js` logs SQL + parameter **count** only; `utils/logger.js` redacts secret-shaped keys; auth logs bodies as consumed-token summaries.
- Certificate binaries live outside the web root (`backend/storage/certificates/`, gitignored) and download through an authenticated endpoint after sha256 + magic-signature checks.
- PII in exports/PDFs is generated client-side; don't add endpoints that dump raw PII without the existing guards.
- Timezone/correlation fields (`X-Request-Id`, `X-Actor`) are convenience headers — never trust them for authorization.

## Environment variables

- 🔴 Never commit real credentials. Tracked-and-safe: `backend/.env.example`. Gitignored: `backend/.env.local`, `backend/.env.aiven`, `frontend/.env`.
- `SESSION_SECRET` is mandatory on boot (no default fallback — the server refuses to start). Generate with `openssl rand -hex 32`.
- All backend env vars actually consumed: `PORT`, `ENV_FILE`, `DB_*`, `DB_SSL_CA`, `SESSION_SECRET`, `SESSION_COOKIE_SECURE`, `CORS_ORIGINS`, `APP_*` (link-building allow-list), `EMAIL_*`, `LOG_LEVEL/FORMAT/FILE`, `FORCE_PUBLIC_DNS`/`PUBLIC_DNS`, `API_BASE_URL`, `*_INTERVAL_MS` job overrides, `SEED`. Frontend: `VITE_API_URL`, `VITE_API_PROXY_TARGET`/`VITE_BACKEND_URL`, `VITE_REFRESH_INTERVAL_MS`, `VITE_AUTO_REFRESH_MS`, `VITE_APP_VERSION`, `VITE_LOG_LEVEL`. Nothing secret belongs in `VITE_*` (it ships to the browser).

## Secure database operations

- 🔴 Parameterized queries only — `mysql2` placeholders everywhere; no concatenation of user input into SQL.
- 🔴 Destructive operations (`resetData.js`, TRUNCATE/DROP/broad DELETE) require explicit user authorization and live behind permission rules (see below). Soft-delete lifecycle precedes any hard delete.
- Transactions with rollback for multi-write operations; row locks (`FOR UPDATE`) for resource contention (plantilla occupancy).
- Migrations are idempotent scripts, additive by default; destructive migrations only with approval (precedent: `migrate_remove_export_logs.js`).

## Common security pitfalls in this codebase

1. Copying the two controllers that leak `err.message` in 500 bodies (`notificationController`, `activityLogController`) into new code — use the `{error}` convention.
2. Reusing one shared per-IP rate limiter for a new credential route — the LAN shares one public IP; size buckets per route, or per user for passcode endpoints.
3. Trusting the browser: the security passcode and confirmations are UX and rate-limiting aids; the server must re-check anything critical (the certificate-delete pattern is the model).
4. Building reset/change links without `utils/appUrl.js` — its allow-list is what stops attacker-supplied origins.
5. Storing anything sensitive in `localStorage` (only non-secret actor email is stored there).
6. Writing scheduled notifications outside the server-side jobs — browser timers skip restarts and hidden tabs.

## Agent configuration guardrails

Project permission rules (`.opencode/opencode.json`) put `git push`, `git reset --hard*`, `git clean*`, and the destructive `npm run reset*` / `node scripts/resetData.js*` behind approval prompts. Agents must also self-enforce the rules in [AGENTS.md](../AGENTS.md) whenever tooling changes.

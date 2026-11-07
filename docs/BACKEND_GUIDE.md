# Backend Guide

> Verified against the code (2026-11-07). Express 5, Node 20+, CommonJS. See also the [AI Guidebook](AI_GUIDEBOOK.md) and [Database Guide](DATABASE_GUIDE.md).

## App assembly (`server.js` → `app.js`)

- `server.js` loads `backend/.env.local` (path override `ENV_FILE`), tests the DB connection, binds `0.0.0.0`, registers `unhandledRejection` logging, and starts the six hourly schedulers + `hrMaintenanceService.runAllChecks()` at startup.
- `app.js` wires, in order: CORS (localhost/LAN-IP pattern + `CORS_ORIGINS`), `requestLogger`, SESSION_SECRET boot check (missing → refuse to start), MySQL session store, passport init, `auditHistoryRoutes` **before** the global JSON parser (large base64 bodies, own 60 mb limit), `express.json()`, then routes: `/api/auth` → `middleware/auth.js`, `/api/account` → `accountRoutes` + `securityPasscodeRoutes`, `/api` → employee/lookup/activity/notification routes, and finally the global `errorHandler`.

## Routes and endpoints

| Group | Mount | Representative endpoints |
| --- | --- | --- |
| Auth | `/api/auth` | `register`, `verify-email`, `resend-verification`, `login`, `logout`, `me`, `forgot-password`, `reset-password` — implemented inline in `middleware/auth.js` |
| Account | `/api/account` | `update-profile`, `preferences` GET/PUT, `change-password`, `request-email-change`, `confirm-email-change` |
| Passcode | `/api/account` | `security-passcode` GET/POST/PUT, `security-passcode/verify`, `security-settings` |
| Employees | `/api` | CRUD `/employees`, `/employees/bulk`, contract profile + decision + history + service records, service-record CRUD incl. promotions/step-ups (`POST :id/service-record`), suspensions CRUD |
| Record state | `/api` | `:id/archive|restore|trash|permanent`, `state/archived`, `state/trash*`, purge/restore bulk endpoints, `:id/historical` |
| Settings | `/api` | `/settings/retirement` GET/PUT |
| Lookups | `/api` | `POST/PUT/DELETE /lookups/:key(/:id)`, `POST /lookups/:key/bulk` (keys from `LOOKUP_CONFIG`) |
| History | `/api` | `GET /activity-logs`, `POST /system-logs`, `activity-logs/preview|purge` |
| Certificates | `/api` | `GET/POST /employees/:id/certificates`, `GET /certificates/:id/file`, `DELETE /certificates/:id`, `DELETE /employees/:id/certificates` |
| Notifications | `/api` | list, archived, unread-count (unread + archived), mark-read/unread, archive/restore, mark-all-read, `POST /notifications/maintenance/trigger` — per-user state in `user_notifications`; no permanent delete |

(Certificates have their own `express.json({limit:'60mb'})` — abuse-guarded by rate limiting.)

## Handlers, services, utilities

- **Controllers own business logic + SQL.** `employeeController.js` (~3500 lines) is the core; it exports reusable helpers (`selectPromotionBaseline`, `deriveCurrentStep`, `contractQuery`, `currentServiceRecordJoin`) — import those before writing parallel logic.
- **Shared services:** `utils/plantillaGuard.js` (one-active-per-plantilla, row lock + 409), `utils/personnelArchive.js` (single archive UPDATE), `utils/contractServiceRecord.js` (`LATEST_CSR_JOIN`), `utils/retirementSettings.js` (single-row config loader with defaults), `utils/notificationService.js`, `utils/auditLogger.js` (fire-and-forget `audit_log`/`system_log` writers), `utils/mailer.js` (results `{sent, reason}`), `utils/recordFileStore.js` (certificates on disk, sha256 + extension whitelist), `services/hrMaintenanceService.js`.
- **Jobs** (`utils/*NotificationJob.js`, `contractSeparationJob.js`, `mandatoryRetirementJob.js`): catch-up on startup + `setInterval` (1 h default, each exposed behind its own `*_INTERVAL_MS` env var). Idempotent; never delete data.

## Middleware

- `middleware/auth.js` — `requireSession` (401 unless `req.user`), inline auth handlers, password policy (≥8 chars with upper/lower/digit/special), `verifyAccountPassword`.
- `middleware/validators.js` — express-validator chains mirroring the schema (names, PH mobile `+639…`, TIN 12 digits, salary bounds, ISO date-range guards, step 1–127, bulk wildcards) + manual `validateLookupCreate/Update`.
- `middleware/validate.js` — `handleValidationErrors` → log `validation_failed` → 400 `{error, fields}`.
- `middleware/requestLogger.js` — correlation id (honors `X-Request-Id`, echoed back), AsyncLocalStorage context, request start/end logging, and the final `errorHandler` (500 `{error:'Internal server error'}`, full details only in logs).

## Authentication and authorization

- Passport **session serialization only** (no strategy): `serializeUser` stores `user.id`; `deserializeUser` re-reads `users` and rejects rows that are missing or `status !== 'active'` (server-side session revocation). Login is manual email+bcrypt compare with timing flattening and a generic 401.
- Guards: `requireSession` via `router.use` on employee/lookup/activity/notification routers; per-route on account/passcode/certificate routes. There is **no role middleware** — `role` stays `'user'`; do not invent `requireAdmin`.
- Destructive extras: trash purge is session-guarded with client-side passcode confirmation; certificate delete re-verifies the session password server-side (`verifySessionPassword`, `code: 'INCORRECT_PASSWORD'`).

## Rate limiting

Per-route `express-rate-limit` instances (no global limiter): login 10 / register 20 / forgot 10 / resend 15 per 15 min per IP; email change 10; certificate delete 10; passcode verify 20 & change 10 **per user** (`keyGenerator: req.user.id` — LAN shares one public IP). New credential endpoints follow this exact pattern; DB-side backstops (PIN attempt cap, resend cooldown, token TTL) complement it.

## Input validation and error handling conventions

- Chain validators per route then `handleValidationErrors`. Failures → 400 `{error, fields}`; field messages come from the chain rules. Inline validation in auth/account/certificate routes keeps the same response shape.
- Errors: `{error}` body; tagged errors (`PlantillaConflictError`, `DuplicateTinError`) → 409. Transactions with rollback for multi-write ops. Never throw after headers sent; the global `errorHandler` answers escaped exceptions.
- **Known inconsistency (don't copy):** `notificationController.js` and `activityLogController.js` return `err.message` in their 500 bodies and a `success` flag; `accountRoutes.js` returns plain `{message}` 200s; email-change confirm returns inline HTML. New code uses the `{error}` convention.

## Field casing (read before touching an API contract)

Backend writes/persists snake_case personnel fields. **[Partially verified]** An older audit found several *update* endpoints nulled fields when the frontend sent camelCase — the create path had explicit mapping, updates did not. If you change a payload shape, trace it end-to-end: frontend `buildPayload`/API module ↔ route validators ↔ controller column bindings. `frontend/tests/authApi.test.mjs` exercises the auth wrappers.

## Implementation constraints and conventions

- Log through `createLogger(name)`; never log parameter values or secrets (logger redacts a fixed key pattern; queries log only the parameter count).
- Mail is opt-in: `utils/mailer.js` returns `{sent:false, reason:'not_configured'}` without credentials; verification PINs/tokens are sha256-hashed, single-use, and TTL-limited (PIN 10 min; reset link 1 h).
- `pending_email_changes`, `users`, `audit_log`, `system_log` have no in-repo migration — verify live columns before extending them.
- Dead code (do not rely on / do not extend): `controllers/authsController.js`, unrouted `deleteSuspension` export.

## Testing

- Run a file with `node tests/<file>.test.js` (backend has no `npm test` — the script currently prints an error stub). Style: standalone Node scripts, either custom `check()`/`test()` harnesses or `node:test`; see `backend/tests/*` for the ~26 examples.
- Categories: pure unit (e.g. `appUrl`, `lanAddress`, `promotionBaseline`), DB-backed integration (require a configured `.env.local` database, e.g. `sessionGuard`, `historicalRecord`, `suspensionSync`), and true E2E (`auth.e2e.js` boots the server + an in-file SMTP sink to exercise register→PIN→verify→login end-to-end).
- New business logic: add a focused test file in the matching style in the same change.

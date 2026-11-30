# Login Email Change — Frontend/Backend Contract

> Source verified 2026-11-30. The flow is implemented in `backend/routes/accountRoutes.js`; this is the current contract, not a proposal. Session/auth rules live in [SECURITY_RULES.md](SECURITY_RULES.md).

## Why this is separate from the profile API

The login email is an **authentication identity**, not a profile field. `POST /api/account/update-profile` rejects any payload containing an `email` key with 400, and the frontend no longer sends one (`frontend/src/api/accountApi.js`). Email changes go through `frontend/src/api/loginEmailApi.js`.

Audit attribution is resolved server-side from the session (`utils/auditActor.js`). `getActorEmail()` remains the frontend's display identity (Account Settings, export header); the `X-Actor` header is convenience metadata and is not trusted for authorization or audit.

## Frontend sources of truth (display only)

| Concern | Source |
| --- | --- |
| Address shown in Account Settings | `getActorEmail()` from `frontend/src/api/historyApi.js` |
| Displayed actor (Account Settings, export header) | the same `getActorEmail()`; backend audit rows use the session |
| Where `hris_actor_email` is written | `setActor()` in `frontend/src/api/authApi.js` at sign-in, re-synced by `publicroute.jsx`, `protectedroute.jsx` and `OfflineSessionGuard.jsx` |

Ordinary profile saves do not write `hris_actor_email`. It is display data, not a session token or an authorization decision.

## `POST /api/account/request-email-change`

Guarded by `requireSession` + `emailChangeLimiter`. The credential is the passport httpOnly session cookie, **not** `Authorization: Bearer <token>`. `apiFetch` adds `X-Request-Id` and `X-Actor` automatically; the backend does not use them for audit.

Request body:

```json
{ "newEmail": "juan.dela.cruz@dotr.gov.ph" }
```

`newEmail` is trimmed/lowercased and format-checked on both client and server. The client does not send a current password or confirmation value.

| Status | Meaning | Frontend behaviour |
| --- | --- | --- |
| `202` | Request accepted, verification sent | Close the modal and show *"Verification requested for &lt;address&gt;. Your login email stays unchanged until you confirm it."* |
| `400` | Invalid address, or already the current address | Inline error on the New Email field |
| `401` | No/expired session | Inline error: session expired, sign in again |
| `409` | Address already belongs to another account | Inline error on the New Email field |
| `429` | Per-user/IP limiter tripped | Inline rate-limit error |
| `503` | Verification email could not be sent | Inline retry message |
| other | Any failure | Inline error with the server message |

Success body: `{ "status": "pending_verification", "message": "Verification link sent.", "pendingEmail": "..." }`. `pendingEmail` is only used to word the confirmation notice; it is kept in component state and never persisted.

## `GET /api/account/confirm-email-change?token=...`

This is a **public token link** — no session is required, because the token proves ownership of the new address. The token is sha256-matched against `pending_email_changes` with `expires_at > NOW()` under `FOR UPDATE`.

- `400` + HTML page: missing, invalid or expired token.
- `409` + HTML page: the address became occupied by another account before confirmation.
- `200` + HTML page: success. The transaction updates `users.email` and `email_verified = 1`, syncs the Google provider's `provider_email`, deletes the pending row, then commits before writing the `email_changed` system log.

No in-app page is needed; the link lands directly on this backend route.

## Implemented backend behavior (source-verified 2026-11-30)

1. `requireSession` + `emailChangeLimiter`; server validates the address and rejects duplicates.
2. A 32-byte random token is sha256-hashed into `pending_email_changes` (1-hour TTL, upsert per user); `users.email` is untouched until confirmation. No in-repo migration creates `pending_email_changes` — it is a pre-existing table.
3. A verification link is built from `API_BASE_URL` or the configured LAN host/port and mailed to the new address. The request is audit-logged as `email_change_requested`.
4. The public confirm route atomically verifies the token, rechecks duplicates, applies the change, consumes the pending row and logs `email_changed`.

There is no notification to the old address and no session invalidation on confirm in the current implementation.

## Frontend fallback note

`frontend/src/api/loginEmailApi.js` still contains a legacy `404`/`501` "backend not deployed yet" fallback. Backend support now exists, so those statuses are compatibility debris, not expected responses; report them as stale if they surface.

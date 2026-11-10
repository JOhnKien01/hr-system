# Login Email Change — Frontend/Backend Contract

Status: **implemented on the backend** (`accountRoutes.js`: `POST /api/account/request-email-change`, `GET /api/account/confirm-email-change`; endpoints behind `requireSession` + an `emailChangeLimiter`). The contract below documents the original design and remains the reference for the flow.

## Why this is separate from the profile API

The login email is an **authentication identity**, not a profile field. It is
the address a user signs in with. Audit attribution is resolved server-side
from the session (`utils/auditActor.js`); `getActorEmail()` remains the
frontend's display identity (Account Settings, export header) but the legacy
`X-Actor` header is no longer trusted by the backend.

Therefore:

- `POST /account/update-profile` must **never** carry `email`. The frontend no
  longer sends it (`frontend/src/api/accountApi.js`), and the backend should
  reject or ignore an `email` key in that payload.
- Email changes travel only through `frontend/src/api/loginEmailApi.js`.

## Single source of truth (frontend)

| Concern | Source |
| --- | --- |
| Address shown in Account Settings | `getActorEmail()` from `frontend/src/api/historyApi.js` |
| Displayed actor (Account Settings, export header) | the same `getActorEmail()` (backend audit rows use the session) |
| Value written at sign-in | `setActor(email)` in `LoginPage.jsx` |

`getActorEmail()` reads the `hris_actor_email` key. It is written **only** by
`setActor()` at sign-in. Nothing else — including ordinary profile saves and
`AccountContext` — writes that key.

## Proposed endpoint

### `POST /api/account/request-email-change`

Requires the normal session (same `Authorization: Bearer <token>` as the other
account endpoints). The frontend also sends `X-Request-Id` and `X-Actor`
automatically via `apiFetch`.

Request body:

```json
{ "newEmail": "juan.dela.cruz@dotr.gov.ph" }
```

`newEmail` is trimmed and format-checked on the client before sending. The
client does **not** send the current password and does not send a confirmation
value; the backend owns the decision.

#### Responses

| Status | Meaning | Frontend behaviour |
| --- | --- | --- |
| `200` / `202` | Request accepted, verification started | Closes the modal and shows *"Verification requested for &lt;address&gt;. Your login email stays unchanged until you confirm it."* |
| `401` | No/expired session, or the account may not change its own email | Inline error: session expired, sign in again |
| `409` | Address already belongs to another account | Inline error on the New Email field |
| `404` / `501` | Not implemented yet | Inline error: *"Changing your login email is not yet supported."* |
| other | Any failure | Inline error with the server message |

Success body (all fields optional — a bare `202` is enough):

```json
{
  "status": "pending_verification",
  "message": "Verification link sent.",
  "pendingEmail": "juan.dela.cruz@dotr.gov.ph"
}
```

`pendingEmail` is only used to word the confirmation notice. The frontend keeps
it in component state (max 9 s) and **never persists it**.

## Backend behaviour still required

For a change to actually become the login email, the backend must:

1. **Authenticate and authorise** the request — a valid session, and the caller
   is allowed to change this account's email.
2. **Validate** the address server-side (format, domain policy, plus any
   allow-list the agency requires). Never trust the client's check.
3. **Reject duplicates** — the address must not already belong to another
   account (`409`). Enforce this with a unique constraint, not a read-then-write.
4. **Store the change as pending**, not applied. Persist the new address in a
   pending-verification record (with an expiry and the requesting user), and
   leave the account's login email untouched.
5. **Send a verification link/token to the new address.** The link must be
   single-use, time-limited, and bound to the pending record.
6. **Apply the change only on confirmation** — verify the token, then atomically
   update the account's login email, mark the pending record consumed, and
   invalidate the token. Decide and implement whether other sessions are
   invalidated.
7. **Notify the old address** that the login email was changed (recommended).
8. **Audit-log** both the request and the confirmation.
9. **Implement the same flow for the email-confirmation route** the link points
   at. The frontend does not need a page for it unless the link is meant to land
   in the app; if it should, that route must be added to
   `frontend/src/routes/index.jsx` as a public route with a token parameter.

Until steps 1–9 exist, the login email is whatever the user signed in with, and
the change request fails cleanly with the "not yet supported" message.

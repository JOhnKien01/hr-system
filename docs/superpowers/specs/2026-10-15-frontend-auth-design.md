# Frontend Authentication Readiness — Design

Date: 2026-10-15. Scope: frontend only. Backend, DB, migrations, env untouched.

## Intent

Make login, registration, session state, route guards, and Account Settings
ready to connect to real backend auth later. No redesign, no new dependencies,
no fake authentication. Decisions locked with requester: no dev mocks (honest
errors only); username shown read-only in Profile Information.

## Approach

Option A selected: centralized `src/api/authApi.js` plus `AccountContext` as
the single source of truth. Rejected: adapter over `accountApi` (two owners of
auth HTTP); keeping the local profile cache (presents unverified data).

## Service — `src/api/authApi.js` (new, only new file)

Owns all auth HTTP against `VITE_API_URL`. No hardcoded hosts. Functions:

- `login({ username, password })` → `POST /auth/login`
- `register({ username, firstName, middleName, lastName, email, phone?, password })` → `POST /auth/register`
- `getCurrentUser()` → `GET /auth/me`
- `updateProfile(data)` → `POST /account/update-profile`
- `changePassword({ currentPassword, newPassword })` → `POST /account/change-password`
- `logout()` → clears the stored token client-side (no invented server endpoint)

Expected contract. Requests send JSON; authenticated calls add
`Authorization: Bearer <server-issued-token>`, plus `credentials: "include"`
so a future cookie-based backend works with no frontend change. Success login returns
`{ token, user }`; register returns the created user (plus a token if the
backend issues one — the Register page still redirects to Login afterward).
`GET /auth/me` returns `{ user }` or the user object
directly. User shape: `{ username, firstName, middleName, lastName, email,
phone, position, office, role, status }`. Error shape: `{ error, fields? }`
with HTTP 400 validation, 401 wrong/expired credentials, 404/501 not
configured. Network failure throws `Could not reach the server.` Backend 404
or 501 throws `... is not configured yet. No changes were made.` Token is
stored only when the server returns one. Passwords are never stored, never
logged (`utils/logger` redaction already covers password/token keys).
`accountApi.js` is deleted; `ProfileSetting` imports `authApi`.

## State and routes

`AccountContext` provides `{ user, token, loading, error, login, register,
logout, reload }`. Boot: stored token exists → `getCurrentUser()`; failure
clears the token. No local profile cache (`hris_account_profile` removed).
`ProtectedRoute` renders `Outlet` only when `user` is set, shows nothing (or
existing loader) while loading, else redirects to `/` preserving `state.from`.
`PublicRoute` redirects to `/dashboard` only when `user` is set. `Navbar`
sign-out calls `logout()` then navigates to `/`. Token nullability is the only
client-side session signal; it never proves authentication, the server does.

## Login and Register

Designs, layouts, styles unchanged. Login identifier becomes Username;
payload `{ username, password }` after trim; username normalized to lowercase
on both pages consistently. States: required-field errors, 401 invalid
credentials, unavailable/not-configured message, submit lock against
duplicates. Real success sets context user and navigates; nothing else does.
Register adds a Username first field in existing floating style; payload
`{ username, firstName, middleName, lastName, email, phone, password }`.
Backend 400 `fields` (duplicate username/email) map to inline messages.
No fake success text, no localStorage user store, form preserved on error.

## Display name and Account Settings

`useAccountDisplay` returns `account.username` as the name with no first/last
fallback (`Account` placeholder only when logged out, unreachable behind
guards). Sidebar, Navbar, and profile card pick it up with zero markup
changes. First/last names stay separate profile fields. ProfileSetting adds a
read-only Username row excluded from the edit draft and save payload.
`getCurrentUser` feeds the form; `updateProfile`/`changePassword` use the
Change Password modal as built. Success refreshes the context user without
re-login. Session expiry (401) clears user and bounces to login with a
`Session expired` message.

## Verification

`vite build`, `eslint` on touched files, `git status` shows frontend files
only. Manual pass: login validation, duplicate-username error, wrong
password, refresh persistence, logout, expired-token bounce, profile
edit/cancel/save, password mismatch/success, unavailable-backend messages,
mobile modal. No backend files changed; no new dependencies.

## Files

New: `frontend/src/api/authApi.js`, this spec. Edit:
`context/AccountContext.jsx`, `context/account.js`, `routes/protectedroute.jsx`,
`routes/publicroute.jsx`, `pages/LoginPage.jsx`, `pages/Register.jsx`,
`components/Navbar.jsx` (logout call only), `pages/ProfileSetting.jsx`.
Delete: `frontend/src/api/accountApi.js`.

# Frontend Auth Readiness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rewire frontend auth to a centralized API-backed service with honest errors, no mocks.

**Architecture:** New `src/api/authApi.js` owns all auth HTTP; `AccountContext` becomes the single `{ user, token }` source; routes and pages consume context; designs unchanged.

**Tech Stack:** React 19, react-router-dom 7, Vite 8 (env `VITE_API_URL`), existing `apiFetch` in `utils/logger`.

**Spec:** `docs/superpowers/specs/2026-10-15-frontend-auth-design.md`

## Global Constraints

- Frontend files only — never touch `backend/`, migrations, env, server config.
- No new dependencies.
- No fake tokens, no fake success, no localStorage user store, no dev mocks.
- Passwords never stored or logged; token stored only when server returns one.
- Designs, layouts, styles unchanged; reuse existing components and CSS classes.
- Username normalized the same way on Login and Register (trim + lowercase).

## Review Focus

- Expired token mid-session clears user and bounces to Login with a session message.
- Register duplicate-username 400 `fields` maps to the Username input, not a generic banner.
- `VITE_API_URL` unset produces the not-configured message, not a crash or silent fallback.
- Profile save omits username from the payload even though it renders on screen.
- Rapid double-click on Login/Register issues exactly one request (submit lock).

---

### Task 1: Central auth service

**Files:**
- Create: `frontend/src/api/authApi.js`
- Test: `frontend/src/api/authApi.js` (contract header), eslint

**Interfaces:**
- Consumes: `apiFetch` from `../utils/logger` (existing signature `(input, options)`)
- Produces: `login({username,password})`, `register({username,firstName,middleName,lastName,email,phone,password})`, `getCurrentUser()`, `updateProfile(data)`, `changePassword({currentPassword,newPassword})`, `logout()`; `normalizeUser(raw)`; errors carry `.status` and `.fields`

- [ ] **Step 1: Create `frontend/src/api/authApi.js` with the six functions plus `normalizeUser`, contract header, and honest error mapping (network → reach-server message; 404/501 → not-configured message; else server `error`/`message`). Authenticated calls send `credentials: "include"` for future cookie backends; `logout()` clears the token client-side only (no invented endpoint).**
- [ ] **Step 2: Run eslint on the new file.**

Run: `npx eslint src/api/authApi.js --no-warn-ignored`
Expected: no output (clean).

- [ ] **Step 3: Commit.**

```bash
git add frontend/src/api/authApi.js
git commit -m "feat: add centralized frontend auth service"
```

### Task 2: Context as single source

**Files:**
- Modify: `frontend/src/context/AccountContext.jsx`
- Modify: `frontend/src/context/account.js` (`useAccountDisplay` prefers username)

**Interfaces:**
- Consumes: Task 1 `getCurrentUser`, `login`, `register`, `logout`, `normalizeUser`
- Produces: `AccountContext` value `{ user, token, loading, error, login, register, logout, reload }`; `useAccountDisplay()` returns `{ name: username, role, email }`

- [ ] **Step 1: Rewrite `AccountContext.jsx` to hold `{ user, token, loading, error }`, boot via stored token + `getCurrentUser()`, clear token on failure; expose `login`/`register`/`logout`/`reload` actions.**
- [ ] **Step 2: Update `useAccountDisplay` in `context/account.js` to return `account.username` as `name` with no first/last fallback.**
- [ ] **Step 3: Run eslint on both files.**

Run: `npx eslint src/context/AccountContext.jsx src/context/account.js --no-warn-ignored`
Expected: no output (clean).

- [ ] **Step 4: Commit.**

```bash
git add frontend/src/context/AccountContext.jsx frontend/src/context/account.js
git commit -m "feat: make account context the single auth source"
```

### Task 3: Route guards read context

**Files:**
- Modify: `frontend/src/routes/protectedroute.jsx`
- Modify: `frontend/src/routes/publicroute.jsx`

**Interfaces:**
- Consumes: Task 2 context (`user`, `loading`)
- Produces: unchanged route behavior driven by `user` instead of raw localStorage

- [ ] **Step 1: Rewrite both guards to use `useAccount()`; loading renders nothing; ProtectedRoute redirects to `/` preserving `state.from`; PublicRoute redirects to `/dashboard` when `user` set.**
- [ ] **Step 2: Run eslint on both files.**

Run: `npx eslint src/routes/protectedroute.jsx src/routes/publicroute.jsx --no-warn-ignored`
Expected: no output (clean).

- [ ] **Step 3: Commit.**

```bash
git add frontend/src/routes/protectedroute.jsx frontend/src/routes/publicroute.jsx
git commit -m "feat: drive route guards from auth context"
```

### Task 4: Login rewiring

**Files:**
- Modify: `frontend/src/pages/LoginPage.jsx`

**Interfaces:**
- Consumes: Task 2 `login` action; existing login CSS classes and markup
- Produces: username-labeled login submitting `{ username, password }` with honest states

- [ ] **Step 1: Replace email state with username state, label `Username`, call context `login()` on submit with required-field validation, 401 invalid-credentials message, unavailable-backend message, and submit lock; remove `sample_token` write; keep design and `recordSystemLog` behavior.**
- [ ] **Step 2: Run eslint on the file.**

Run: `npx eslint src/pages/LoginPage.jsx --no-warn-ignored`
Expected: no output (clean).

- [ ] **Step 3: Commit.**

```bash
git add frontend/src/pages/LoginPage.jsx
git commit -m "feat: wire login to auth service with username"
```

### Task 5: Register rewiring

**Files:**
- Modify: `frontend/src/pages/Register.jsx`

**Interfaces:**
- Consumes: Task 2 `register` action; existing register CSS classes and markup
- Produces: registration with Username first field posting the contract payload

- [ ] **Step 1: Add Username state and first input reusing `register-field`/`register-input-group floating-input` markup; validate required + confirmation + formats; call context `register()` with trimmed/lowercased username and email; map backend 400 `fields` to inline messages; keep form on error; clear and redirect to `/` only on real success.**
- [ ] **Step 2: Run eslint on the file.**

Run: `npx eslint src/pages/Register.jsx --no-warn-ignored`
Expected: no output (clean).

- [ ] **Step 3: Commit.**

```bash
git add frontend/src/pages/Register.jsx
git commit -m "feat: wire registration to auth service with username"
```

### Task 6: Display name and Account Settings

**Files:**
- Modify: `frontend/src/pages/ProfileSetting.jsx` (imports → `authApi`, read-only Username row, profile card shows username)
- Modify: `frontend/src/components/Navbar.jsx` (sign-out calls context `logout()`)
- Delete: `frontend/src/api/accountApi.js`

**Interfaces:**
- Consumes: Task 1 `updateProfile`/`changePassword`/`getCurrentUser` via context user; Task 2 `logout`, refreshed user
- Produces: settings backed by server user; no `accountApi` imports remain

- [ ] **Step 1: Switch `ProfileSetting` imports from `accountApi` to `authApi`; add read-only Username row excluded from draft/save; show `account.username` in the profile card; keep edit/save/cancel, confirm modal, and Change Password modal behavior.**
- [ ] **Step 2: Change `Navbar` sign-out to call context `logout()` before navigating to `/`.**
- [ ] **Step 3: Delete `frontend/src/api/accountApi.js` and confirm no imports reference it.**

Run: `Select-String -Path frontend/src -Pattern "accountApi" -Recurse | Select-Object Path`
Expected: no matches.

- [ ] **Step 4: Run eslint on both modified files.**

Run: `npx eslint src/pages/ProfileSetting.jsx src/components/Navbar.jsx --no-warn-ignored`
Expected: no output (clean).

- [ ] **Step 5: Commit.**

```bash
git add frontend/src/pages/ProfileSetting.jsx frontend/src/components/Navbar.jsx
git commit -m "feat: back account settings with auth service"
```

### Task 7: Final verification

**Files:**
- None (verification only)

- [ ] **Step 1: Confirm only frontend and docs files changed.**

Run: `git status --short`
Expected: every path starts with `frontend/` or `docs/`; no `backend/` paths.

- [ ] **Step 2: Run the production build.**

Run: `npm run build`
Expected: `✓ built` with no errors.

- [ ] **Step 3: Run eslint over the touched files.**

Run: `npx eslint src/api/authApi.js src/context/AccountContext.jsx src/context/account.js src/routes/protectedroute.jsx src/routes/publicroute.jsx src/pages/LoginPage.jsx src/pages/Register.jsx src/pages/ProfileSetting.jsx src/components/Navbar.jsx --no-warn-ignored`
Expected: no output (clean).

- [ ] **Step 4: Manual pass — login validation, double-submit lock, duplicate-username inline error, wrong password, refresh persistence, logout, expired-token bounce, profile edit/cancel/save with username omitted from payload, password mismatch/success, unavailable-backend messages, mobile modal.**

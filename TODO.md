# TODO — live permission updates on the client side

> Started 2026-12-20. Check items off as they land.
> Related: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (realtime section), [docs/FRONTEND_GUIDE.md](docs/FRONTEND_GUIDE.md),
> [docs/CHANGELOG.md](docs/CHANGELOG.md) (2026-12-20), [docs/PROJECT_KNOWLEDGE.md](docs/PROJECT_KNOWLEDGE.md).

## Session rule (MUST)

- Before a session ends, update **Where we are** below: last finished step, next step, files
  changed, checks run.
- Keep the checkboxes current. Mark a step done only after its check passed.
- If work stops in the middle of a step, write the exact next action.

## Where we are

- **Last updated:** 2026-12-20
- **Position:** Steps 1–4 and 7 done. Step 5 partly done (AdminRoute live account + refresh on window
  focus). Step 6 automated checks pass; the two-browser live check is still open.
  Also done on 2026-12-20 (uncommitted): **permission manager is organized per page** (one card per
  page, search by page or permission name, per-page View only / All / Clear page) and **Dashboard
  has its own `dashboard.view` permission**, so clearing Plantilla Employees no longer affects the
  Dashboard. Both roles default to full Dashboard access.
- **Next action:** view the new permission cards in a browser (search "Dashboard"), then do the
  two-browser manual check (admin turns off a page's `view` permission while the user is already on
  that page). Then decide whether to filter the sidebar by permission.
- **Files changed:** `frontend/src/components/ui/RequirePermission.jsx` (new),
  `frontend/src/utils/permissions.js` (new), `frontend/src/utils/permissionPages.js` (new),
  `frontend/src/components/UserPermissionsDrawer.jsx`, `frontend/src/routes/index.jsx`,
  `frontend/src/routes/adminroute.jsx`, `frontend/src/hooks/usePermission.js`,
  `frontend/src/context/RefreshContext.jsx`, `frontend/src/context/AccountContext.jsx`,
  `frontend/src/pages/EmployeeProfile.jsx`, `frontend/src/styles/pages/AdminUsers.css`,
  `backend/utils/permissions.js`, `backend/middleware/permissions.js`,
  `backend/routes/employeeRoutes.js`, `frontend/tests/permissionGate.test.mjs`,
  `frontend/tests/permissionPages.test.mjs` (new), `frontend/tests/refreshContext.test.mjs`,
  `backend/tests/permissionCoverage.test.js`, `backend/tests/dashboardPermission.test.js` (new),
  `TODO.md`, docs (`CHANGELOG.md`, `FRONTEND_GUIDE.md`, `BACKEND_GUIDE.md`, `SECURITY_RULES.md`,
  `ARCHITECTURE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`).
- **Checks run:** `node --test` on `permissionGate`, `permissionPages`, `refreshContext`,
  `realtimeClient`, `accessDenied`, `accountProfileCache` (21/21 in the focused run with
  permissionPages); backend `node --test tests/permissionCoverage.test.js
  tests/dashboardPermission.test.js` (8/8); `node --check` on changed backend files; ESLint on
  changed frontend files (the drawer has 4 pre-existing lint errors); `npm run build --prefix
  frontend` (passed). The full frontend suite still has pre-existing failures in untouched tests
  (`settingsNavigation`, `positionManagement`, `suspensionSectionRestrictions`, and others).

## Problem

Admin changes a user's permission (for example turns off `view` on Dashboard) while that user is
already on the page. The page stays usable until the user leaves and comes back. Coming back mounts
the page again, its data request gets a 403 from the server, and the page shows `AccessDenied`.
This also works in reverse: after admin turns permission back on, the page stays blocked until the
user navigates away and back.

## What was found (2026-12-20)

1. **The realtime event works, but it only reloads the account profile.**
   - `backend/routes/adminRoutes.js` publishes `account.permissions_changed` after permission save,
     permission reset, and role change.
   - `frontend/src/context/RealtimeProvider.jsx` maps that event to the `["account"]` refresh key
     only.
   - `frontend/src/context/AccountContext.jsx` reloads `/auth/me` and updates
     `account.permissions`.
   - No page refetched its data on this event.

2. **Pages did not check `view` permission when they render.**
   - `usePermission` was used only for action buttons (edit, delete, restore, etc.).
   - `Dashboard.jsx`, `History.jsx`, `Settings*` pages had no `view` check. They showed
     `AccessDenied` only through `LoadStateMessage` when an API request failed with 403.
   - Old data stayed on screen while the page was open. No new request meant no 403 meant no
     AccessDenied.

3. **Other gaps:**
   - `frontend/src/context/RefreshContext.jsx`: `refresh()` returned early when another refresh was
     running (`inFlightRef`). A permission event that arrived during a page refresh was lost.
   - `AccountContext.reload()` skipped a call while `/auth/me` was already in flight.
   - `frontend/src/pages/EmployeeProfile.jsx` kept its own `myPermissions` from a one-time `getMe()`
     on mount. That copy stayed stale.
   - `AdminRoute` and `ProtectedRoute` checked role/session only once on mount.
   - Sidebar items are not filtered by permission, so a user can still click a disabled page.

## Steps

- [x] **1. Add a live page gate.**
  New `frontend/src/components/ui/RequirePermission.jsx` reads `usePermission` from
  `AccountContext` and renders either its children or `<AccessDenied pageName="..."/>`.
  `frontend/src/routes/index.jsx` wraps each guarded route with the module and `view` action its
  main API calls require on the server:
  - Dashboard, Employees, Employee Profile → `employees.view`
  - Contract of Service, Contract of Service Profile → `contracts.view`
  - Positions, Positions detail, Position History, Position History detail → `plantilla.view`
  - History → `system.historyView`
  - Archive, Trash Bin → any of `employees.view` or `contracts.view` (`checks`)
  - Settings: Retirement → `settings.retirementView`; Auto Fill → `settings.exportDefaultsView`;
    Leave Entitlements → `settings.leaveEntitlementsView`.

- [x] **2. Make the refresh bus stop dropping requests.**
  `RefreshContext.refresh()` now chains runs: a refresh requested while another run is in flight
  waits for it, then runs its own keys. Updated `frontend/tests/refreshContext.test.mjs`.

- [x] **3. Make `AccountContext.reload()` not drop a call.**
  Overlapping calls are chained; calls made during an in-flight request share one follow-up run.

- [x] **4. Fix the stale permission copy in `EmployeeProfile.jsx`.**
  Removed the local `myPermissions` state and mount-time `getMe()`; suspension buttons now use
  `usePermission("employees", "createSuspension")` / `removeSuspension`.

- [~] **5. Related optional items.**
  - [x] `AdminRoute` now reads the live account from `AccountContext` instead of a mount-only
    `getMe()`, so a role change redirects without a reload.
  - [x] Account profile reloads on window focus/visibility as a fallback if the socket missed an
    event.
  - [ ] Hide or disable sidebar entries by permission — **open: needs a UX decision** (hide vs
    disable, and which module/action maps to each sidebar entry).

- [ ] **6. Verify.**
  - [x] Run `frontend/tests/permissionGate.test.mjs`, `refreshContext.test.mjs`,
    `realtimeClient.test.mjs`, `accessDenied.test.mjs`, `accountProfileCache.test.mjs` (all pass).
  - [x] Add focused tests for the page gate and queued refresh.
  - [ ] Manual check with two browsers: admin disables `view` while the client is on the page; the
    page must switch to Access Denied without navigation, and come back when re-enabled.

- [x] **7. Update docs.**
  Updated `docs/ARCHITECTURE.md`, `docs/FRONTEND_GUIDE.md`, `docs/PROJECT_KNOWLEDGE.md`,
  `docs/CURRENT_STATE.md`, and `docs/CHANGELOG.md`.

## Notes

- The server side is already correct: `backend/middleware/permissions.js` reads effective
  permissions from the database on every request. This work is client-side.
- The core cause: the client knows the permission changed, but the open page never used the new
  permission and never reloaded its data.
- Dashboard also calls `plantilla.view` endpoints (Organizational Overview); that part still relies
  on its request error. The page-level gate uses the dashboard's primary `employees.view` guard.
- The previous TODO list (installer / upgrade hardening, 1.1.5) was replaced by this file on
  2026-12-20. Its history is in `docs/CHANGELOG.md` and git.

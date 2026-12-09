# Automatic Data Refresh with Configurable Settings Implementation Plan

> **Superseded 2026-11-30:** the automatic refresh scheduler and its settings were removed; WebSocket push with targeted refresh is the current design. This plan is historical and must not be executed as written. See [FRONTEND_GUIDE.md](../../FRONTEND_GUIDE.md) and [PROJECT_KNOWLEDGE.md](../../PROJECT_KNOWLEDGE.md).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the navbar refresh icon a real manual-refresh action and add a user-configurable automatic background refresh under Settings → Appearance & Preferences.

**Architecture:** Keep `RefreshContext` as the single refresh bus: pages register silent loaders by key, the bus runs them on a configurable interval (or on manual click), and reports status. Extend the existing `ThemeContext` into the single owner of `users.preferences` so theme and refresh settings cannot overwrite one another. The navbar button and settings panel consume those contexts; no new API endpoints or dependencies.

**Tech Stack:** React 19, Vite, Node tests (`node --test`), existing `accountApi` preferences endpoint, existing `toast` store, existing `SelectDropdown`.

**Spec:** user request in conversation, 2026-11-25.

## Global Constraints

- Backend DB is source of truth; every refresh must call existing API-backed loaders, never just re-render state.
- Default interval: 60 seconds. Options: 30 s, 45 s, 60 s, 2 min, 5 min.
- Preferences persist per signed-in user in `users.preferences` via `GET/PUT /api/account/preferences`; never localStorage for these settings.
- Manual navbar refresh works when automatic refresh is disabled.
- No overlapping refresh requests; skip ticks when tab hidden or an input/textarea/select/contenteditable has focus.
- Silent loaders must not flip page loading state or clear drafts/filters/pagination.
- Reuse `showSuccess` / `showError` from `frontend/src/utils/toast.js`; no native `alert`.
- Leave work uncommitted — the user commits (project AGENTS.md).
- No new dependencies.

## Review Focus

- Two existing polls double-fetch: `useAutoRefresh` (30 s, Dashboard/Employees) and `RefreshContext` (60 s). Remove the duplicates so one configured schedule exists.
- A user typing in a form must not be interrupted; focused input must suppress automatic ticks.
- Theme and refresh settings share one JSON preferences column; a partial write must not erase the other setting.
- Navbar indicator is currently `aria-hidden` and has no handler; make it a real accessible button without changing its visual design.
- Last successful sync / next scheduled refresh must be presented without a new backend field.

---

### Task 1: Refresh preference model and single preferences owner

**Files:**
- Create: `frontend/src/utils/refreshPreferences.js`
- Modify: `frontend/src/context/ThemeContext.jsx`
- Modify: `frontend/src/context/theme-context.js`
- Modify: `frontend/src/App.jsx`
- Modify: `frontend/src/layout/mainlayout.jsx`
- Test: `frontend/tests/refreshPreferences.test.mjs`

**Interfaces:**
- Produces: `REFRESH_INTERVAL_OPTIONS` (`[{ value: number, label: string }]`), `DEFAULT_REFRESH_INTERVAL_MS = 60000`, `normalizeRefreshPreferences(prefs) -> { theme: string, autoRefreshEnabled: boolean, refreshIntervalMs: number }`.
- Produces: `useAutoRefreshPreferences()` from `context/ThemeContext.jsx` returning `{ autoRefreshEnabled, refreshIntervalMs, lastSyncedAt, setAutoRefreshEnabled, setRefreshIntervalMs, setLastSyncedAt }`.
- `useTheme()` keeps returning `{ theme, setTheme }` unchanged.

- [ ] **Step 1: Write failing tests** for `normalizeRefreshPreferences`: default when prefs null, unknown interval → 60000, valid 30000/45000/60000/120000/300000 preserved, `autoRefreshEnabled` non-boolean → true, theme normalization unchanged.
- [ ] **Step 2:** Run `node --test tests/refreshPreferences.test.mjs`, confirm failure for missing module.
- [ ] **Step 3:** Implement `refreshPreferences.js` with the five exact option values and normalizer.
- [ ] **Step 4:** Extend `ThemeProvider` to hold the merged preferences object, normalize all fields on load, and persist the **whole** object on any change with the existing `skipNextPersistRef` guard. Keep `data-theme` effect. Export `useAutoRefreshPreferences()`.
- [ ] **Step 5:** Hoist `ThemeProvider` from `mainlayout.jsx` into `App.jsx` **above** `RefreshProvider`, so the refresh bus can read preferences; remove the duplicate wrapper from `MainLayout`. `useTheme()` consumers stay unchanged.
- [ ] **Step 6:** Run the preference tests, confirm pass.
- [ ] **Step 7:** Run `npx eslint` on touched files. Leave uncommitted.

### Task 2: Centralize refresh scheduling and status in RefreshContext

**Files:**
- Modify: `frontend/src/contexts/RefreshContext.jsx`
- Test: `frontend/tests/refreshContext.test.mjs`

**Interfaces:**
- Consumes: `useAutoRefreshPreferences()` from Task 1.
- Produces: `useRefresh()` returning `{ register, refresh, refreshAll, isRefreshing, lastSyncedAt, nextRefreshAt }`.
- `refresh(keys, { notify = false } = {}) -> Promise<boolean>`; `refreshAll(options)` delegates to `refresh(undefined, options)`.

- [ ] **Step 1:** Write source/behavior tests: no `setInterval` when `autoRefreshEnabled` is false, interval effect depends on `refreshIntervalMs`, timer cleared on unmount, `inFlightRef` guard present, `nextRefreshAt` reset after interval change, `lastSyncedAt` set only when every loader succeeded.
- [ ] **Step 2:** Run tests, confirm failure.
- [ ] **Step 3:** Implement: read prefs from context, schedule with `setInterval` keyed on enabled + interval, reset `nextRefreshAt` when the interval changes, skip on hidden tab, focused editable element, or in-flight; call loaders via `Promise.allSettled`; set `lastSyncedAt` only when no rejections; expose status fields. Remove the hardcoded 60 s default poll.
- [ ] **Step 4:** Run tests, confirm pass; lint touched files.

### Task 3: Navbar manual refresh button and feedback

**Files:**
- Modify: `frontend/src/components/Navbar.jsx`
- Modify: `frontend/src/components/AutoRefreshIndicator.jsx`
- Modify: `frontend/src/styles/components/AutoRefreshIndicator.css`
- Modify: `frontend/src/styles/layout/mainlayout.css`
- Test: `frontend/tests/navbarManualRefresh.test.mjs`

**Interfaces:**
- Consumes: `useRefresh()` from Task 2, `showSuccess`/`showError` from `utils/toast.js`.

- [ ] **Step 1:** Write source assertions: `AutoRefreshIndicator` renders a `<button type="button">` with `onClick`, toolbar calls `refreshAll()`, success/error toasts, `disabled={isRefreshing}`, no `aria-hidden` on the button, spinner class retained.
- [ ] **Step 2:** Run tests, confirm failure.
- [ ] **Step 3:** Convert indicator to a real button, wire click handler in Navbar using `useRefresh()`, guard with `isRefreshing`, show `showSuccess("Data synchronized.")` / `showError("Could not refresh data.")`. Keep existing title/spin CSS; add disabled cursor.
- [ ] **Step 4:** Remove the now-redundant `dashboard-refresh-status` listener from Navbar only if status comes from context; keep `AutoRefreshIndicator` visually identical.
- [ ] **Step 5:** Run tests, confirm pass; lint; build.

### Task 4: Settings → Appearance & Preferences UI

**Files:**
- Modify: `frontend/src/components/DisplaySettings.jsx`
- Modify: `frontend/src/styles/components/DisplaySettings.css`
- Test: `frontend/tests/displaySettingsAutoRefresh.test.mjs`

**Interfaces:**
- Consumes: `useAutoRefreshPreferences()` and `useRefresh()`.

- [ ] **Step 1:** Write source assertions: section title `Automatic Data Refresh`, `role="switch"` toggle, `SelectDropdown` with five interval options, status lines showing enabled/disabled, interval, last successful sync, next refresh.
- [ ] **Step 2:** Run tests, confirm failure.
- [ ] **Step 3:** Add a `.display-card` after Theme with the toggle (`aria-checked` from settings), interval dropdown (`onChange` sets ms immediately), and an info block using `lastSyncedAt` / `nextRefreshAt` formatted with `Intl.DateTimeFormat`. Add scoped CSS using existing tokens.
- [ ] **Step 4:** Run tests, confirm pass; lint; build.

### Task 5: Remove duplicate polls and register remaining datasets

**Files:**
- Modify: `frontend/src/pages/Dashboard.jsx`
- Modify: `frontend/src/pages/Employees.jsx`
- Modify: `frontend/src/components/organizational-unit/OrganizationalUnitDashboard.jsx`
- Test: `frontend/tests/refreshCoverage.test.mjs`

**Interfaces:**
- Consumes: `useRegisterRefresh(key, fn)` from `RefreshContext`.

- [ ] **Step 1:** Write source assertions: no `useAutoRefresh` in Dashboard/Employees, `"dashboard"`, `"employees"`, `"contracts"` and new `"organizational"` / `"vacant-plantilla"` registrations exist, every registered loader calls a loader with `{ silent: true }`.
- [ ] **Step 2:** Run tests, confirm failure.
- [ ] **Step 3:** Remove `useAutoRefresh` imports/calls and the `dashboard-refresh-status` dispatches; rely on context status. Add `useRegisterRefresh("organizational", ...)` that silently refetches `getOrganizationalUnitsOverview()` and `useRegisterRefresh("vacant-plantilla", ...)` that refetches `getDropdownOptions()`; update state without resetting `selectedCode`, `unitSearch`, table filters or drafts.
- [ ] **Step 4:** Run tests, confirm pass; lint; build; full `node --test` (expect only the pre-existing passcode CRLF failure).

### Task 6: Documentation and final verification

**Files:** Modify `docs/FRONTEND_GUIDE.md`, `docs/PROJECT_KNOWLEDGE.md`, `docs/CHANGELOG.md`.

- [ ] **Step 1:** Update navigation/refresh docs: one configurable central scheduler, navbar button behavior, preferences keys.
- [ ] **Step 2:** Run `npm test`, `npm run lint`, `npm run build`, `node docs/check-docs.mjs`; record real results; the old TIN pre-existing failure is gone as of the 2026-11-30 audit.
- [ ] **Step 3:** Review `git diff`; leave all changes uncommitted.

## Execution Handoff

Plan complete. Await review and execution-method choice before editing.

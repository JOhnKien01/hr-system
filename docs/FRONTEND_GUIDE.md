# Frontend Guide

> Verified against the code (2026-11-07). Vite 8 + React 19, ESM, react-router-dom 7. See also the [AI Guidebook](AI_GUIDEBOOK.md).

## Application structure

- Bootstrap: `src/main.jsx` → `App.jsx` (`RefreshProvider` + router + `ToastHost`, 5-min expired-draft purge) → `src/routes/index.jsx` (`createBrowserRouter`).
- Layout: `src/layout/mainlayout.jsx` mounts `ThemeProvider > AccountProvider > SecurityPasscodeProvider > SecurityPasscodeGate` plus Navbar/Sidebar and `<Outlet/>`. The gate is a UI convenience only — it hides/inerts the mounted page while the session stays authorised, so server endpoints must re-verify the passcode for anything sensitive (see `docs/SECURITY_RULES.md`). Purge dialogs read `lockoutUntil` from the context and show the same server-driven countdown as the unlock screen.

## Routing

| Path | Page | Access |
| --- | --- | --- |
| `/`, `/register`, `/verify`, `/contact-it-support`, `/not-found` | LoginPage, Register, VerifyEmail, ContactItSupport, NotFound | public |
| `/reset-password` | ResetPassword | public, and rendered **outside** `PublicRoute`: the emailed reset link must open the Set New Password form even when the browser still holds a session (otherwise the guard would bounce it to `/dashboard`) |
| `/dashboard`, `/employees`, `/position-history`, `/position-history/:plantillaId` (detail, not in the sidebar), `/employee/:id`, `/contract-of-service(+ /profile/:employeeId)`, `/archive`, `/trash-bin`, `/history`, `/notifications`, `/settings`(nested: backup-recovery, display, security, privacy, system, retirement, about), `/settings/profile-settings`, `/under-maintenance` | corresponding pages in `src/pages/` | protected |
| `*` | NotFound (inside MainLayout when logged in) | protected |

Guards: `routes/protectedroute.jsx` and `publicroute.jsx` call `getMe()` (`GET /api/auth/me`, 10 s cache). Statuses: `checking` → nothing; `guest`/`ok` redirects per guard; `offline` (transport failure) renders `OfflineSessionGuard` instead of deauthing. Protected routes establish the audit actor (`setActor(email)`).

## State management

Plain React contexts — no state library. Both `src/context/` (mounted in MainLayout) and `src/contexts/RefreshContext.jsx` (mounted in App) exist:

- `context/AccountContext.jsx` — profile via `getAccount()` with localStorage fallback; `reload()` after saves.
- `context/ThemeContext.jsx` — 2 themes (Light default, Blue) on `<html data-theme>`; persisted **server-side** (`/api/account/preferences`), not localStorage.
- `context/SecurityPasscodeContext.jsx` — passcode app-lock state, inactivity auto-lock timer (default 5 min, 1–120 clamp), `locked` intentionally not persisted (refresh starts locked).
- `contexts/RefreshContext.jsx` — refresh bus: pages `useRegisterRefresh(key, fn)`; 60 s poll (overridable via `VITE_REFRESH_INTERVAL_MS`), paused on hidden tab.

## API communication

- All HTTP through `src/api/*` (13 modules, one per backend area); each builds `API_URL` from `VITE_API_URL` (default `/api`).
- Underneath: `utils/logger.js` `apiFetch` (credentials include, `X-Request-Id`, `X-Actor` on mutations, redacted logging) + `utils/fetchWithTimeout.js` (20 s abort, `code:'TIMEOUT'`). **Never call raw `fetch`.**
- Vite dev proxy: `/api` → `VITE_API_PROXY_TARGET` (default `http://localhost:5000`), `host: true`, strict port 5173.

## Component organization

`src/components/` (~83 files) reuses existing primitives — check these before writing new UI:

- Tables/rows/toolbars: `EmployeeTable`, `EmployeeRow`, `ContractofServiceTable`, `ServiceRecordTable`, `EditableRow`, `BulkActionBar`.
- Modals: `ConfirmDialog` (+ `useConfirmCountdown` 3 s gate), `ArchiveConfirmDialog`, `HistoryCleanupDialog`, `TrashCleanupDialog`, `ManageContractModal`, `CertificateModal`, `COSCertificateModal`, `ExportPreviewModal`.
- Form fields: `FormFields.jsx` (`Field`, `ComboField`), `DatePicker` (custom), `SexRadio`, `SecurityPasscodeField`.
- Selects: `SelectDropdown`, `FilterDropdown`, `SortDropdown`.
- Dropdown open/close state: `hooks/useDropdown.js` backed by `utils/dropdownManager.js` — one app-wide registry, so opening any custom dropdown closes the previously open one; returns the usual `[isOpen, setIsOpen]` pair. New dropdowns adopt this hook instead of their own `useState(false)` (outside-click handling stays per component). `DatePicker` is deliberately outside the registry.
- Feedback: `ToastHost` (global, via `utils/toast.js`), `EmptyState`, `LoadStateMessage`, `PageLoader`, `AutoRefreshIndicator`, `DraftStatusIndicator`.
- Security/layout: `SecurityPasscode*`, `OfflineSessionGuard`, `Navbar`, `Sidebar`, `ProfileHeader/ProfileTabs`.
- Header branding: `Navbar` is a fixed, theme-independent bar (not the themed `--bg-secondary` surface): 70px, full width, no border (`.layout-navbar` supplies none either). Its surface is the official `public/Banner.png` artwork — flag ribbon at the far left, blue field, red/yellow ribbons sweeping right — painted with `background-size: 100% 100%` so it always fills the bar and keeps the art's flag and ribbons aligned with the bar's edges at every width. The artwork already contains the flag, so do not re-add the old flag SVG or `.navbar-art` ribbon paths, and there is no white strip on the right any more. Because the painted flag ends at ~9% of the image, `.navbar-identity` uses `padding-left: 9.4%` to keep the DOTr seal (and the 15px/11.5px wordmark) off it. All four logos share one height via `--navbar-logo-size` (44px, 40px ≤1440, 34px ≤768, 28px ≤420): the DOTr seal, both agency seals and the Bagong Pilipinas frame use it, and the frame's width is `calc(... * 1.19)` so the emblem renders at that height while its caption stays cropped — give the seals and the emblem a shared size, never per-logo sizes. Controls keep their sizes (20px `AutoRefreshIndicator`, 38px bell + 16px badge, 38px avatar, 13px username, 16px chevron) but are white/near-white because the whole bar is dark; at ≤640px a soft navy scrim on `.navbar-right::before` keeps them legible where the ribbons pass underneath. The Bagong Pilipinas public asset's own dark-blue caption is trimmed by its 50×42 frame (no scaling or distortion) and the brand name is white type. The refresh glyph is the existing `AutoRefreshIndicator` (status only, not a manual-refresh control). Logos come from `frontend/public/` (`Banner.png`, `Bagong_Pilipinas_Logo.svg.webp`, `Land_Transportation_Office.svg.webp`, `LTFRB_Seal.svg.webp`) and `src/assets/Dotr_logo.png`; always keep them proportional with `object-fit: contain` and never larger than the DOTr seal.
- Notifications: `components/NotificationCenter.jsx`-adjacent shared UI — `hooks/useNotifications.js` (state + per-user lifecycle + cross-consumer sync), `components/NotificationItem.jsx` (row + three-dot menu), `pages/NotificationCenterPage.jsx` (settings subpage at `/settings/notifications`), `utils/notificationCenter.js` (tab filter + click-through routing), `utils/notificationIcons.js`. No permanent delete; archived rows live in the Archived tab.
- Leave ledger (employee profile tab): `components/LeaveRecordsTab.jsx` owns loading (`GET /employees/:id/leave-ledger?year=`), year selection, loading/error/empty states and saving; `LeaveSummaryCards`, `LeaveYearSection`, `LeaveLedgerTable`, `LeaveEntryModal`, `LeaveEditDrawer`, `LeaveChangeHistory` render it. `api/leaveApi.js` is the only client — the old `utils/leaveRecordsService.js` mock was deleted, so every figure on the tab comes from the API. Row field names are the legacy UI ones (`vlEarned`, `vlAbsWithPay`, `vlBalance`, …) plus `entryType`/`transactionType`/`period`. `LeaveEntryModal` adds a line (manual values only); `LeaveEditDrawer` corrects a line in place (a reason is required) and shows a read-only balance preview; accrual rows are not editable (the backend rejects it).

## State, forms and validation

- The Employees list's search and Filters panel are server-side: `pages/Employees.jsx` debounces the toolbar term (300 ms) and passes it plus `activeFilters` to `getAllEmployees({ q, filters })`, then replaces the list with the response; do **not** re-apply them in `filteredEmployees`, and do not assume `employees` holds the population (it holds the current page of matches). A single effect re-queries on a search or filter change (silent — no loader flash), and "Load more" sends the same `q`/`filters`. Sorting is server-side as well: `listSort` collapses the column `sortConfig` (or `dateAdded`'s `newest`/`oldest`, which are ordering values rather than filters) into `sort`/`dir` on the same request, and `sortedEmployees` is just the returned page — do not add a client `.sort()` over it, or the loaded rows would disagree with the pages fetched after them (ties are broken by comparators in SQL). A sort change therefore also triggers the silent re-query and resets `visibleCount`; only the name-column display form (`sortConfig.key === "last_name"`) is still decided in the browser.
- The Archive and Trash Bin pages (`pages/Archive.jsx`, `pages/TrashBin.jsx`) own four paged lists — archived/trashed employees and archived/trashed contracts — fetched 50 rows at a time (`LIST_PAGE_SIZE`). The toolbar search (debounced 300 ms) and the `SortDropdown`/column sort are sent to the server as `q`/`sort`/`dir` through `recordStateApi`/`contractApi`, and the tables render the response unchanged: do not re-`filter` or re-`sort` those rows, because only one page is in memory. `total` from each response drives the header/tab counts and `hasMore` for the tables' "Load more" (their `onLoadMore`/`loadingMore` props), a search or sort change re-queries the first page silently, and a failed *next* page shows a warning instead of clearing the rows already shown. The PDF export prints the rows currently loaded (search and order already applied by the server).
- Forms: `FormFields.jsx` + `utils/validation.js` — `validateForm(formData, context)` → `{fields, isValid}`, `buildPayload()` (trim/normalize TIN), `mapServerFieldErrors()` (snake_case → camelCase), `focusFirstError()`. Required set per context lives in `validation.js`.
- Name fields are uppercase everywhere: `utils/nameFormat.js` (`toUpperName`, `upperNameValue`, `upperNameFields`) is the single rule. Both Add forms and the shared `PersonalInfoForm` uppercase while typing; the Plantilla/COS profile pages uppercase draft restore, save payloads, the derived full name, header name props and the maiden-name row. No migration — legacy mixed-case rows display uppercase. Non-name fields pass through.
- Account passwords: `utils/passwordRules.js` owns the policy (length ≥ 8, uppercase, lowercase, number, special `@#$%^&*!`) and the strength/percentage helpers. `Register`, `ResetPassword` and the Settings "Change Password" dialog (`AccountSecurity.jsx`) all import it, so registration, the reset link and the in-app change form accept exactly the same passwords; it must stay in step with `PASSWORD_PATTERN` in `backend/middleware/auth.js`. Neither page should hardcode its own copy of the rules.
- Security Passcode: `utils/securityPasscode.js` owns the policy (8–32 letters and numbers, at least one of each, no 4+ runs or common words) plus the checklist/validator used by `SecurityPasscodeScreen` (first-login setup) and `SettingsSecurity` (change). It must stay in step with `backend/utils/passcodePolicy.js`; the server also rejects a passcode equal to the account password. The lock screen's "Forgot Passcode?" panel is a real form: account password + new passcode + confirm, calling `resetPasscode` in the context (`POST /account/security-passcode/reset`), then verifying the new passcode so the gate opens immediately — no email link. The unlock card, the first-login setup card and its "created" confirmation also show the signed-in identity (`AccountIdentity` in the same file): avatar from `useAccountDisplay()` with initials fallback, display name and role/email — context data only, hidden when no account is loaded. The unlock card's footer has a "Sign out" button that runs the navbar's `logout()` (server session ended, local drafts purged, `navigate("/")`) for a locked session that should be abandoned rather than unlocked.
- PH mobile numbers: `utils/validation.js` owns the format (`mobileDigits`, `normalizeMobileNumber`, `formatMobileSubscriber`, `formatMobileDisplay`) — the stored value is always `+639XXXXXXXXX`, the input shows the subscriber digits grouped with a fixed `+63` prefix, and legacy values (`0917…`, `63917…`) are converted on save. `PersonalInfoForm` uses the `mobile` control type for the contact box on both profiles; `Addform`/`ContractServiceAddForm` use the same helpers in their `PhoneField`.
- `PersonalInfoForm` is field-list driven and shared by the Employee Profile and the Contract of Service Profile; the pages name their civil-status key differently (`civil_status_code` vs `civil_status`). The `maiden_name` field is registered once in `FIELD_META` and skipped by the form when civil status ≠ `Married` (either key). That condition is **rendering only**: the pages keep `maiden_name` in their drafts/state and the backend retains the stored value when the row is hidden, so flipping civil status away from Married and back never loses the name.
- `Personal Information` birthplace: the optional `birthplace` field is registered in `PersonalInfoForm` `FIELD_META` (`control: "text"`) and added to each page's personal-fields list right after `date_of_birth` (official: `birthplace`, contract: the key the contract payload uses is `birthplace` too — the contract form state and `buildContractPayload` carry it). The view-mode row renders directly below Date of Birth and the edit draft/save/refresh paths carry it, so the optional birthplace round-trips create → read → edit → clear → save with zero CSS changes.
- Draft autosave: `hooks/useDraft.js` (per user/ form, localStorage, 800 ms debounce, purge on submit/logout). Destructive confirmations get `ConfirmDialog` + countdown.
- Philippine "today": `hooks/usePhilippineToday.js` (no date-fns dependency — the project has no date library).

## Styling

Plain CSS (no Tailwind): `styles/global.css` imports 47 `styles/components/*.css`, 18 `styles/pages/*.css`, 1 layout css; theming via `[data-theme]` (2 themes — Light default and Blue; support in `utils/lightSurface.js`). The application background is one shared wallpaper (`public/wallpaper.png`) painted on `<body>` behind a light-blue overlay (`--app-wallpaper`, `--app-wallpaper-overlay`, fixed/cover) — not per page. Page-level shells (`.layout`, `.layout-content` and the page roots such as `.dashboard`, `.archive-page-shell`, `.login-page`) must stay transparent so it shows; cards, tables, modals, inputs, sidebar and navbar keep their own solid surfaces. Follow the one-CSS-file-per-component convention; avoid inline styles except tiny overrides.

Employee names in tables share one treatment: `.employee-name-link` (Plantilla Employees, `styles/pages/Employees.css`) and `.contract-service-name-button` (the COS/JO table, shared by its active, Archive and Trash variants) both use `var(--font-size-table)`, weight 750, uppercase and a wrapping block box. The COS/JO button is blue `var(--primary-color)` and underlined at rest; `display: block; width: 100%` is what lets long names wrap inside the fixed `col-name` width — do not switch it back to a shrink-wrapping inline box.

## Export and document generation (frontend-only)

- PDF from DOTr letterhead templates in `public/templates/` via pdf-lib (`generateCOE`, `generateCOS`, `exportTemplatePDF`, `serviceRecordForm`, `mergePDF`), jsPDF for non-template docs, SheetJS `xlsx` + `jszip` for spreadsheets. Components: `ExportMenu`, `ExportPreviewModal`, `RecordListExportButton`.
- Adding a backend export endpoint would be a new feature decision, not a like-for-like refactor.

## Reusable utilities and hooks

`src/utils/` (51 files) — highlights: `date.js`/`dateInput.js`, `tableSort.js`, `employeeSelection.js`, `securityPasscode.js`, `recoveryEmail.js`, `dashboardReport.js`, `xlsxPreview.js`, `submitLock.js`, `drafts.js`, `separationDetails.js` (end-of-service display model). `src/hooks/`: `useDraft`, `useConfirmCountdown`, `usePhilippineToday`. Search these before writing parallel logic.

## Testing

- `npm test` → `node --test "tests/**/*.test.mjs"` (55 files, plain ESM importing `../src/...`, framework-less `node:test` + `node:assert/strict`).
- Typical assertions: pure utils (dates, filters, exports/import serialization), computed certificate/PDF geometry, and even CSS-sensitive layout via source-string checks.
- **Known pre-existing failure:** `tests/tinValidation.test.mjs` (TIN message drift vs `utils/validation.js`/`tin.js`). Fixing it is a normal code task, but report it as pre-existing if you didn't touch it.
- Scratch files: `frontend/tests/tmp_*` and `src/App.jsx.bak` exist in the worktree; don't copy them as patterns.

# Implementation History (Changelog)

## 2026-12-23 - Frontend test suite green again; ledger View Record restored

- **Module:** `frontend/src/components/leave/LeaveLedgerTable.jsx` (source fix); `frontend/tests/employeeTableLayout.test.mjs`, `profileSuspensionActions.test.mjs`, `annualLeaveOverview.test.mjs`, `changePasscodeModal.test.mjs`, `pinAutoSubmit.test.mjs`, `securityPasscodeProgressive.test.mjs`, `loginPasswordFeedback.test.mjs`, `positionManagement.test.mjs`, `settingsNavigation.test.mjs`, `leaveInlineEdit.test.mjs`, `leaveDateSelection.test.mjs`, `profileXLSX.test.mjs`; docs - `CHANGELOG.md`.
- **Summary:** the whole frontend suite now passes (870/870, was 855/869 with 14 failing). **One real regression was found and fixed:** commit `49fdbef8` (monetization flow) deleted the **View Record** item from the leave ledger row menu, which left `LeaveRecordDetails` and the `"view"` row action in `LeaveRecordsTab` unreachable. The item is back (read-only, so it stays enabled when writes are locked) and `Eye` is imported again. The other 11 failures were stale source-text expectations and were updated, not weakened: employee table markup now carries `has-selection` and the column widths narrowed to fit the 72px Tags column (134/112/140/104/118); `Annual Entitlement` title case; Settings button text is now `Change Passcode`; the unlock buttons add `|| signingOut`; the login test checks the password box handler instead of the whole file (the `setPassword("")` calls belong to the account-switch helpers); the plantilla empty row is `colSpan={isAdmin ? 7 : 6}` and the admin delete button is the only in-row action; the Settings nav collapses at 900px into one scrolling row; leave payloads build with `Object.fromEntries(PARTICULARS_FIELDS.map(({ key, text }) =>`); Others is uppercased on save; the XLSX `G11` maiden-name cell keeps the template's rule. `profileSuspensionActions` now resolves CSS imports to an empty module and uses the real `lucide-react` instead of an icon stub it kept outgrowing.
- **Checks:** `cd frontend && npm test` 870/870; `npm run build` passed. **Not verified:** the restored View Record item was not opened in a browser.

## 2026-12-23 - Version 1.7.0 built (server, private keyed client, public key-free client)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `installer/hris-client.iss`; build output in `installer/output/` (gitignored); docs - `release-notes-1.7.0.md`, `CURRENT_STATE.md`, `CHANGELOG.md`.
- **Summary:** version bumped `1.6.16` to `1.7.0` in all four version places; `npm run check:version` printed `Version consistent: 1.7.0`. `npm run installer:build` passed every stage (payload `app.asar` version 1.7.0, backend `node_modules`, frontend `dist`, `.env.bundle` built from `backend/.env.local` because `installer/config/.env.fixed` is absent) and produced the signed server setup `installer/output/server/DOTr-HRIS-Setup-Server-1.7.0.exe`. It was rebuilt after the ledger View Record fix (see the entry above): 454,292,568 bytes, `sha256:C9FFF0CE8B7A8A4FF736AC87D81B4BCED97C8408848E64EB69D7A3C5A3B96B78`. `npm run installer:build:client` produced the private keyed client setup `installer/output/client/private/DOTr-HRIS-Client-Setup-1.7.0-private-keyed.exe` (284,640,536 bytes, `sha256:85F237443FEA1E597E45092D3FF239690833922719EE138BFF99D872A79949BD`); after holding `installer/config/tailscale-client.json` aside, the same command produced key-free `installer/output/client/public/DOTr-HRIS-Client-Setup-1.7.0.exe` (284,640,392 bytes, `sha256:8FD6248FF97EE61DF61F85697813BBD7A11EA9FE59DD10BEA57B60248D00E16E`, `hris-client.iss ships no embedded Tailscale auth key` OK); the key file was restored. All three setups are signed `CN=jjcompany` with signature status `Valid`.
- **Not verified:** no setup was installed or run; the tag screens and the per-account Google sign-in were not viewed in the app; nothing was uploaded to GitHub. The work (version files + docs) is uncommitted.

## 2026-12-22 - Add Position can create a new position title

- **Module:** `backend/controllers/positionHistoryController.js`, `backend/middleware/validators.js`, `frontend/src/components/position-history/PositionCreateModal.jsx`, `frontend/src/utils/positionEdit.js`, `frontend/src/styles/pages/PositionHistoryDetail.css`; tests - `backend/tests/positionCreate.test.js`, `frontend/tests/positionCreate.test.mjs`; docs - `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CHANGELOG.md`.
- **Summary:** the Add Position form's Position Title field now has an existing-title dropdown and a **New position title** mode: two inputs for the title and its Position Code (1–20 letters, digits or hyphens; title up to 150 chars). `POST /api/positions` accepts `newPositionTitle` + `newPositionCode` instead of `positionId`; inside the same transaction it refuses a duplicate title (case-insensitive, 409), inserts the new `positions` row and uses its id for the plantilla item. Passcode and admin guards are unchanged. No schema change.
- **Checks:** `node --test` positionCreate (10/10 backend static, 10/10 frontend), `node --check` on the touched backend files, `cd frontend && npx vite build` passed. **Not verified:** not run against a database or viewed in a browser.

## 2026-12-22 - Lazy row select circles on multi-select tables

- **Module:** `frontend/src/components/employees/EmployeeTable.jsx`, `frontend/src/components/contracts/ContractofServiceTable.jsx`, `frontend/src/components/service-records/ServiceRecordTable.jsx`, `frontend/src/styles/pages/Employees.css`, `frontend/src/styles/components/ContractServiceTable.css`, `frontend/src/styles/components/ServiceRecordTable.css`; docs - `CHANGELOG.md`.
- **Summary:** row select circles stay hidden while a table has no selection; on the Employees and COS/JO tables the row numbers stay visible and keep their position (the hidden circle keeps its space). On the **Service Record table** the row numbers are hidden with the circles until a selection exists or the row is hovered/focused. Header Select All stays visible on all three tables. The header Select All checkbox stays visible; clicking it selects all rows and reveals every circle. Hovering or focusing a row reveals its circle, so one row can be selected first — once any row is selected, all circles show (checked state as is). Touch devices keep circles visible (no hover). Cleared selection (Clear / deselect all) hides them again.
- **Checks:** `cd frontend && npm run build` passed. **Not verified:** not viewed in a browser.

## 2026-12-22 - Popup and context-menu click-through fix

- **Module:** new `frontend/src/hooks/useContextMenuDismiss.js`; edited `components/employees/EmployeeTable.jsx`, `components/contracts/ContractofServiceTable.jsx`, `components/service-records/ServiceRecordTable.jsx`, `components/leave/LeaveLedgerTable.jsx`, `pages/BackupRecoveryPage.jsx`, `pages/ContractServiceProfile.jsx`; `components/tags/TagPicker.jsx`, `components/tags/TagManager.jsx`; docs - `CHANGELOG.md`.
- **Summary:** an outside click now only closes a context menu / row action menu. The hook intercepts the outside mousedown in capture phase (closing the menu) and swallows the following click, so the table row or button behind the menu is not activated (no accidental profile open). Right-click is left to each menu's own `contextmenu` logic. Tag picker and Manage tags use the same swallow pattern. Tag picker scroll inside its own list/form no longer closes it.
- **Checks:** `cd frontend && npm run build` passed; `npx eslint src/hooks/useContextMenuDismiss.js` clean. **Not verified:** not tested in a browser.

## 2026-12-22 - Personnel tags (in progress): profile chips step

- **Module:** `frontend/src/components/employees/ProfileHeader.jsx`, `frontend/src/components/contracts/ContractServiceProfileHeader.jsx`, `frontend/src/components/tags/TagChips.jsx`, `frontend/src/pages/EmployeeProfile.jsx`, `frontend/src/pages/ContractServiceProfile.jsx`, `frontend/src/styles/pages/EmployeeProfile.css`; also `Employees.jsx` / `ContractofService.jsx` tag order after assign; docs - `PERSONNEL_TAGS_PLAN.md`, `CHANGELOG.md`.
- **Summary:** named tag chips with "+ Add tag" now show in the center of both profile headers (between name block and action buttons, no new header row; wraps and stacks on narrow screens). Chips are read-only on archived/trashed profiles. Row tags re-sort A-Z right after assign; backend list/profile tags are already ordered A-Z (case-insensitive). Also: Employees tag filter now uses the server's `tags` query key, advanced Reset clears tags, Tags column is first after the checkbox, and `Tags.css` was restyled.
- **Checks:** `cd frontend && npm run build` passed; eslint on `TagChips` and both headers shows only pre-existing unused-prop errors. **Not verified:** not viewed in a browser.

## 2026-12-22 - Personnel tags (in progress): tables, bulk action, filters step

- **Module:** `frontend/src/pages/Employees.jsx`, `frontend/src/pages/ContractofService.jsx`, `frontend/src/components/employees/{EmployeeTable,EmployeeRow,EmployeeToolbar}.jsx`, `frontend/src/components/contracts/{ContractofServiceTable,ContractofServiceToolbar}.jsx`, `frontend/src/styles/pages/Employees.css`, `frontend/src/styles/components/ContractServiceTable.css`, `frontend/src/styles/components/Tags.css`; docs - `FRONTEND_GUIDE.md`, `PERSONNEL_TAGS_PLAN.md`, `CHANGELOG.md`.
- **Summary:** fixed 72px Tags column in both active tables (only with `tags.view`) showing `TagDots` with picker, row state update, confirm-before-remove; bulk **Tag** action in both bulk bars; Tags filter group + chips + clear in both toolbars (match all; server-side `tags` query on Employees with URL sync, client-side on COS/JO with `listState`); quiet refresh on `listVersion`. No archive/trash tags column in v1. No DB change.
- **Checks:** `cd frontend && npm run build` passed; `tagColor.test.mjs` 4/4; eslint on touched files shows only pre-existing errors in unchanged lines. **Not verified:** no browser/UI check; row/tag interaction not run in a live app.
- **Follow-up fix:** The Employees page sent the tag filter under `tagFilter`, while `GET /api/employees` reads `tags`, so the tag filter was ignored and all rows stayed visible. `activeFilters` now uses the `tags` key (and `filterKey` reads `activeFilters.tags`); build passed. Also moved the Tags column to be the first data column and restyled `Tags.css`; not viewed in a browser.

## 2026-12-22 - Personnel tags (in progress): frontend foundation step

- **Module:** new `frontend/src/api/tagApi.js`, `src/context/TagContext.jsx`, `src/context/tags.js`, `src/components/tags/{TagDot,TagColorPicker,TagDots,TagPicker,TagChips,TagManager}.jsx`, `src/styles/components/Tags.css`, `src/utils/tagColor.js`, `frontend/tests/tagColor.test.mjs`; edited `src/layout/mainlayout.jsx` (mounts `TagProvider` inside `AccountProvider`); docs - `FRONTEND_GUIDE.md`, `PERSONNEL_TAGS_PLAN.md`, `CHANGELOG.md`. Nothing wired to tables/profiles yet.
- **Summary:** shared tag list context with permission flags and toast-raising mutations; tag API client; dots cell with hover tooltip (max 3 dots + `+N`); picker popover with assign/unassign (remove asks first), create form (name 30-char cap, 8 presets + color wheel + HEX/RGB field), manage modal (rename/recolor/delete); profile chips component. CSS uses theme tokens only.
- **Checks:** `frontend/tests/tagColor.test.mjs` 4/4; `permissionGate` + `permissionPages` 10/10; `npx eslint` on all new/changed frontend files clean; `cd frontend && npm run build` passed. **Not verified:** no page uses the components yet; not opened in a browser.

## 2026-12-22 - Personnel tags (in progress): backend API step

- **Module:** `backend/utils/permissions.js`, new `utils/personnelTags.js`, new `controllers/tagController.js`, new `routes/tagRoutes.js`, `backend/app.js`, `employeeController.js`, `recordStateController.js`; docs - `BACKEND_GUIDE.md`, `SECURITY_RULES.md`, `PERSONNEL_TAGS_PLAN.md`, `CHANGELOG.md`. No UI yet.
- **Summary:** added the `tags` permission module (`view`, `create`, `assign`, `edit`, `delete`; admin `full`, user `{ view, create, assign }`), `/api/tags` CRUD + assign/unassign routes, `tags` arrays on employee/contract list, profile, archive and trash rows when the caller has `tags.view`, and a match-all `tags` filter on `GET /api/employees`. Tag delete and personnel purge cascade links; archive/trash leave tags intact; `resetData.js` keeps the shared tag list and clears links by cascade.
- **Checks:** `node --check` on touched files; new DB-backed `backend/tests/personnelTags.test.js` 2/2 on `hris_test` with `ENV_FILE=.env.test`; `permissionCoverage.test.js` 4/4, `dashboardPermission`, `historicalRecord`, `purgeTrashSelected`, `contractProfileSave` pass. **Existing unrelated failures seen:** `trashListState.test.js` 2 tests (its stub for `employeeController` lacks `readListParam`, which the controller already imported before this change); frontend `npm test` 11 tests (leave/plantilla/settings drift). **Not verified:** HTTP route stack not started; migration not yet applied to live `hris`; no frontend yet.

## 2026-12-22 - Personnel tags (in progress): schema step

- **Module:** new `backend/migrations/migrate_personnel_tags.js`; docs - `DATABASE_GUIDE.md`, new `PERSONNEL_TAGS_PLAN.md`, `CHANGELOG.md`. No API or UI change yet.
- **Summary:** added `tags` (shared tag list: `tag_id`, `name` VARCHAR(30) UNIQUE case-insensitive, `color` HEX `#RRGGBB`, `created_by` FK users SET NULL, timestamps) and `personnel_tags` (PK `(personnel_id, tag_id)`, FKs to personnel and tags ON DELETE CASCADE, `assigned_by` FK users SET NULL, `assigned_at`). Full design and remaining steps live in `docs/PERSONNEL_TAGS_PLAN.md`.
- **Checks:** migration applied to disposable `hris_test` with `ENV_FILE=.env.test` (direct run twice = idempotent, then via `autoMigrate` which recorded it in `schema_migrations`); tables/columns/indexes/FKs verified in `information_schema`; duplicate name with different case rejected (`ER_DUP_ENTRY`) in a rolled-back transaction. **Not verified:** not yet applied to live `hris` (applies on next backend start against `.env.local`, or manually with user approval); no routes/UI/tests yet.

## 2026-12-22 - Per-account Google sessions in the desktop sign-in window

- **Module:** `desktop/main.js`, `desktop/google-auth.html`, `desktop/google-auth-preload.js`, `backend/middleware/auth.js`; docs - `CHANGELOG.md`, `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`. No schema change.
- **Summary:** each saved Google account now has its own persistent Electron session (`persist:google-<id>`), listed in `<userData>/google-accounts.json`. The sign-in window's toolbar has a **Saved accounts** panel with **Sign in** (loads that account's session with `login_hint`) and **Remove** (clears only that account's session) per account, plus **Use another account**. A new sign-in runs in a fresh session and is saved when the backend callback reports the verified Google email. **Remove all** stays as a safety net and also clears Google data left in the default session. The backend `/api/auth/google` route now accepts a validated `login_hint`, and the Google callback adds `google_email` to its success redirect (the desktop window reads it for the saved-account label and removes it before loading the app page).
- **Limitation:** Google still owns its sign-in page; if a user picks a different account inside Google's own chooser while using a saved account, that session's cookie store can hold both accounts. The app's account label follows the account Google verified last.
- **Fix (same day, after the first desktop test):** the app's own login cookie (server session) was left in the account partition, so the main window loaded the app without a session and showed the login page again. `copyAppCookies` now copies non-Google cookies default session → partition before each mount (keeps the Link Google flow working) and partition → default before the main window loads the callback URL. `mount` also resets `authFinished` and clears the pending close timer so a second sign-in in the same window can finish. The **Saved accounts** panel now takes the whole window: `auth:google-accounts-view` detaches the Google view while the panel is open (`google-auth-preload.js` `setAccountsView`, replacing the old toolbar-height handler) and adds it back when the panel closes or an account is picked; `mount` keeps a new view detached while the panel is open. The Google sign-in window now sets `icon: desktop/assets/app-icon.ico` like the main window, so it no longer shows the default Electron icon in the title bar.
- **Checks:** `node --check` on the touched files; `npm run test:desktop` 5/5; `backend/tests/googleOAuthRedirect.test.js` 3/3; `backend/tests/googleLoginTakeover.test.js` passed. **Not verified:** the cookie-sync fix is not yet re-tested in the Electron app; not packaged into a new setup.

## 2026-12-22 - Remove saved Google accounts from the Google sign-in window

- **Module:** `desktop/main.js`, new `desktop/google-auth.html` and `desktop/google-auth-preload.js`, `installer/verify-build.js`; docs - `CHANGELOG.md`, `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`. No schema or backend API change.
- **Summary:** the Electron "Sign in with Google" window now shows a 48px app toolbar above the Google page with a **Remove saved accounts** button. It asks for confirmation, then deletes all Google cookies (Google/YouTube/GStatic/Googleusercontent/Googleapis domains) and Google site storage from the Electron session, and reloads the authorization URL so Google shows its sign-in page instead of the remembered-account chooser. The Google page now renders in a child `WebContentsView`; existing callback, loopback relay and error-page handlers moved to that view. `installer/verify-build.js` requires both new desktop files.
- **Limitation:** Google's chooser cannot remove one account from inside the app; the button removes every remembered Google account on this PC. Google password or account selection is required again afterwards, then the HRIS app lock stays as the second layer.
- **Checks:** `node --check desktop/main.js`, `desktop/google-auth-preload.js`, `installer/verify-build.js` passed; `npm run test:desktop` 5/5. **Not verified:** not opened in the Electron app; not packaged into a new setup.

## 2026-12-22 - Generate Certificate modals follow the Dark theme

- **Module:** `frontend/src/components/certificates/CertificateModal.jsx`, `COSCertificateModal.jsx`; docs - `CHANGELOG.md`, `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`, `FRONTEND_GUIDE.md`. No schema or API change.
- **Summary:** removed `force-light-theme` from both certificate modal roots, so Generate Certificate (COE) and Generate Certificate of Service (COS) use the app theme tokens like the other modals. The PDF preview page stays white because it is drawn by the browser's PDF viewer. The `force-light-theme` class and its `global.css` tokens stay for any surface that needs them.
- **Checks:** `npm run build` in `frontend/` passed. **Not verified:** not viewed in the app in Dark mode.

## 2026-12-21 - Version 1.6.16 built and published (server + key-free public client setup)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `installer/hris-client.iss` (version 1.6.15 → 1.6.16); docs - `CHANGELOG.md`, `CURRENT_STATE.md`, `TODO.md`, `PROJECT_KNOWLEDGE.md`. No schema or API change.
- **Summary:** Bumped the version so existing 1.6.15 installs are offered the Application Lock fix, then built and signed `CN=jjcompany` all three setups (public/private split kept; private build packaged `config\tailscale-client.json`, public did not; key file restored afterwards):
  - `installer/output/server/DOTr-HRIS-Setup-Server-1.6.16.exe` — 454,270,600 bytes, `sha256:6C777E57FE2BD6512260A80F6251B553528C588DB036526F735E77772200661D`.
  - `installer/output/client/public/DOTr-HRIS-Client-Setup-1.6.16.exe` — 284,635,112 bytes, `sha256:7999AC4C7D78B18B040C1929ED0350237D81C9F0C4609046F164581E93614358`.
  - `installer/output/client/private/DOTr-HRIS-Client-Setup-1.6.16-private-keyed.exe` — 284,635,288 bytes, `sha256:CAED8E003898748F924803641695B6B3BAF0BCB616552AC458640D8FF2FF0D97` (private only, never upload).
- **Published:** GitHub release `v1.6.16` (Latest, tag on `backend` commit `ebb3834c`) — https://github.com/JOhnKien01/hr-system/releases/tag/v1.6.16 — server and key-free public client assets uploaded one at a time; sizes and SHA-256 digests verified via API; release notes written in plain language.
- **Checks:** All three builds passed `check:version`, pre/payload/setup verification and signing; `npm run check:version` passed before the build. **Not verified:** installing any of the three setups or browser check of the Application Lock screen.

## 2026-12-21 - All three 1.6.15 setups rebuilt after the output split

- **Module:** build output only (`installer/output/`); docs - `CHANGELOG.md`, `CURRENT_STATE.md`, `BUILD_GUIDE.md`.
- **Summary:** Rebuilt and signed `CN=jjcompany` all three 1.6.15 setups with the app-lock and installer-output changes: server `installer/output/server/DOTr-HRIS-Setup-Server-1.6.15.exe` (454,234,216 bytes, `sha256:100b74fe728fb94aaef955fd5b1c5723821558ce28cc7a4d4edb65ff5260d610`); public client `installer/output/client/public/DOTr-HRIS-Client-Setup-1.6.15.exe` (284,689,440 bytes, `sha256:7bbe0ec7d52e8fd39948f23f6bc6102486675d5c539db45d3ec688bf0a753781`, key-free); private keyed client `installer/output/client/private/DOTr-HRIS-Client-Setup-1.6.15-private-keyed.exe` (284,689,584 bytes, `sha256:c48641bda7a5e58a12af414319e94f0919551fd4c5942b431ee83ae83eb331dc`, embedded Tailscale key; private only, never upload). `installer/config/tailscale-client.json` was held aside for the public build and restored.
- **Checks:** All three builds passed `check:version`, pre/payload/setup verification and signing. Build logs confirm the private setup packaged `config\tailscale-client.json` and the public setup did not. Replaced both assets on GitHub release `v1.6.15` with the rebuilt server and public client setups, updated the release notes (sizes, hashes, Application Lock fix), and checked the uploaded digests match. **Not verified:** installing any of the three setups.

## 2026-12-21 - Client setup output split into public and private folders

- **Module:** `installer/hris-client.iss`, `installer/sign-artifacts.js`, `installer/verify-build.js`, `installer/output/client/` (gitignored build output); docs - `BUILD_GUIDE.md`, `ENVIRONMENT_GUIDE.md`, `RELEASE_NOTES_GUIDE.md`, `TAILSCALE_GUIDE.md`, `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** Client setup builds now go to `installer/output/client/public/` for key-free builds and `installer/output/client/private/` for builds with embedded Tailscale key (`installer/config/tailscale-client.json` present, file name ends `-private-keyed`). `hris-client.iss` picks the folder and name with a preprocessor check; `sign-artifacts.js` and `verify-build.js` use the same check. Existing setups were moved: key-free `1.6.10`-`1.6.15` to `public/`, `1.6.15-private-keyed` to `private/`.
- **Checks:** `node installer/verify-build.js client-setup` passed against the private build (the key file is present). Full client build and ISCC compile were not run. **Not verified:** compiling `hris-client.iss` with and without the key file; installing a setup.

## 2026-12-20 - Backup actions require the Application Lock

- **Module:** `frontend/src/pages/BackupRecoveryPage.jsx`, `frontend/src/api/backupApi.js`, `backend/routes/backupRoutes.js`, `backend/middleware/requirePasscode.js`; tests — `backend/tests/backupPasscodeGuard.test.js` (new); docs — `SECURITY_RULES.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** Local Restore, Save file, Delete (single/bulk), Restore from file, and cloud Retrieve/Delete (single/bulk) now confirm the configured Application Lock (PIN or Security Passcode) with `SecurityPasscodeConfirmDialog`. The same endpoints re-verify the passcode server-side behind a per-user limiter, matching the trash/service-record pattern; the raw import upload sends it in `X-Security-Passcode`. Upload to cloud stays unflagged because the automatic daily upload already sends backups to Drive. A wrong passcode or a lockout shows in the dialog; Google reconnect errors still clear the connection state.
- **Checks:** `node --check` on the changed backend files; `node backend/tests/backupPasscodeGuard.test.js` passed; `npm run build --prefix frontend` passed. **Not verified:** not clicked through in a browser; not tested against a live backend/database.
## 2026-12-21 - App lock screen now sits above every open modal

- **Module:** `frontend/src/components/auth/SecurityPasscodeGate.jsx`, `frontend/src/components/auth/SecurityPasscodeScreen.jsx`, `frontend/src/components/ui/ConfirmDialog.jsx`, `frontend/src/styles/components/SecurityPasscode.css`; docs - `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** When the idle lock fired while a modal or form was open, the modal (portaled to `document.body` at z-index 99999–100002) drew over the lock screen and stayed clickable. The gate now portals the lock screen into a fixed `security-passcode-layer` at z-index 1000100 (above the highest app modal and toast) with the theme wallpaper background. `ConfirmDialog` accepts an optional `overlayClassName`; the lock screen's own Sign out dialog uses `confirm-overlay--locked` (z-index 1000200) so it stays above the lock layer.
- **Checks:** `npm run build --prefix frontend` passed. Focused passcode tests: 25/27 pass; the 2 failures (`pinAutoSubmit`, `securityPasscodeProgressive`) are pre-existing stale checks for `disabled={checking || locked}` that already fail on `HEAD` (the screen has `|| signingOut`). **Not verified:** not viewed in a browser.

## 2026-12-20 - Client setups 1.6.15 rebuilt locally (private keyed + public key-free; public client re-uploaded to v1.6.15)

- **Module:** `installer/scripts/setup-tailscale.ps1`, `installer/scripts/uninstall-tailscale.ps1`; build output (`installer/hris-client.iss` with untracked `installer/config/tailscale-client.json` present for the private build, held aside for the public build and restored afterwards). Docs - `CHANGELOG.md`, `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`, `TAILSCALE_GUIDE.md`. No app, API or schema change; version stays 1.6.15.
- **Summary:** Both client setups rebuilt with the Tailscale install changes. The private setup embeds the Tailscale auth key (build log packaged `config\tailscale-client.json`) so Tailscale auto-joins on install with no manual sign-in, for **private distribution only** (chat/email/private drive). The public setup is rebuilt key-free. Replaced the key-free client asset on GitHub release `v1.6.15` with the rebuilt setup (server asset unchanged; release notes hash updated); the private keyed setup stays local. In a keyed install the Tailscale sign-in window is now suppressed: MSI gets `TS_NOLAUNCH=1 TS_WINUI=0 TS_ONBOARDING_FLOW=hide`, and `setup-tailscale.ps1` writes `HKLM\SOFTWARE\Policies\Tailscale` (`HideWindowedUI`=1 DWORD, `OnboardingFlow`=`hide`, after join `Tailnet`=`required:<StableID>`) and reloads `tailscale syspolicy`; the classic tray icon stays. Uninstall removes those policy values (and `UnattendedMode`) when HRIS-installed Tailscale is removed. Public key-free setup does not set them.
  - Private keyed: `installer/output/client/DOTr-HRIS-Client-Setup-1.6.15-private-keyed.exe` — 284,689,576 bytes, `sha256:6699B2BB67718FA2DF70F92D1F2997FDCBEE8FF6E2902A01B87BACAA69C37FD8`, signed `CN=jjcompany`. Do not upload to GitHub; treat as private.
  - Public key-free (uploaded to GitHub release `v1.6.15`, replacing the earlier asset): `installer/output/client/DOTr-HRIS-Client-Setup-1.6.15.exe` — 284,689,448 bytes, `sha256:7B29334E3AA4040EF4BA111E68531C91A186529C696FB4A360351D1D9EAD207B`, signed `CN=jjcompany`. GitHub asset size/digest verified via API after upload; release notes updated to the new size/hash.
- **Checks:** Both `npm run installer:build:client` runs passed version, `client-pre`, payload and setup verification; keyed build reported the embedded key config and packaged `config\tailscale-client.json`, public build reported no embedded key; both PowerShell scripts parsed clean; both setups signed `CN=jjcompany` (status `UnknownError` locally - untrusted self-signed root). **Not verified:** installing either rebuilt setup, policy display in Tailscale (`syspolicy list` on an elevated test), or auto-join/device approval on a real tailnet.

## 2026-12-20 - Version 1.6.15 built and published (server + key-free public client setup)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `installer/hris-client.iss` (version 1.6.14 → 1.6.15); docs - `CHANGELOG.md`, `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`. No schema or API change.
- **Summary:** Both setups rebuilt after the client Server connection diagnostics change. `installer/config/tailscale-client.json` was moved aside during the build so the public client setup is key-free (no embedded auth key); the key file is back in place. Versions verified by `check:version`, payload checks passed, both exes signed with `CN=jjcompany` (Windows reports `UnknownError` on this PC because the self-signed root is not trusted here).
  - `installer/output/server/DOTr-HRIS-Setup-Server-1.6.15.exe` — 454,237,896 bytes, `sha256:41CB15E82463F7AAA76B2F2E1FF92EB904BA67B4839F45DC35EF2DB228CC676B`.
  - `installer/output/client/DOTr-HRIS-Client-Setup-1.6.15.exe` — 284,688,800 bytes, `sha256:F2A8DD29734DDDD21CF72B303316DE1A25259ECE1D742001A3CDCDD7FDA8E49B` (key-free; a `tailscale.json` next to the exe can still supply a client key at install time).
- **Published:** GitHub release `v1.6.15` (Latest, tag on `backend` commit `50858742`) — https://github.com/JOhnKien01/hr-system/releases/tag/v1.6.15 — with both assets uploaded (digests match) and plain-language notes (client Server connection section, Test connection, install server first).
- **Not verified:** installing either setup or a real two-PC LAN/hotspot/Tailscale test.

## 2026-12-20 - Live updates work again over Tailscale addresses

- **Module:** `backend/utils/origins.js`; tests — `backend/tests/realtime.test.js`; docs — `SECURITY_RULES.md`, `ARCHITECTURE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** Clients that load the app from a Tailscale address (`http://100.x.y.z:5000` or `http://<name>.ts.net:5000`) were refused the WebSocket upgrade with 403, because the origin policy allowed only localhost/LAN ranges. REST kept working, so login and pages loaded, but live permission updates (and all other realtime events) stopped arriving. `isAllowedOrigin` now also accepts Tailscale IPs in `100.64.0.0/10` and `*.ts.net` hostnames on any port, matching the LAN rule. `CORS_ORIGINS` remains the strict allow-list override when set. No API, schema or frontend change.
- **Checks:** `node --test backend/tests/realtime.test.js` (11/11 pass, including the new origin matrix and a Tailscale-origin upgrade). **Not verified:** an installed client connecting over a real Tailscale address.

## 2026-12-20 - Roles & Permissions item hovers like the other sidebar items

- **Module:** `frontend/src/components/Sidebar.jsx`.
- **Summary:** The admin link was rendered outside the shared item loop, so it did not set `data-hover-active` and did not move the sliding highlight. It now uses the same hover, pointer-enter on the icon, and focus handlers as the other items, so the collapsed rail shows the same expanding pill.
- **Checks:** `npm run build --prefix frontend` passed. **Not verified:** not viewed in a browser.
## 2026-12-20 - Client Server connection diagnostics (path + independent path tests)

- **Module:** `desktop/main.js`, `desktop/preload.js`, `desktop/connectionPath.js` (new), `desktop/tests/connectionPath.test.js` (new), `frontend/src/pages/SettingsAbout.jsx`, `frontend/tests/updateFlow.test.mjs`, `installer/verify-build.js`, `package.json` (`test:desktop`); docs - `TAILSCALE_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`. No schema, API route or dependency change.
- **Summary:** The client app now shows how it reaches the server under **Settings → About → Server connection**: connected-via path (Tailscale private network, same LAN/Wi-Fi router, server hotspot when the server is this PC's default gateway, or another route), the local interface and address, the address source (env, saved, LAN discovery, Tailscale discovery, entered by hand) and the server address. `classifyServerPath` (pure, tested) uses local IPv4 subnets + the default gateway; `discoverAnyServer` now reports which discovery won. A **Test connection** button probes the current address (`/api/health`), LAN UDP broadcast (41234) and Tailscale (`tailscale status --json` + tailnet health probes) at the same time without switching or disabling any path; a reachable LAN address with no broadcast shows the AP-isolation hint. The startup splash names the discovery method it found. Client-only: the server build has no `serverUrl` and hides the section.
- **Checks:** `npm run test:desktop` 5/5; `node --test frontend/tests/updateFlow.test.mjs` 3/3; frontend `npm run build` passed. **Not verified:** running the Electron client on two real PCs over Tailscale/LAN/hotspot; the PowerShell gateway lookup and UI rendering were not exercised in a live app. Three unrelated pre-existing frontend tests fail (`annualLeaveOverview`, `changePasscodeModal`, `suspensionSectionRestrictions`).

## 2026-12-20 - Release 1.6.14 published (Tailscale connection improvements and sign-in fixes)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `installer/hris-client.iss`, `desktop/main.js`, `backend/utils/sessionStore.js`, `backend/middleware/auth.js`, `backend/utils/realtime.js`; docs - `CHANGELOG.md`, `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`. No schema migration or breaking API change.
- **Version:** kept **1.6.14** (already committed after 1.6.13, with the Tailscale discovery/unattended improvements and sign-in, History and PIN/Google-window fixes).
- **Published:** GitHub release `v1.6.14` (Latest, tag on `backend` commit `cf5e8351c7cb211184aa3ba0b20b295a62b5c810`) - https://github.com/JOhnKien01/hr-system/releases/tag/v1.6.14 - with the key-free public setups:
  - `DOTr-HRIS-Setup-Server-1.6.14.exe` (454,283,432 bytes, `sha256:5AC702429CF2C5F02F4E4CE5A34997473C01D3A20B599CB721598553E6FDDE2F`, signed `CN=jjcompany`).
  - `DOTr-HRIS-Client-Setup-1.6.14.exe` (284,688,792 bytes, `sha256:3F597629C84EC734CF923AC6F392E014A830CA12DC2B88EB3F5F57488B27489F`, signed `CN=jjcompany`, no embedded Tailscale auth key).
- **Private keyed client:** the public repository/release must not carry `installer/config/tailscale-client.json` embedded in the client setup. Rebuilt locally with the key for private distribution only: `installer/output/client/DOTr-HRIS-Client-Setup-1.6.14.exe` (284,688,912 bytes, `sha256:8E04F5896BC09C6D2C154B2EAC181BF034A4E006A608F8551E6A2AC4EDA93460`, signed `CN=jjcompany`) - **not uploaded**.
- **Checks:** both setup builds passed version, source, payload and setup verification; signing subject/thumbprint checks passed (Windows reports `UnknownError` on this PC because the self-signed root is not trusted here). GitHub release verified not draft, Latest, both assets `uploaded`, and asset SHA-256 digests match the public local files. The combined release upload was killed by the 20-minute shell timeout; after stopping the shared two-file upload, the files were uploaded one at a time and the draft was published.
- **Not verified:** installing either setup, real two-PC Tailscale discovery/device approval, or Tailscale staying connected on the server after logout/reboot.

## 2026-12-20 - Server Tailscale background mode, manual sign-in; server setup 1.6.14 (private)

- **Module:** `installer/scripts/setup-tailscale.ps1`, `installer/scripts/check-install.ps1`, `installer/hris.iss`, `installer/verify-build.js`; docs — `TAILSCALE_GUIDE.md`, `BUILD_GUIDE.md`, `DEPLOYMENT_GUIDE.md`, `PROJECT_KNOWLEDGE.md`. Removed untracked `installer/config/tailscale.json` (server key).
- **Summary:** The server setup ships no Tailscale auth key; the operator signs in once from the Tailscale tray icon. `setup-tailscale.ps1` now ensures the `Tailscale` Windows service is Automatic and running and turns on Unattended Mode even when Tailscale is already installed. On the server, `hris.iss` passes `-ForceUnattended`, which writes the Tailscale system policy `HKLM\SOFTWARE\Policies\Tailscale` value `UnattendedMode` = `always`, reloads the policy and asks the running daemon to set unattended. The server stays on the tailnet after logout, reboot or with the screen locked. `verify-build.js pre` fails if the server ISS embeds a `config\tailscale.json` key or omits `-ForceUnattended`.
- **Output:** `installer/output/server/DOTr-HRIS-Setup-Server-1.6.14.exe` (454,249,024 bytes, sha256 `b8741b718240c2d864996268ec662e35033c9b5046568e5edf934906855d805f`, signed `CN=jjcompany`), no server auth key inside. Not for public release.
- **Checks:** PowerShell parser on `setup-tailscale.ps1`; `node --check installer/verify-build.js`; `node installer/verify-build.js pre`; `npm run installer:build` passed verification. **Not verified:** running the setup on the server or a real logout/reboot test.

## 2026-12-20 - Client tailnet auto-discovery and embedded key; client setup 1.6.14 (private)

- **Module:** `desktop/main.js`, `desktop/connect.html`, `installer/hris-client.iss`, `installer/verify-build.js`, `installer/hris.iss`, `package.json`, `package-lock.json`; docs — `TAILSCALE_GUIDE.md`, `BUILD_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** In client mode, startup now runs LAN UDP discovery and Tailscale discovery together (`discoverAnyServer`): `tailscale status --json` lists online tailnet peers, then `http://<100.x.x.x>:<PORT>/api/health` is probed and the first healthy HRIS server is used. A device waiting for Tailscale approval has no traffic, so it falls back to LAN discovery and then the manual prompt. `installer/hris-client.iss` accepts the optional embedded `installer/config/tailscale-client.json` again (private build, one exe) in addition to `tailscale.json` next to the setup exe (`StageTailscaleConfig`). With tailnet device approval on and the client key not Pre-approved, a leaked key can only create a pending device. `verify-build.js client-pre` reports whether an embedded key is shipped instead of failing. Connect prompt text explains device approval for remote use.
- **Output / version:** version bumped 1.6.13 → 1.6.14 in `package.json`, `package-lock.json` and both `.iss` files; `npm run check:version` passed. Built `npm run installer:build:client`: `installer/output/client/DOTr-HRIS-Client-Setup-1.6.14.exe` (284,623,456 bytes, sha256 `bd4a61fadf7aa2c95954a93a59dcc937452f850d1debaf950f84056073892b56`, signed `CN=jjcompany`). This build embeds the client auth key from untracked `installer/config/tailscale-client.json` — **private build, do not publish it on GitHub**; the public 1.6.13 client setup stays key-free.
- **Checks:** `node --check desktop/main.js` and `node --check installer/verify-build.js`; ISCC compiled `hris-client.iss` to a temp folder (exit 0); `tailscale status --json` field names confirmed on this PC; client build verification passed (reported the embedded key config). **Not verified:** a real two-PC tailnet discovery, device approval flow, or auto-join with a key.

## 2026-12-20 - Client setup reads the Tailscale key from the setup folder

- **Module:** `installer/hris-client.iss`, `installer/verify-build.js`; docs — `TAILSCALE_GUIDE.md`, `BUILD_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The client setup no longer embeds a Tailscale auth key. `StageTailscaleConfig` copies an optional `tailscale.json` placed next to `DOTr-HRIS-Client-Setup-<version>.exe` into `{app}\config\tailscale.json` at install time; `setup-tailscale.ps1` joins the tailnet and deletes that copy. One public client exe now works for every PC, and the key stays a separate private file that can be rotated without a rebuild. `verify-build.js client-pre` fails if the ISS embeds a key config and checks the `{src}\tailscale.json` source. Removed the untracked `installer/config/tailscale-client.json` placeholder.
- **Checks:** ISCC compiled `hris-client.iss` to a temp output folder (exit 0); `node installer/verify-build.js client-pre` passed. **Not verified:** a real client install with `tailscale.json` next to the setup exe, and a real tailnet auto-join; the client setup was not rebuilt or republished in this change.

## 2026-12-20 - History "What happened" shows a full sentence

- **Module:** `frontend/src/pages/History.jsx`.
- **Summary:** The expanded record's "What happened" text used the raw stored detail value. For created records that value is only the employee name, so the panel repeated "DEMO DEMO". It now shows the event's full description when the stored value is just the name, the field list, or text already in the description. Useful stored notes (removal reason, suspension period) stay.
- **Checks:** `npm run build --prefix frontend` passed. **Not verified:** not viewed in a browser.

## 2026-12-20 - Google sign-in window cannot minimize on the desktop

- **Module:** `desktop/main.js`.
- **Summary:** The Google sign-in window is a child of the app. Minimizing it on Windows left a small stray window bar instead of a normal taskbar entry. The window is now non-minimizable and non-maximizable, and a minimize event restores it immediately.
- **Checks:** `node --check desktop/main.js`. **Not verified:** not run in a packaged or Electron dev window.

## 2026-12-20 - Closed or updated desktop app no longer blocks the next sign-in

- **Module:** `backend/utils/sessionStore.js`, `backend/utils/realtime.js`, `backend/middleware/auth.js`; tests — `backend/tests/realtime.test.js`, `backend/tests/googleLoginTakeover.test.js`, `backend/tests/auditAttribution.test.js`, `backend/tests/passwordChangeOtp.test.js`; docs — `SECURITY_RULES.md`.
- **Summary:** A desktop app closed without signing out (including a forced close during an update) left `users.current_session_id` blocking the next login with `ALREADY_LOGGED_IN`. The realtime hub now reports whether the tracked session still has an open WebSocket, and login / the Google callback release a session with no live connection instead of asking for takeover. A connected session still returns 409; if the hub was never attached the old blocking rule stays. No schema or API contract change.
- **Checks:** `node --check` on the changed backend files; `node --test backend/tests/realtime.test.js backend/tests/googleLoginTakeover.test.js`. **Not verified:** DB-backed login/takeover test and a real closed-app/update cycle (no backend env files in this checkout).
## 2026-12-20 - Client setup bundles Tailscale; version 1.6.13

- **Module:** `installer/hris-client.iss`, `installer/verify-build.js`, `.gitignore`, `desktop/connect.html`, `package.json`, `package-lock.json`, `installer/hris.iss`; docs — `TAILSCALE_GUIDE.md`, `BUILD_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The client setup now ships `installer/tailscale/tailscale-setup-1.106.6-amd64.msi` and the Tailscale setup/uninstall scripts, installs Tailscale after the firewall step, and optionally joins the tailnet with untracked `installer/config/tailscale-client.json` (gitignored; separate from the server key; shipped as `{app}\config\tailscale.json`, deleted after join). Client marker/log stay under `C:\ProgramData\HRIS Client`. An existing Tailscale is left alone. Connect prompt now shows a Tailscale address example. Version bumped to 1.6.13 in `package.json`, `package-lock.json`, and both `.iss` files so updates detect the new builds.
- **Output:** `installer/output/server/DOTr-HRIS-Setup-Server-1.6.13.exe` (454,233,520 bytes) and `installer/output/client/DOTr-HRIS-Client-Setup-1.6.13.exe` (284,636,856 bytes), both signed `CN=jjcompany`. The server setup carries the server auth key from `installer/config/tailscale.json`; the client setup was built with `installer/config/tailscale-client.json` still empty (Tailscale installed, no auto-join).
- **Checks:** `npm run check:version`; `npm run installer:build` and `npm run installer:build:client` passed verification. **Not verified:** installing either setup on a clean PC, Tailscale auto-join with a real key.

## 2026-12-20 - Self-registered accounts wait for administrator approval

- **Module:** `backend/migrations/migrate_user_status_pending_approval.js` (new), `installer/mysql/schema.sql`, `backend/middleware/auth.js`, `frontend/src/pages/LoginPage.jsx`, `frontend/src/pages/VerifyEmail.jsx`, `frontend/src/pages/AdminUsersPage.jsx`, `frontend/src/utils/registrationStatus.js`, `frontend/src/styles/pages/AdminUsers.css`; tests — `backend/tests/auth.e2e.js`, `auth.mailFailure.e2e.js`, `emailPinAttemptCap.test.js`, `frontend/tests/registrationStatus.test.mjs`; docs — `SECURITY_RULES.md`, `DATABASE_GUIDE.md`, `TAILSCALE_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** Closing the open-registration risk: after email verification a new account gets `status = 'pending_approval'` instead of `active`, and login answers 403 `PENDING_APPROVAL`. A new Google account on an installation that already has an active account also starts pending (callback redirects `?google=pending_approval`); the first-run admin bootstrap is unchanged. Admins approve from the user row kebab menu in User Account Management (Approve → existing `PATCH /api/admin/users/:id/status` with the security passcode); Delete rejects. Status filter and pill include `pending_approval`. Role defaults are unchanged (an approved `user` still gets full module access).
- **Checks:** `node --test frontend/tests/registrationStatus.test.mjs` (5/5), `node tests/emailPinAttemptCap.test.js` (4/4), `node tests/firstAdminBootstrap.test.js` (2/2) with `ENV_FILE=.env.test`; `npm run build --prefix frontend` passed. **Not verified:** DB-backed `auth.e2e.js` / `auth.mailFailure.e2e.js` were not run (need a running backend and the `hris_test` migration); approval flow not clicked through in a browser; migration not applied to any database yet.

## 2026-12-20 - Server setup bundles and installs Tailscale

- **Module:** `installer/hris.iss`, `installer/verify-build.js`, `installer/scripts/setup-tailscale.ps1` (new), `installer/scripts/uninstall-tailscale.ps1` (new), `installer/scripts/check-install.ps1`, `.gitignore`; docs — `TAILSCALE_GUIDE.md`, `BUILD_GUIDE.md`, `DEPLOYMENT_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The server setup now ships `installer/tailscale/tailscale-setup-1.106.6-amd64.msi` (gitignored) and installs it silently after the backend service step, like MySQL. `setup-tailscale.ps1` leaves a pre-existing Tailscale alone; otherwise it runs `msiexec /i ... /qn /norestart` with 1618 retries, records ownership in `ProgramData\HRIS\config\tailscale-installed-by-hris.json`, turns on Unattended Mode, and joins the tailnet with `tailscale up --authkey=file:... --unattended` when the untracked `installer/config/tailscale.json` (authKey, optional hostname; gitignored) was shipped. The key copy is deleted after a successful join. A failure is logged to `config\setup-tailscale.log` and does not stop the HRIS install (LAN/hotspot fallback stays). `uninstall-tailscale.ps1` removes Tailscale only when the marker exists. `check-install.ps1` reports the bundled MSI and tailnet state as PASS/WARN. `verify-build.js pre` requires the MSI and both scripts. No database or API change.
- **Checks:** PowerShell parser on the new/changed scripts; ran `setup-tailscale.ps1` and `uninstall-tailscale.ps1` against temp folders on this PC (already-installed and not-owned paths only); `node --check installer/verify-build.js`. **Not verified:** a fresh MSI install, tailnet auto-join with a real auth key, uninstall of an HRIS-installed Tailscale, and an installer build (not run).

## 2026-12-20 - Permissions organized by page; Dashboard has its own permission

- **Module:** `backend/utils/permissions.js`, `backend/middleware/permissions.js`, `backend/routes/employeeRoutes.js`, `frontend/src/components/UserPermissionsDrawer.jsx`, `frontend/src/utils/permissionPages.js` (new), `frontend/src/routes/index.jsx`, `frontend/src/styles/pages/AdminUsers.css`; tests — `frontend/tests/permissionPages.test.mjs` (new), `backend/tests/dashboardPermission.test.js` (new), updated `frontend/tests/permissionGate.test.mjs` and `backend/tests/permissionCoverage.test.js`.
- **Summary:** The permission manager now shows one card per page instead of one accordion per module. Searching a page name (for example Dashboard) shows that page with every action it can render; searching an action name shows only matching rows. Each page has its own View only / All permissions / Clear page actions that change only that page's toggles. Dashboard got its own `dashboard.view` permission: the `/dashboard` route gate and the dashboard statistics/promotions endpoints use it, and the shared endpoints the Dashboard reads (`/employees`, `/employees/contract`, `/employees/dropdowns`, `/employees/organizational-units`) accept `dashboard.view` through the new `requireAnyPermission` guard. Clearing Plantilla Employees permissions no longer blocks the Dashboard. No schema change; both roles default to full Dashboard access.
- **Checks:** `node --test` on `frontend/tests/permissionPages.test.mjs`, `permissionGate.test.mjs`, `accessDenied.test.mjs`, `refreshContext.test.mjs`, `accountProfileCache.test.mjs` (21/21 pass); `node --test` on `backend/tests/permissionCoverage.test.js`, `dashboardPermission.test.js` (8/8 pass); `node --check` on changed backend files; `npm run build --prefix frontend` passed. **Not verified:** not viewed in a browser; not installed.

## 2026-12-20 - Both setups built and published as 1.6.12

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `installer/hris-client.iss`; docs — `CHANGELOG.md`, `CURRENT_STATE.md`.
- **Summary:** Bumped the version to 1.6.12 (1.6.11 was already published before the page permission gate fix) and ran `npm run installer:build:all`. Both setups include the live page-level permission gate from commit `84397595`.
- **Output:** `installer/output/server/DOTr-HRIS-Setup-Server-1.6.12.exe` (291,392,880 bytes, `sha256:771b5dd2d33fb9ddf98fc3cffe72a9c8218d95e26fb1a07e8d29420b98615ab3`) and `installer/output/client/DOTr-HRIS-Client-Setup-1.6.12.exe` (121,772,920 bytes, `sha256:aee846e0122b288a87b47b6b4edd546d8a9d8b8dd9de8bd879672d20d7fadbf8`).
- **Checks:** `npm run check:version`; `npm run installer:build:all` passed (both setups signed `CN=jjcompany`). Published as GitHub release v1.6.12 (Latest) with both setups attached; GitHub asset digests match. **Not verified:** installing either setup or the two-browser permission check.
## 2026-12-20 - Settings: hide empty groups, separate Account page, password setup for Google-only accounts

- **Module:** `frontend/src/pages/SettingsPage.jsx`, `frontend/src/pages/SettingsAccount.jsx`, `frontend/src/pages/SettingsSecurity.jsx`, `frontend/src/components/account/AccountSecurity.jsx`, `frontend/src/routes/index.jsx`, `backend/routes/accountRoutes.js`.
- **Summary:** Data Management and System groups now hide when they have no visible items (non-admin users). Account credentials (login email + password) moved to a new `Account` page under Account & Security, leaving Security for the application lock. Google-only accounts (no password) now show a "No password" badge, label the button "Set Up Password", and skip the current-password proof in the password flow; the backend allows setting the first password without a current password.
- **Checks:** `npm run build --prefix frontend`; `node --test tests/settingsNavigation.test.mjs tests/accountPasswordOtp.test.mjs` (one pre-existing CSS media-query failure remains).

## 2026-12-20 - Sidebar admin entry labeled Roles & Permissions

- **Module:** `frontend/src/components/Sidebar.jsx`.
- **Summary:** The admin sidebar entry showed only a shield icon with the generic "Admin" label and no clear name. Its label now reads "Roles & Permissions" so the entry point is identifiable. The User Account Management page title is kept as is.
- **Checks:** `npm run build --prefix frontend`.

## 2026-12-20 - Removed the placeholder Privacy settings entry

- **Module:** `frontend/src/pages/SettingsPage.jsx`, `frontend/src/routes/index.jsx`; tests — `frontend/tests/settingsNavigation.test.mjs`.
- **Summary:** Removed the unavailable Privacy category and its coming-soon route from Settings, since no privacy controls are implemented. The coming-soon component remains for any future use.
- **Checks:** `npm run build --prefix frontend`.

## 2026-12-20 - Position modals follow the active theme

- **Module:** `frontend/src/styles/pages/PositionHistoryDetail.css`.
- **Summary:** The position add, edit and section modals still carried a fixed light palette in CSS even after their overlays stopped forcing light mode, so combo fields and inputs could clash with the modal panel in Dark mode. The modal surface, inputs, close button and overlay now read the theme tokens, so the modals render dark in Dark mode.
- **Checks:** `npm run build --prefix frontend`.

## 2026-12-20 - Position history export preview

- **Module:** `frontend/src/pages/PositionHistoryDetail.jsx`, `frontend/src/utils/positionHistoryExport.js`.
- **Summary:** Added an export preview step (PDF and XLSX) before download, using the shared `ExportPreviewModal`. The PDF builder now supports `save: false` for preview blobs. The preview dialog uses the app's fixed light export surface, consistent with other export previews.
- **Checks:** `npm run build --prefix frontend`, `node --test tests/positionHistoryManual.test.mjs`.

## 2026-12-20 - User management action colors in dark mode

- **Module:** `frontend/src/styles/pages/AdminUsers.css`.
- **Summary:** Deactivate/Activate actions in the user management kebab menu and status buttons used fixed dark amber/green text that stayed dark on dark backgrounds and looked disabled. They now use the theme's success/warning colors (bright in dark mode).
- **Checks:** `npm run build --prefix frontend`.

## 2026-12-20 - User management toolbars less prominent in dark mode

- **Module:** `frontend/src/styles/pages/AdminUsers.css`.
- **Summary:** Search bar and filter controls in user management used the brighter secondary surface in dark mode, making them stand out more than in light/blue themes. They now use the input surface and a softer border in dark mode.
- **Checks:** `npm run build --prefix frontend`.

## 2026-12-20 - Dashboard organizational-unit stat icon in dark mode

- **Module:** `frontend/src/styles/components/OrganizationalUnitDashboard.css`.
- **Summary:** The stat icon badge used a fixed light translucent background that stood out in dark mode. It now uses a subtle overlay with theme-aware icon colors.
- **Checks:** `npm run build --prefix frontend`.

## 2026-12-20 - User permissions page keeps Save/Reset/Cancel bar visible while scrolling

- **Module:** `frontend/src/styles/pages/AdminUsers.css` (`.admin-drawer.admin-drawer-page`, `.admin-modal-foot`).
- **Summary:** The in-page Roles & Permissions view (User Account Management) let its bottom action bar scroll out of view, so Save changes/Reset/Cancel were only reachable after scrolling to the end. The page-mode drawer now keeps `overflow: visible` so the bar's existing `position: sticky; bottom: 0` can stick to the page scroll container and stay visible while scrolling the permission list.
- **Checks:** `npm run build --prefix frontend` not run; CSS-only change, drawer/page-mode structure unchanged.
## 2026-12-20 - Open pages react live to permission and role changes

- **Module:** `frontend/src/components/ui/RequirePermission.jsx` (new), `frontend/src/utils/permissions.js` (new), `frontend/src/hooks/usePermission.js`, `frontend/src/routes/index.jsx`, `frontend/src/routes/adminroute.jsx`, `frontend/src/context/RefreshContext.jsx`, `frontend/src/context/AccountContext.jsx`, `frontend/src/pages/EmployeeProfile.jsx`; tests — `frontend/tests/permissionGate.test.mjs` (new), `frontend/tests/refreshContext.test.mjs`.
- **Summary:** An already-open page now switches to the Access Denied notice when an admin turns off its view permission, and comes back when the permission is restored, with no navigation. New `RequirePermission` reads live `AccountContext` permissions and wraps each guarded route in `routes/index.jsx` with the module/action its main API enforces (Archive and Trash Bin allow either `employees.view` or `contracts.view`). `RefreshContext.refresh()` now chains requests so a permission event that arrives during another refresh is not dropped, `AccountContext.reload()` chains calls the same way and reloads on window focus/visibility as a fallback, `EmployeeProfile` no longer keeps a stale mount-time permission copy, and `AdminRoute` reads the live account role instead of a mount-only `getMe()`.
- **Checks:** `node --test` on `permissionGate`, `refreshContext`, `realtimeClient`, `accessDenied`, `accountProfileCache` (all pass); ESLint on the changed files; `npm run build --prefix frontend` passed. **Not verified:** two-browser check with an admin changing another user's permissions while that user is on the page. Sidebar permission filtering was not done.

## 2026-12-20 - Both setups rebuilt as 1.6.11

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `installer/hris-client.iss`; docs — `CHANGELOG.md`, `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** bumped the version to 1.6.11 in package metadata and both Inno Setup scripts, then ran `npm run installer:build:all`. Both setups include the patches merged after 1.6.10: live permission-change events, the Access Denied notice, the bug report modal, the single-button Updates page with the banner hidden there, and the Electron default menu removal.
- **Output:** `installer/output/client/DOTr-HRIS-Client-Setup-1.6.11.exe` (121,767,536 bytes, `sha256:09a56beb944589a53f2315d070bc67982c9d3ef6d1880bf130bf2502c5efc84c`) and `installer/output/server/DOTr-HRIS-Setup-Server-1.6.11.exe` (291,418,344 bytes, `sha256:226e34bd341e0d7005a45ca5aafc891c0289bfa6166c505516961440a193ee7f`).
- **Checks:** `npm run check:version`; `npm run installer:build:all` (all verification stages passed, both setups signed `CN=jjcompany`; signature status `UnknownError` on this PC because its self-signed root is not trusted here). Published as GitHub release v1.6.11 (Latest) with both setups attached. **Not verified:** installing either setup or a browser click-through of the new UI.

## 2026-12-20 - Permission and role changes update signed-in clients live

- **Module:** `backend/utils/realtime.js`, `backend/routes/adminRoutes.js`, `frontend/src/api/realtimeClient.js`, `frontend/src/context/RealtimeProvider.jsx`; tests — `backend/tests/realtime.test.js`, `frontend/tests/realtimeClient.test.mjs`.
- **Summary:** Saving or resetting a user's permissions and changing their role now publish a targeted `account.permissions_changed` realtime event to that user's open sockets only. The client reloads `/auth/me` via the existing `account` refresh key, so `usePermission`-gated buttons, role checks and other account-derived UI update without a page rerender/reload. A missing target fails closed; disconnected clients catch up on socket reconnect.
- **Checks:** `node --test tests/realtime.test.js` (backend), targeted frontend realtime/access-denied/update/bug tests; frontend build. **Not verified:** two-browser click-through with an admin saving another user's permission.

## 2026-12-20 - Blocked pages show an Access Disabled notice instead of "Couldn't load"

- **Module:** `frontend/src/components/ui/AccessDenied.jsx` (new), `frontend/src/styles/components/AccessDenied.css` (new), `frontend/src/utils/permissionError.js` (new), `frontend/src/components/ui/LoadStateMessage.jsx`, `frontend/src/pages/History.jsx`, `frontend/src/pages/SettingsRetirement.jsx`, `frontend/src/pages/SettingsAutoFill.jsx`, `frontend/src/pages/SettingsLeaveEntitlements.jsx`; tests — `frontend/tests/accessDenied.test.mjs`.
- **Summary:** When a page's data request is refused because the account lacks permission (backend 403 "do not have permission" / admin-only messages), `LoadStateMessage` now renders a centered Access Denied card instead of the generic "Couldn't load ..." error. The card names the page, explains that the Administrator turned off access for the account, and tells the user to request access in **Roles & Permissions**. The three permission-gated Settings categories (Retirement & Archiving, Export Auto Fill, Leave Entitlements) show the same notice in place of their form when the initial load is refused. Other 403s with a specific operational message, and ordinary 500/network errors, keep the existing error treatment.
- **Checks:** `node --test frontend/tests/accessDenied.test.mjs`; `npm run build --prefix frontend`; docs check. **Not verified:** browser click-through with a restricted test account.

## 2026-12-20 - Bug report form moved into a modal

- **Module:** `frontend/src/components/settings/BugReportSection.jsx`, `frontend/src/styles/pages/Settings.css`; tests — `frontend/tests/bugReportModal.test.mjs`.
- **Summary:** Settings > About now shows a compact **Report a Bug** section with a **Report a bug** button. The full form (subject, description, attachments, validation, limits) opens in a centered modal with close button, **Cancel**, Escape/backdrop close (blocked while sending), and focus on the subject field. Successful submission closes the modal and confirms with the app toast instead of leaving an inline success notice.
- **Checks:** frontend build; `node --test frontend/tests/bugReportModal.test.mjs`. **Not verified:** browser click-through of the modal.

## 2026-12-20 - Updates page uses one stage button; new-update banner hides on the Updates page

- **Module:** `frontend/src/pages/SettingsAbout.jsx`, `frontend/src/components/UpdateBanner.jsx`, `frontend/src/utils/releaseNotes.js`, `frontend/src/styles/pages/Settings.css`; tests — `frontend/tests/updateFlow.test.mjs`.
- **Summary:** Settings > About > Updates now has one primary button that advances through the flow: **Check for updates** → **Download update** → **Install update** (with inline release notes, space check, progress and **Cancel download**). Removed the separate page/modal duplicate actions, the update modal, the second install confirmation button, and **Open release page**. The new-update banner now hides itself on Settings > About, dismisses itself when **View update** is clicked, and hides while a download or install is active, so no manual X is needed after following it. Update rows (**Latest version**, **Required space**) use a compact `max-content` label column so values sit close to labels. Release notes now render Markdown (bold section titles, `*` bullets with nested sub-bullets, inline code) instead of showing raw asterisks.
- **Checks:** `npm run build --prefix frontend`; `node --test frontend/tests/updateFlow.test.mjs` (3 pass). **Not verified:** browser click-through of the full check/download/install flow or replacing `frontend/dist` in the packaged server setup.

## 2026-12-19 - Electron default menu removed (Alt no longer opens File/Edit/View)

- **Module:** `desktop/main.js`.
- **Summary:** `Menu.setApplicationMenu(null)` on app ready removes Electron's default application menu from all windows, so pressing Alt no longer reveals the File/Edit/View/Window/Help bar. Main-window zoom stays on the existing custom `before-input-event` handler (`Ctrl` + `+`/`-`/`0`).
- **Checks:** `node --check desktop/main.js`. **Not verified:** rebuilt installers or a real Alt keypress.

## 2026-12-19 - Both setups rebuilt as 1.6.10

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `installer/hris-client.iss`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Summary:** bumped the version to 1.6.10 in package metadata and both Inno Setup scripts, rebuilt and signed both setups, and deleted the stale 1.6.9 setups. The server setup now carries the backend Google redirect fix; the client setup carries the auth-window loopback relay. Packaged `resources/backend/utils/googleOAuth.js` was checked to contain `getGoogleRedirectUri` and the IPv4 derivation.
- **Output:** `installer/output/client/DOTr-HRIS-Client-Setup-1.6.10.exe` (121,839,640 bytes, `sha256:b591c4c244038d23e6fbfdcaef4d706af98f96c44b7ba796a5746e32834dcec8`) and `installer/output/server/DOTr-HRIS-Setup-Server-1.6.10.exe` (291,384,752 bytes, `sha256:1c233fb62c438c91cb0366ccf9400ccf6fb844946a9b0e6886c70d4af9e5ef7d`).
- **Checks:** `npm run installer:build:client` and `npm run installer:build` (all verification stages passed, both setups signed `CN=jjcompany`); `node --test backend/tests/googleOAuthRedirect.test.js`; `node docs/check-docs.mjs`. **Not verified:** installing either setup or a real client-PC Google sign-in; GitHub release v1.6.10 not published.

## 2026-12-19 - Google sign-in works from client PCs without client env

- **Module:** `backend/utils/googleOAuth.js`, `backend/middleware/auth.js`, `desktop/main.js`; docs — `backend/.env.example`, `BUILD_GUIDE.md`, `PRODUCTION_PLAN.md`, `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** client windows run on the server's LAN/hotspot origin (e.g. `http://192.168.137.1:5000`), and the backend rejected that redirect URI (`Invalid Google redirect URI configuration`) because only loopback/`APP_BASE_URL` hosts were derived. Google also does not accept raw LAN IP redirect URIs for web clients. The backend now derives redirect URIs for the server's own IPv4 interfaces (plus `APP_BASE_URL`/`APP_LAN_ADDRESS`), and swaps a LAN raw-IP redirect URI for the matching `localhost:<port>` URI that Google accepts. The client auth window relays loopback redirects back to the server origin, where the session cookie and OAuth state live. The client setup still ships no Google env; the server keeps the bundled credentials.
- **Checks:** `node --check` on the three touched files; `node --test backend/tests/googleOAuthRedirect.test.js backend/tests/appUrl.test.js backend/tests/googleLoginTakeover.test.js` (24 pass). **Not verified:** a real Google sign-in from a client PC. Both setups were rebuilt as 1.6.10 (see the entry above).

## 2026-12-19 - End-user release notes guide

- **Module:** docs — `RELEASE_NOTES_GUIDE.md`, `BUILD_GUIDE.md`, `AGENTS.md`, `CHANGELOG.md`.
- **Summary:** added `docs/RELEASE_NOTES_GUIDE.md` for writing GitHub release messages in plain language end users understand: what each note must answer, how patch/minor/major releases differ, writing rules, bold section titles with `*` bullets (no `#` headings or `-` dashes), a template, bad-to-good rewrites, a publishing checklist, and the `gh release create` command. Linked it from the `AGENTS.md` document table and the `BUILD_GUIDE.md` release-asset section; reformatted the published v1.6.9 release notes to the same style.
- **Checks:** `node docs/check-docs.mjs`. **Not verified:** no new GitHub release published from this change.

## 2026-12-19 - Both setups rebuilt as 1.6.9

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `installer/hris-client.iss`; docs — `CHANGELOG.md`.
- **Summary:** the client fixes above (API base `/api`, server URL normalization, startup/proxy handling, separate Electron profile) shipped under the unchanged 1.6.8 version, so the rebuilt client setup had the same filename/version as the previous build and clients on 1.6.8 would not see an update. Bumped the patch version to 1.6.9 in package metadata and both Inno Setup scripts. The server setup was rebuilt too because it packages `frontend/dist` (the old 1.6.8 server UI still calls the API without `/api`). Old 1.6.8 setup files were deleted.
- **Checks:** `node installer/check-version.js`; `npm run installer:build:client` (signed `DOTr-HRIS-Client-Setup-1.6.9.exe`, payload/setup verification passed); `npm run installer:build` (rebuilt `frontend/dist`, signed `DOTr-HRIS-Setup-Server-1.6.9.exe`, payload/setup verification passed; packaged JS bundle contains the `/api` fix). **Not verified:** installing either 1.6.9 setup or a two-PC LAN test.

## 2026-12-19 - Client app gets its own profile and single-instance lock

- **Module:** `electron-builder.client.json`, `installer/verify-build.js`; docs — `BUILD_GUIDE.md`, `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** the packaged `app.asar` kept the root `package.json` name `hr-system-1` with no `productName`, so Electron gave the client the same `%APPDATA%\hr-system-1` userData folder and single-instance lock as the server app. On a PC with both apps installed the client refused to start while the server app was open, and `client.json`/`zoom.json` were shared. `electron-builder.client.json` now sets `extraMetadata.productName` to `DOTr HRIS Client` (profile `%APPDATA%\DOTr HRIS Client`), and `verify-build.js client-payload` fails if the packaged `app.asar` does not carry that productName.
- **Checks:** `npm run package:client` then `node installer/verify-build.js client-payload` — packed `app.asar` reports productName `DOTr HRIS Client` and payload checks pass. **Not verified:** installed setup or a client PC.

## 2026-12-19 - Client mode calls `/api` on the server and accepts `IP:port`

- **Module:** `frontend/src/api/apiBase.js`, `desktop/main.js`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `PRODUCTION_PLAN.md`.
- **Summary:** the client loaded the UI from the server origin and then used that bare origin as `API_URL`, so login and every request went to `/auth/login` instead of `/api/auth/login` and fell through to the SPA fallback / 404. `apiBase.js` now appends `/api` to the desktop server URL (without doubling an existing `/api`); `REALTIME_URL` still resolves to `ws://<server>/ws`. `desktop/main.js` normalizes server addresses (env `HRIS_SERVER_URL`, saved `client.json`, and the connect dialog) so `192.168.137.1:5000` becomes `http://192.168.137.1:5000` instead of being rejected.
- **Checks:** `node --check desktop/main.js`; `node --test frontend/tests/apiBaseClient.test.mjs frontend/tests/realtimeClient.test.mjs` (10 pass); `npm run build --prefix frontend`. Frontend full suite: 832 pass, 14 pre-existing failures in unrelated leave/settings/suspension tests. **Not verified:** rebuilt client setup or an actual client PC against the server.

## 2026-12-19 - Client no longer quits when the server page is slow

- **Module:** `desktop/main.js`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** a client setup could sit on "Loading user interface…" for about a minute and then close the whole app. Two causes. (1) Startup retries destroyed the main window, and the window `closed` handler treated that as a user close and quit the app, so no retry and no error screen were ever shown. `destroyMainWindow()` now flags the intentional destroy and the handler ignores it. (2) The wait ended on `did-finish-load`, which waits for every sub-resource; the ready step now starts on `dom-ready` (or `did-finish-load`, whichever comes first) and still waits for `app:ready` with a 6 s fallback. Client load timeout is 25 s instead of 60 s, `did-fail-load` ignores aborted (-3) and sub-frame failures, and a crashed renderer fails fast with a short message. Local/private addresses bypass any system proxy, so the health check and the page load use the same path. Startup failures are written to `%ProgramData%\HRIS Client\Logs\startup.log` (`Logs\startup.log` on the server).
- **Checks:** `node --check desktop/main.js`. Reproduced the old bug first against a stub server that answers `/api/health` and never sends the page: the app quit after 60 s. After the fix the same server gives three 25 s attempts, then the error screen, and the app stays open; against a working backend the client loads and stays open. **Not verified:** not installed from a setup, and not tried on the client PC.

## 2026-12-19 - Client setup carries the theme images for the splash window

- **Module:** `electron-builder.client.json`, `desktop/main.js`, `installer/verify-build.js`; docs — `BUILD_GUIDE.md`, `CHANGELOG.md`.
- **Summary:** the thin client payload had only `app.asar`, so its splash window had no logo and no wallpaper. `electron-builder.client.json` now copies the frontend images to `resources/client-assets` (logo, banner, agency seals and `assets/themes/**`). `getSplashAssetUrls()` looks in `client-assets` first, then in the server's `frontend/dist` paths, and now finds the theme wallpapers under `assets/themes/<theme>/wallpaper.png`. `verify-build.js client-payload` fails when the logo or a theme wallpaper is missing. Server and client setups 1.6.8 were rebuilt and signed.
- **Checks:** `installer:build:client` and `installer:build` passed, both setups and both verify modes passed. **Not verified:** the splash image was not viewed on screen, and the install was not run.

## 2026-12-19 - Installer output split into server/ and client/ folders; old builds removed

- **Module:** `installer/hris.iss`, `installer/hris-client.iss`, `installer/sign-artifacts.js`, `installer/verify-build.js`; docs — `BUILD_GUIDE.md`, `ENVIRONMENT_GUIDE.md`, `CHANGELOG.md`.
- **Summary:** the server setup now builds to `installer/output/server/` and the client setup to `installer/output/client/`. Sign and verify scripts use the new folders. Old setup files in `installer/output/` (1.3.19 to 1.6.7) and the stale 1.4.0 release-notes file were deleted locally. The 1.6.8 setups were moved into the new folders.
- **Checks:** `verify-build.js setup` and `verify-build.js client-setup` passed for 1.6.8.

## 2026-12-19 - Server and client installers split; client update flow and hotspot support

- **Module:** `installer/hris.iss`, `installer/hris-client.iss`, `installer/check-version.js`, `installer/verify-build.js`, `installer/sign-artifacts.js`, `desktop/main.js`, `package.json`, `package-lock.json`; docs — `BUILD_GUIDE.md`, `ENVIRONMENT_GUIDE.md`, `CHANGELOG.md`.
- **Summary:** server setup is now `DOTr-HRIS-Setup-Server-<version>.exe` (keeps the old `DOTr-HRIS-Setup-` prefix so 1.6.7 installs still find it); client setup is `DOTr-HRIS-Client-Setup-<version>.exe`. Added `installer:build:client` / `installer:build:all`; version check covers both ISS files; verify and sign scripts support client payload/setup; old `release-client` payload is removed before building. The desktop updater picks only its own asset prefix (no generic `.exe` fallback), uses its own install path, update log folder (`ProgramData\HRIS Client\Logs`) and download folder. The client setup handles `/update=1` (skips questions, closes the running client, keeps `client.json`). Hotspot/LAN discovery: the server broadcasts on every IPv4 interface to its subnet broadcast address; the server setup adds firewall rules for TCP 5000 and UDP 41234, and the client setup adds an inbound UDP 41234 rule (both removed on uninstall). The client checks the saved server with `/api/health`; if unreachable it discovers again or asks for a new address. Version bumped to 1.6.8.
- **Checks:** `check:version`, client build chain and server build chain passed; signed with `CN=jjcompany`. **Not verified:** not installed; hotspot discovery and in-app updates of both apps were not run on real machines.

## 2026-12-19 - Build 1.6.7 (UI polish, dark theme, short Google errors)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`; output `installer/output/DOTr-HRIS-Setup-1.6.7.exe` (not committed).
- **Summary:** bumped 1.6.6 → 1.6.7 and ran `npm run installer:build`. It includes the backup action grid, update free-space meter, dark navbar banner, dark sidebar blending and profile band, lock-screen and login dark validation, and short Google sign-in errors. Setup: 291,408,184 bytes, SHA-256 `514EA459892E0B58DEBDADF5EAC1B267E5EB5140A66D2999F9C41433813A6705`, signed with CN=jjcompany (status on this PC: `UnknownError` — certificate not trusted on this machine).
- **Checks:** version check, payload verification, setup verification all passed.

## 2026-12-19 - Short Google sign-in errors; no raw desktop error text

- **Module:** `desktop/main.js`, `frontend/src/utils/googleAuthError.js` (new), `frontend/src/pages/LoginPage.jsx`, `frontend/src/pages/ProfileSetting.jsx`, `frontend/src/styles/components/AccountStatusNotice.css`; docs — `CHANGELOG.md`.
- **Summary:** when Google sign-in could not load in the desktop app (for example `ERR_INTERNET_DISCONNECTED`), the auth window printed the raw Chromium error and the full OAuth URL, and `auth:google-open` rejected with that raw text, which the login page showed in its notice box and broke the card layout. The desktop auth window now shows one short sentence (no error code, no URL), ignores aborted/sub-frame loads, and no longer passes the raw load error to the caller. The login and profile pages map Google start errors through `friendlyGoogleAuthError()` to short messages (for example "No internet connection. Check your connection and try again."). Notice title and message text now wrap long words so the card cannot overflow.
- **Checks:** `node --check desktop/main.js`, frontend build, and a node check of the error helper passed. **Not verified:** desktop Google sign-in flow was not re-run.

## 2026-12-19 - Login page status notices follow Dark mode

- **Module:** `frontend/src/styles/components/AccountStatusNotice.css`; docs — `CHANGELOG.md`.
- **Summary:** the login field validation boxes (`.login-error`) already used theme tokens. The account status notice banner (`AccountStatusNotice`) still used fixed light colors: the warning tone was light amber `#fef3c7`, the icon circles mixed with `#fff`, and the logo badge was white. The warning tone now uses `--warning-bg` / `--warning-color`, icon circles use a transparent tint, and the badge uses `--bg-secondary`. All four tones now match the dark card.
- **Checks:** frontend build passed. Previewed the login error and notice markup against the built CSS with `data-theme="dark"` in headless Chrome. **Not verified:** full login flow in the running app.

## 2026-12-19 - Application Lock validation alert follows Dark mode

- **Module:** `frontend/src/styles/components/SecurityPasscode.css`; docs — `CHANGELOG.md`.
- **Summary:** `.security-passcode-alert` used fixed light colours (`#fef2f2` / `#fecaca` / `#b91c1c`), so the error box showed a white card with red text on the dark lock screen. It now uses the same tokens as the login page `.login-error` (`--danger-bg`, `--danger-color`, tinted border). The request-rate alert uses `--warning-bg` / `--warning-color`. The field error now reads `--danger-color` (it used a non-existent `--danger` token).
- **Checks:** frontend build passed. **Not verified:** not viewed in the app.

## 2026-12-19 - Dark sidebar profile band uses a muted blue

- **Module:** `frontend/src/styles/global.css`, `frontend/src/styles/components/Sidebar.css`; docs — `CHANGELOG.md`.
- **Summary:** the band behind the sidebar avatar (`.sb-head::before`) used `--primary-color`, which in Dark is the bright #3b82f6 blue and stood out against the darkened panel. Added `--sidebar-head-bg` (Light/Blue: `var(--primary-color)`; Dark: `#1e3a5f`) and the band now reads it.
- **Checks:** frontend build passed. **Not verified:** not viewed in the app.

## 2026-12-19 - Dark sidebar blends with the darkened wallpaper

- **Module:** `frontend/src/styles/global.css`, `frontend/src/styles/components/Sidebar.css`; docs — `CHANGELOG.md`.
- **Summary:** the Dark theme darkens the page wallpaper with an `--app-wallpaper-overlay` gradient, but the expanded sidebar artwork had no overlay, so it looked brighter than the page. Added `--sidebar-design-overlay` (transparent in Light; the same dark gradient in Dark) and layered it over `--sidebar-design` in `.sb-panel`. Light and Blue are unchanged.
- **Checks:** frontend build passed. **Not verified:** not viewed in the app.

## 2026-12-19 - Dark theme uses its own navbar banner

- **Module:** `frontend/src/styles/global.css`, `frontend/src/styles/components/Navbar.css`, `frontend/public/assets/themes/dark/Banner.png`; docs — `CHANGELOG.md`.
- **Summary:** added the `--app-banner` theme variable (Light: `/Banner.png`; Dark: `/assets/themes/dark/Banner.png`) and the navbar now reads it. The added dark banner had transparent padding above and below the artwork; it was cropped to the visible 2172x94 band so it fills the 70px navbar bar without a squashed or thin strip.
- **Checks:** frontend build passed. **Not verified:** not viewed in the app.

## 2026-12-19 - Update modal shows a styled free-space indicator

- **Module:** `frontend/src/pages/SettingsAbout.jsx`, `frontend/src/styles/pages/Settings.css`; docs — `CHANGELOG.md`.
- **Summary:** the **Required space** row in the Update information modal now shows a card instead of one plain sentence. It has a green/red status pill (**Enough free space** / **Not enough free space**), one row per drive with **Needs** and **Free** values, and a progress bar showing the share of free space the update needs (red when the drive is short or free space is unknown).
- **Checks:** frontend build passed. **Not verified:** not viewed in the app.

## 2026-12-19 - Backup row actions show text labels

- **Module:** `frontend/src/pages/BackupRecoveryPage.jsx`, `frontend/src/styles/pages/BackupRecovery.css`; docs — `CHANGELOG.md`.
- **Summary:** row actions on the local and cloud backup tables now show an icon with a visible label (`Restore`, `Save file`, `Upload`, `Delete`; cloud: `Retrieve`, `Delete`) instead of icon-only buttons that needed a hover tooltip. The buttons sit in a two-column grid (2x2 for local backups), so each row stays compact and every button has the same column width. The action column is wider (about 228px), so the other columns shrink and the cell padding is trimmed to 12px instead of leaving big gaps between columns. The action column has a visible **Actions** header. Restore keeps a blue outline and Delete a red outline so the two main actions stand out.
- **Checks:** frontend build passed. **Not verified:** not viewed in the app.

## 2026-12-19 - Release 1.6.6 built (permissions toggles + theme reload)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`; includes the User Permissions toggle fix and the theme reload on account switch below.
- **Summary:** version bumped 1.6.5 → 1.6.6. `npm run installer:build` passed all stages (version check, env template, payload checks, app signing, Inno Setup compile, setup signing, setup verification). Setup: `installer/output/DOTr-HRIS-Setup-1.6.6.exe`, 291,114,616 bytes, SHA-256 `D70811ADED4ACA4E7DE51B444DD33D418DEC48D0F5A6BAC96E5F5FA42E9BAE97`, signed CN=jjcompany.
- **Checks:** build verification passed. `Get-AuthenticodeSignature` on this PC reports `UnknownError` because the public signing certificate is not trusted here; the binary is signed. **Not verified:** not installed on the test PC.

## 2026-12-19 - Theme no longer carries over to the next signed-in account

- **Module:** `frontend/src/context/ThemeContext.jsx`, `frontend/src/api/authApi.js`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** `ThemeProvider` loads the signed-in user's preferences from `GET /api/account/preferences` only once on app start. Login and logout are client-side route changes, so the provider never remounts; the next account inherited the previous account's theme from memory. Saving a preference then wrote that theme into the new account's record.
- **Summary:** `authApi.js` now dispatches a `hris:auth-changed` window event after a successful login and after the logout request completes. `ThemeContext` listens and reloads preferences (defaults Light after sign-out; the new account's values after sign-in), with a request id to ignore stale responses.
- **Checks:** frontend build passed. **Not verified:** not tested with two accounts in the running app.

## 2026-12-19 - User Permissions toggles work for Settings and System Records

- **Module:** `frontend/src/components/UserPermissionsDrawer.jsx`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** the drawer disabled every action that is not `view` when `draft[module].view` was false. The Settings and System Records modules have no `view` action, so all their toggles were permanently disabled and the Save button stayed gray. In addition, `setAction` wrote `view: true` into any module when a non-view action was turned on; for those two modules that added an unknown action, which the backend `PUT` rejects with 400.
- **Summary:** the `view` gate now applies only when the module defines a `view` action. `setAction` only syncs `view` for such modules.
- **Checks:** frontend build passed. **Not verified:** not clicked through in the app.

## 2026-12-19 - Export preview modal follows the Dark theme

- **Module:** `frontend/src/components/ui/ExportPreviewModal.jsx`; docs — `CHANGELOG.md`.
- **Summary:** removed the forced light surface so the modal chrome uses Dark theme tokens. The printable sheet keeps its white paper background.
- **Checks:** frontend build passed. **Not verified:** not viewed in the app.

## 2026-12-19 - Modals follow the Dark theme

- **Module:** 19 modal/form components under `frontend/src/components` (removed `force-light-theme`); `frontend/src/styles/global.css` keeps the fixed light surface for export and certificate previews.
- **Summary:** confirmation, add/edit, security, promote, suspension, leave date, position and service-record modals now use theme tokens, so they render dark in Dark mode. Export preview and certificate modals remain light for printing.
- **Checks:** frontend build passed. **Not verified:** not viewed in the app.

## 2026-12-19 - History page readable in Dark theme

- **Module:** `frontend/src/styles/pages/History.css`; docs — `CHANGELOG.md`.
- **Cause:** History page used a fixed light palette, so its title and labels were dark on the dark background.
- **Summary:** remapped the `--hp-*` tokens to dark theme tokens in Dark mode and made two group-header backgrounds use tokens. History now uses dark cards, borders and text in Dark mode.
- **Checks:** frontend build passed. **Not verified:** not viewed in the app.

## 2026-12-19 - Dark theme buttons use a deeper blue

- **Module:** `frontend/src/styles/global.css`; docs — `CHANGELOG.md`.
- **Cause:** Dark theme's primary colour was a light blue, so buttons and active icons looked too bright on the dark background.
- **Summary:** changed Dark theme `--primary-color` to `#3b82f6` and `--primary-hover` to `#2563eb`, with a matching focus ring. Accent text and info colours keep their lighter blue.
- **Checks:** frontend build passed. **Not verified:** not viewed in the app.

## 2026-12-19 - Dark theme for login and Application Lock

- **Module:** `frontend/src/styles/pages/login.css`, `frontend/src/styles/components/SecurityPasscode.css`, `frontend/src/styles/global.css`; docs — `CHANGELOG.md`.
- **Cause:** login and lock cards forced a light frosted background while text used the Dark theme's light tokens, so headings and labels were nearly invisible.
- **Summary:** in Dark theme, login and lock cards use a dark frosted card, inputs use `--input-bg`, disabled buttons use a readable dark style, and the lock success state uses green dark tokens. Light/Blue keep the light card. Added `--primary-soft` to the Dark palette.
- **Checks:** frontend build passed. **Not verified:** not viewed in the app.

## 2026-12-19 - Dark sidebar menu labels readable

- **Module:** `frontend/src/styles/global.css`, `frontend/src/styles/components/Sidebar.css`; docs — `CHANGELOG.md`.
- **Cause:** expanded sidebar labels/icons used a fixed dark navy `#1e3a5f`, which blends into the Dark theme's dark sidebar.
- **Summary:** added `--sidebar-item-text` (Light/Blue `#1e3a5f`, Dark `#dbe7f7`) and made expanded sidebar items and icons use it. Hover/active states keep their white-on-blue look.
- **Checks:** frontend build passed. **Not verified:** not viewed in the app.

## 2026-12-19 - Dark color scheme preference added

- **Module:** `frontend/src/styles/global.css`, `frontend/src/utils/refreshPreferences.js`, `frontend/src/hooks/useTheme.js`, `frontend/src/components/account/DisplaySettings.jsx`, `frontend/src/styles/components/DisplaySettings.css`, `frontend/tests/refreshPreferences.test.mjs`; docs — `CHANGELOG.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** added `dark` to `THEMES` and a Dark card in Settings → Appearance & Preferences. `:root[data-theme="dark"]` defines the full dark palette (deep navy page, dark slate cards, light text, soft blue accent, dark status tints) and a dark wallpaper overlay; it uses `public/assets/themes/dark/wallpaper.png` and `sidebar-design.png`. Settings → Light/Blue/Dark cards use a 3-column grid on desktop and 1 column on small screens. Export dialogs and Add forms keep their fixed light surface. Normalization tests updated for `dark`.
- **Checks:** `node --test frontend/tests/refreshPreferences.test.mjs` passed (4/4); `datePicker*.test.mjs` passed (21/21); frontend build passed. **Not verified:** not viewed in the app; dark contrast across every page and modal was not checked.

## 2026-12-19 - Dark theme asset folder added

- **Module:** `frontend/public/assets/themes/dark/wallpaper.png`, `frontend/public/assets/themes/dark/sidebar-design.png`, `frontend/src/styles/global.css`; docs — `CHANGELOG.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** added `frontend/public/assets/themes/dark/` with initial copies of the Light wallpaper and sidebar artwork, and a `:root[data-theme="dark"]` rule pointing `--app-wallpaper` and `--sidebar-design` at those files. Replacing the two PNGs updates the dark artwork. No Dark theme palette or selector was added yet.
- **Checks:** frontend build passed. **Not verified:** not viewed in the app.

## 2026-12-19 - Theme visual assets grouped per theme

- **Module:** `frontend/public/assets/themes/light/wallpaper.png` (moved from `frontend/public/wallpaper.png`), `frontend/public/assets/themes/light/sidebar-design.png` (moved from `frontend/public/sidebar-design.png`), `frontend/src/styles/global.css`, `frontend/src/styles/components/Sidebar.css`; docs — `CHANGELOG.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `decisions/005-preferences-architecture.md`.
- **Summary:** theme-specific visuals now live in one folder per theme under `frontend/public/assets/themes/<theme>/`. `global.css` sets `--app-wallpaper` and `--sidebar-design` to the `light` files, and `Sidebar.css` paints `var(--sidebar-design)` instead of a hardcoded path. Blue inherits the Light artwork for now; adding `assets/themes/blue/wallpaper.png` (and optionally `sidebar-design.png`) plus a `:root[data-theme="blue"]` override switches it. This follows the asset convention added to ADR-005.
- **Checks:** frontend build passed. **Not verified:** not viewed in the app.

## 2026-12-19 - Preferences architecture blueprint (proposed)

- **Module:** `docs/decisions/005-preferences-architecture.md` (new), `docs/decisions/README.md`; docs — `CHANGELOG.md`.
- **Summary:** recorded the proposed preferences architecture as ADR-005: keep the `users.preferences` JSON column, add one frontend preference schema (`default`/`normalize`/`scope`), one generic provider with `usePreferences`/`usePreference`/`setPreference` (keeping `useTheme` compatible), save key patches through a merge endpoint, apply global preferences through root attributes, and preserve unknown keys. It includes a checklist for adding a new preference and a rollout plan. No application code changed.
- **Checks:** `node docs/check-docs.mjs` passed.

## 2026-12-19 - Report a Bug section in Settings → About

- **Module:** `backend/utils/bugReportEmail.js` (new), `backend/routes/bugReportRoutes.js` (new), `backend/utils/mailer.js`, `backend/app.js`, `backend/tests/bugReportEmail.test.js` (new), `backend/.env.example`, `frontend/src/api/bugReportApi.js` (new), `frontend/src/components/settings/BugReportSection.jsx` (new), `frontend/src/pages/SettingsAbout.jsx`, `frontend/src/styles/pages/Settings.css`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `FRONTEND_GUIDE.md`, `BACKEND_GUIDE.md`.
- **Summary:** Settings → About now has a **Report a Bug** section with subject, description, and optional attachments. Reports are sent by `EMAIL_USER` to `jerickomilig@gmail.com` and `kennken013@gmail.com` (defaults in `backend/utils/bugReportEmail.js`; a server can override them with the optional `BUG_REPORT_EMAIL` env value, comma-separated). The email includes the reporter's name, email (also Reply-to), role, app version, page, date/time, description, and attached files. `POST /api/bug-reports` requires a signed-in session and limits each user to 10 reports per 15 minutes. Attachments are base64 JSON with a 16 MB route parser: up to 3 files, 5 MB each, 10 MB total, allowed types PNG/JPG/WEBP/GIF/PDF/TXT/LOG/CSV/DOC/DOCX/XLSX. `sendMail` now accepts `attachments` and `replyTo`.
- **Checks:** `node --check` passed on the touched backend files; `ENV_FILE=.env.test node --test tests/bugReportEmail.test.js` passed (6/6); frontend build passed. **Not verified:** not viewed in the app; no real email with attachments was sent (no SMTP send was run).

## 2026-12-19 - Date picker no longer covers its own input

- **Module:** `frontend/src/components/ui/DatePicker.jsx`, `frontend/src/styles/components/DatePicker.css`.
- **Cause:** the popup positioned itself above the input when space was short, but CSS `margin-top: 14px` shifted it down over the input box.
- **Summary:** removed the popup's CSS `margin-top` and put the 8px gap in the open-above/open-below position calculation. The popup opens below when it fits, otherwise above when it fits, otherwise on the side with more space, and stays fixed above other form fields. The input stays visible so the user can type or use the picker.
- **Checks:** `datePicker*.test.mjs` passed; frontend build passed. **Not verified:** not viewed in the app.

## 2026-12-19 - Dashboard export can pick organizational overview parts

- **Module:** `frontend/src/utils/dashboardReport.js`, `frontend/tests/dashboardReport.test.mjs`.
- **Summary:** **Organizational Overview** in the Dashboard export checklist now expands to four choices: **Unit counts and organizational units list**, **Breakdown by Position Level**, **Distribution by Position Level**, and **Plantilla items list**. Each choice adds or removes only its own block in the PDF preview and download. The existing **Position-level breakdown unit** picker still sets all of them to **All Organizational Units** or one unit. A bare `organizational` key still prints every part.
- **Checks:** `node --test frontend/tests/dashboardReport.test.mjs` passed (53/53). **Not verified:** not viewed in the app.

## 2026-12-19 - Export section Select All / Clear All labels cannot be text-selected

- **Module:** `frontend/src/styles/components/ExportPreviewModal.css`.
- **Cause:** clicking or dragging on the link-style **Select All** / **Clear All** labels selected the text; the global `::selection` rule paints selected text black, so part of a label looked black instead of blue.
- **Summary:** `.export-sections-action` now sets `user-select: none`, so the labels keep their normal button color.
- **Checks:** CSS-only change; not viewed in the app.

## 2026-12-19 - Exports start with no items selected

- **Module:** `frontend/src/pages/Employees.jsx`, `frontend/src/pages/Dashboard.jsx`; docs — `CHANGELOG.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** opening an export dialog (Full Employee Data, Service Records, Leave Records) no longer ticks every employee in scope. The picker starts empty and the user picks employees with **Select All** or one by one. A specific **Leave Year** no longer selects eligible employees on its own; it only removes selected employees who have no rows in that year, and **Select All** still picks only eligible employees. The Dashboard **Export PDF** dialog also starts with no report sections checked; the user picks sections with **Select All** or one by one.
- **Checks:** `npm run build --prefix frontend` passed; dashboardReport tests passed. **Not verified:** not viewed in the app.

## 2026-12-19 - Multi-employee Leave Year list covers all selected employees and selects only eligible employees

- **Module:** `frontend/src/pages/Employees.jsx`, `frontend/src/components/ui/ExportPreviewModal.jsx`, `frontend/src/styles/components/ExportPreviewModal.css`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `FRONTEND_GUIDE.md`.
- **Summary:** the Leave export preview now loads every selected employee's ledger, so the **Leave Year** list includes every year found in the selection — not only years from the first 25 previewed employees. Picking a specific year keeps the current picks only if they have leave rows in that year. Employees without rows stay in the picker but are unchecked and disabled, and **Select All** selects only eligible employees. Switching back to **All years** leaves the picks as they are. `ExportPreviewModal` accepts optional `eligibleIds`, `restrictionNote`, and `ineligibleHint` in `employeeSelection`.
- **Checks:** `npm run build --prefix frontend` passed; `leaveRecordExport` + `recordSetExport` tests passed (28/28). **Not verified:** not viewed in the app.

## 2026-12-19 - Leave Record year export leaves out employees with no rows for that year

- **Module:** `frontend/src/utils/leaveRecordExport.js`, `frontend/src/utils/recordSetExport.js`, `frontend/src/components/ui/ExportPreviewModal.jsx`, `frontend/src/pages/Employees.jsx`, `frontend/src/pages/EmployeeProfile.jsx`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `FRONTEND_GUIDE.md`.
- **Summary:** when a specific Leave Year is picked for an **All Employee Leave Records** (or any multi-employee Leave Record) export, employees with no rows in that year are skipped instead of producing a blank form. The preview note says how many employees were left out. The Leave export preview loads every selected employee's ledger so the year list covers the whole selection and the skipped count and eligible set are accurate. If no selected employee has rows for that year, the preview shows a clear message and **Download** is disabled. Single-employee Leave Record export shows the same empty message for a year with no rows. Downloads filter the same way, and filenames/counts use only the included employees.
- **Checks:** `npm run build --prefix frontend` passed; `leaveRecordExport` + `recordSetExport` tests passed (28/28). **Not verified:** not viewed in the app; no mixed-year multi-employee export was opened.

## 2026-12-19 - Leave Record export can target one year

- **Module:** `frontend/src/utils/leaveRecordExport.js`, `frontend/src/utils/recordSetExport.js`, `frontend/src/components/ui/ExportPreviewModal.jsx`, `frontend/src/pages/Employees.jsx`, `frontend/src/pages/EmployeeProfile.jsx`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `FRONTEND_GUIDE.md`.
- **Summary:** the Leave Record export dialog (single employee on the Profile and Employees pages, and multi-employee sets) now has a **Leave Year** selector with **All years** (default) or one year found in the loaded ledgers. The PDF and XLSX previews rebuild for the chosen year, and the download uses the same year. Filtering keeps the balance brought in from earlier years, so the chosen year's BALANCE row still reflects the full prior history. `leaveRecordYears()` collects the years, and `leaveRecordTables(records, year)` advances the running balance through every year but returns only the selected table.
- **Checks:** `npm run build --prefix frontend` passed; `node --test frontend/tests/leaveRecordExport.test.mjs frontend/tests/recordSetExport.test.mjs` passed (28/28). **Not verified:** not viewed in the app; no real single-year PDF/XLSX was opened.

## 2026-12-19 - Update download keeps running in the background

- **Module:** `frontend/src/utils/updateDownloadStore.js` (new), `frontend/src/pages/SettingsAbout.jsx`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** update download state (progress, result, checksum, error, cancel, install) moved out of the About page into a module-level store read with `useSyncExternalStore`. Closing the Update information modal now only hides it, and leaving the About page no longer cancels the download (the shell already downloads in the main process). While a download runs, the About page shows a **Downloading… N%** button that opens the modal again with live progress; after it finishes, the button becomes **Install update** and opens the modal with the install confirmation. When the modal is hidden, download errors and notices show on the page.
- **Checks:** `npm run build --prefix frontend` passed. **Not verified:** not viewed in the app; no real background download was run.

## 2026-12-19 - Release 1.6.5 built (UI fixes and update hardening)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`; includes commit `83629132` (update download hardening, old installer cleanup, free-space check) and `aa8f79da` (account dropdown overlap, organizational toolbar layout, sticky toolbar, clearer search/filter edges).
- **Summary:** version bumped from 1.6.4 to 1.6.5 (patch) and the desktop app and setup rebuilt with `npm run installer:build`. All stages passed: `check:version` (`Version consistent: 1.6.5`), pre checks, payload checks (3,636 backend `node_modules` files, `app.asar` version 1.6.5), Inno compile (233.8 s), signing. Signed `installer/output/DOTr-HRIS-Setup-1.6.5.exe` (287,685,688 bytes, `sha256:c7c01f60c2832ffff126d77148f39a8c9406e45f207ab95b7551da620a31bbf3`, `CN=jjcompany`; PowerShell Status `UnknownError` on the build PC because its self-signed root is not trusted there). **Not verified:** not installed; the in-app update from 1.6.4 to 1.6.5 was not run.

## 2026-12-19 - Organizational view table toolbar sticks while scrolling rows

- **Module:** `frontend/src/styles/components/OrganizationalUnitDashboard.css`.
- **Summary:** `.ou-table-toolbar` (heading/count, search field and filter row) is now `position: sticky; top: 0` with an opaque `--bg-secondary` background, a bottom border and `z-index: 10` (above the sticky table header at 5). In the dashboard Organizational Overview tab, where `.dashboard-tabpanel--fit .ou-main` scrolls all rows, the toolbar stays at the top while scrolling through the plantilla items.
- **Checks:** frontend build passed, `docs/check-docs.mjs` passed; targeted organizational/search tests 8/8. **Not verified:** not viewed in a browser.

## 2026-12-19 - Toolbar filters, quick filters and advanced filters get the clearer edge

- **Module:** `frontend/src/styles/components/Sorting.css`, `frontend/src/styles/components/EmployeeToolbar.css`, `frontend/src/styles/components/ContractServiceToolbar.css`, `frontend/src/styles/components/OrganizationalUnitDashboard.css`.
- **Summary:** applied the same clearer edge as the shared search bar to the shared `FilterDropdown` trigger and menu (quick filters on every toolbar), the advanced **Filters** button, active filter chips, Clear all, the advanced filter panel and its search/options/reset controls, the contract-service toolbar filter and date inputs, and the organizational view **Reset** button: 1.5px theme-aware border mixed from `--input-border` and `--text-muted`, subtle drop shadow, and a `:focus-visible` ring. The advanced panel's `.search-bar` override no longer resets the search border to the old faint color.
- **Checks:** frontend build passed, `docs/check-docs.mjs` passed; targeted searchbar/organizational/toolbar tests passed. **Not verified:** not viewed in a browser.

## 2026-12-19 - Search bar edge is clearer on every theme

- **Module:** `frontend/src/styles/components/SearchBar.css`.
- **Summary:** the shared search field used `--border-color` (very light, #e2e8f0 in light theme), so its edge was hard to see. It now uses a 1.5px theme-aware border mixed from `--input-border` and `--text-muted`, a subtle drop shadow, a darker border on hover, and a focus ring with `--focus-ring`. Applies to every search bar that uses the shared `SearchBar` component.
- **Checks:** `node --test frontend/tests/searchBar.test.mjs frontend/tests/organizationalUnitPlantillaTable.test.mjs` (8/8), `npm run build --prefix frontend` passed. **Not verified:** not viewed in a browser.

## 2026-12-19 - Organizational view toolbar: heading on top, search left of filters

- **Module:** `frontend/src/styles/components/OrganizationalUnitDashboard.css`.
- **Summary:** `.ou-table-toolbar` is now a column. The heading and count label stay at the top left, and `.ou-table-controls` takes the full width on the row below, so the search field sits on the left and the level/status filters and Reset sit on the right of the same row.
- **Checks:** `node --test frontend/tests/organizationalUnitPlantillaTable.test.mjs frontend/tests/searchBar.test.mjs` (8/8), `npm run build --prefix frontend` passed. **Not verified:** not viewed in a browser.

## 2026-12-19 - Account dropdown no longer sits behind the admin permissions page

- **Module:** `frontend/src/components/Navbar.jsx`, `frontend/src/styles/components/Navbar.css`, `frontend/src/styles/pages/AdminUsers.css`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** the in-page permissions view (`.admin-drawer.admin-drawer-page`) kept `z-index: 1000` from `.admin-drawer`. Inside `.layout-content` that tied with `.layout-navbar` (also 1000) and, because the content comes later in the DOM, the permissions page painted over the account dropdown. The page-mode drawer now sets `z-index: auto`. The account dropdown is also portalled to `document.body` with fixed coordinates under the account button (`z-index: 1500`), so page layers cannot cover it. Outside-click detection now checks both the account button and the portalled menu, so menu items still work.
- **Checks:** `npm run build --prefix frontend` passed. **Not verified:** not viewed in a browser or the desktop app.

## 2026-12-19 - Update menu shows required free space and warns when space is low

- **Module:** `desktop/main.js`, `desktop/preload.js`, `frontend/src/pages/SettingsAbout.jsx`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** `updates:check` now returns a `space` object, and new IPC `updates:space` returns the current figures. The rule matches setup: the install drive needs about 2 GB free (installer preflight in `setup-database.ps1`), plus the downloaded setup file size on the same drive; a different download drive needs the file size. The Update information dialog shows **Required space** with the required and current free space, shows an error notice naming the drive to free up when space is low, and disables **Download update** / **Install now**. Free space is checked again right before the download and right before install. If free space cannot be read, the check does not block the update.
- **Checks:** `node --check desktop/main.js`, `node --check desktop/preload.js`, `npm run build --prefix frontend` passed. **Not verified:** the update dialog was not viewed in the app, and no low-space case was run.

## 2026-12-19 - In-app update download handles disk errors and removes old installers

- **Module:** `desktop/main.js`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** `updates:download` now streams the response through `stream/promises` `pipeline` with a hashing `Transform`. This applies backpressure (the loop no longer buffers the whole file) and sends read and disk-write errors (disk full, blocked folder, removed drive) to the existing error handler instead of an unhandled stream error in the desktop process. After a verified download, `cleanupOldInstallers` deletes older `DOTr-HRIS-Setup-*.exe` files in `Downloads\DOTr-HRIS` and keeps the new file; a file in use is skipped and logged to `update.log`. Download retry/resume was not added (intentional).
- **Checks:** `node --check desktop/main.js` passed. **Not verified:** no real in-app download in the desktop app (needs a new build), and no disk-full or locked-file test.

## 2026-12-18 - Release 1.6.4 built (uninstall removes the HRIS-installed MySQL)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `installer/scripts/uninstall-database.ps1`; includes the uninstall cleanup below.
- **Summary:** version bumped from 1.6.3 to 1.6.4 and the desktop app and setup rebuilt with `npm run installer:build`. All stages passed: `check:version` (`Version consistent: 1.6.4`), pre/payload/setup checks (`Payload app.asar version matches package.json (1.6.4)`, 3,636 `backend/node_modules` files), Inno compile (251.9 s), signing. Signed `installer/output/DOTr-HRIS-Setup-1.6.4.exe` (287,692,384 bytes, `sha256:72d777cc04244f330fd86e8e09b982043dd2f8cca8bd75a8d3280dbdb4f2e926`, `CN=jjcompany`; PowerShell Status `UnknownError` on the build PC because its self-signed root is not trusted there). **Not verified:** not installed; the new uninstall step has not run on a machine with `MySQL84` and MySQL Server 8.4 installed.

## 2026-12-18 - Uninstall removes the HRIS-installed MySQL

- **Module:** `installer/hris.iss`, `installer/scripts/uninstall-database.ps1` (new), `installer/verify-build.js`, `docs/BUILD_GUIDE.md`, `docs/DEPLOYMENT_GUIDE.md`, `docs/PROJECT_KNOWLEDGE.md`, `docs/CURRENT_STATE.md`.
- **Summary:** uninstall left the `MySQL84` service and MySQL Server 8.4 behind, and a half-deleted service blocked later installs. `[UninstallRun]` now calls `uninstall-database.ps1` after `uninstall-service.ps1`: it stops and deletes `MySQL84`, waits for the service to disappear, and uninstalls the installed "MySQL Server 8.4" program (`msiexec /x`, retry on 1618). It runs only when `C:\ProgramData\HRIS\MySQL\Data` exists and `db-settings.json` does not name another service. A pre-existing MySQL server and `C:\ProgramData\HRIS` (config, backups, database files) are kept. Upgrades do not run it.
- **Checks:** PowerShell parser OK for the new script; `node installer/verify-build.js pre` passed; ran the script with temporary config/data/log folders (keep path with `MySQL80`, and no-service path with `MySQL84`): both exit 0 and `MySQL80` stays running. Rebuilt as 1.6.4 (see above). **Not verified:** a real uninstall on a machine with `MySQL84` and MySQL Server 8.4 installed.

## 2026-12-18 - Release 1.6.3 built (update keeps desktop and taskbar icons)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `docs/CHANGELOG.md`; includes the `FreshInstallOnly` shortcut fix below.
- **Summary:** version bumped from 1.6.2 to 1.6.3 (patch: update setup no longer recreates the desktop shortcut or taskbar pin) and the desktop app and setup rebuilt with `npm run installer:build`. All stages passed: `check:version` (`Version consistent: 1.6.3`), pre/payload/setup checks (`Payload app.asar version matches package.json (1.6.3)`), Inno compile, and signing. Signed `installer/output/DOTr-HRIS-Setup-1.6.3.exe` (292,862,720 bytes, `sha256:47f2cb45159413326dd6ad1189179d5010d58279fb6c7fc366b43ab7cbd0afbe`, `CN=jjcompany`). **Not verified:** not installed or opened from the packaged build; no in-app update run with this setup.

## 2026-12-18 - Update setup no longer recreates desktop and taskbar icons

- **Module:** `installer/hris.iss`.
- **Summary:** update mode hides the task page, but Inno Setup still applies the default checked tasks, so the 1.6.1 → 1.6.2 update log (`temp logs/test/update-setup.log`, 13:12:22) showed it creating `C:\Users\Public\Desktop\DOTr HRIS.lnk` and the Quick Launch taskbar pin again. New `FreshInstallOnly` check (`not IsUpdateMode`) on both `[Icons]` entries limits the desktop shortcut and the taskbar pin to a fresh install. The update itself succeeded: downloads, setup steps (`exit code 0`) and install check passed; both `update.log` and `update-setup.log` were written.
- **Checks:** Inno script compiled with ISCC using a temporary copy with compression off (exit 0). **Not verified:** no update run with the fixed setup yet; the installer is not rebuilt.

## 2026-12-18 - Release 1.6.2 built (Positions tabs and Backup & Restore layout)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `docs/CHANGELOG.md`; includes the Positions tab header fit and the Backup & Restore section reorder below.
- **Summary:** version bumped from 1.6.1 to 1.6.2 (patch: UI layout fixes) and the desktop app and setup rebuilt with `npm run installer:build`. All stages passed: `check:version` (`Version consistent: 1.6.2`), pre/payload/setup checks (`Payload app.asar version matches package.json (1.6.2)`), Inno compile, and signing. Signed `installer/output/DOTr-HRIS-Setup-1.6.2.exe` (292,872,424 bytes, `sha256:2b05ffb7259634785cee7ebf1a2d3b5dfc192d86b856c912170055d1c25632f2`, `CN=jjcompany`; PowerShell Status `UnknownError` on the build PC because its self-signed root is not trusted there). **Not verified:** not installed or opened from the packaged build.

## 2026-12-18 - Backup & Restore: backup table above Automatic backups

- **Module:** frontend — `pages/BackupRecoveryPage.jsx`, `styles/pages/BackupRecovery.css`.
- **Summary:** moved the **Automatic backups** panel below the Local/Cloud backups tables (above Restore Logs), directly after the restore tip, so the backup table is at the top. Added top spacing between the table card and the panel.

## 2026-12-18 - Positions tab header fits its tabs

- **Module:** frontend — `styles/components/PositionManagement.css`.
- **Summary:** `.pm-section-nav` stretched across the full page width because the flex column parent stretches its children. It now aligns to the start with `align-self: flex-start; max-width: 100%`, so the header wraps only the two tabs and still scrolls on narrow screens.

## 2026-12-18 - Release 1.6.1 built (in-app update fix and update logs)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `desktop/main.js`, `docs/CHANGELOG.md`; includes the update crash fix and update logging below.
- **Summary:** version bumped from 1.6.0 to 1.6.1 (patch: fixes the broken in-app update in 1.6.0) and the setup rebuilt with `npm run installer:build`. All stages passed: `check:version` (`Version consistent: 1.6.1`), pre/payload/setup checks (`Payload app.asar version matches package.json (1.6.1)`), Inno compile, and signing. Signed `installer/output/DOTr-HRIS-Setup-1.6.1.exe` (292,862,480 bytes, `sha256:76d183fe0fed94bc4c63dbfe4b39464c77fa0d34b05c2d8278c403efd97f2918`, `CN=jjcompany`; PowerShell Status `UnknownError` on the build PC because its self-signed root is not trusted there). **Not verified:** not installed on a test PC; the in-app update from 1.5.0 to 1.6.1 was not run.

## 2026-12-18 - Fix in-app update crash and add update logs

- **Module:** `installer/hris.iss`, `desktop/main.js`; docs — `DEPLOYMENT_GUIDE.md`, `BUILD_GUIDE.md`.
- **Summary:** `InitializeSetup` expanded `{app}` before Inno Setup initializes that constant. The check ran only when `/update=1` was passed, so in-app updates showed `Runtime error (at 15:191): Internal error: An attempt was made to expand the "app" constant before it was initialized.` (1.5.0 → 1.6.0). `IsUpdateMode` now reads the previous install folder from the uninstall registry key (`InstallLocation`, fallback `Inno Setup: App Path`) before checking the exe. Update logs: the desktop app appends update check, download, checksum, install request and launch results to `C:\ProgramData\HRIS\Logs\update.log`; setup is started with `/LOG="C:\ProgramData\HRIS\Logs\update-setup.log"` for the full Inno log, and the installer logs update-mode detection, `PrepareToInstall` and post-install start there.
- **Checks:** `node --check desktop/main.js`; Inno script compiled with ISCC using a temporary copy with compression off. `temp logs/test` contains files from 1.5.0 (install check 10:14, service transcript, backend logs 11:06) and no update attempt, because no update logging existed yet. **Not verified:** a real in-app update was not run; the fixed installer was built as 1.6.1 (entry above).

## 2026-12-18 - Release 1.6.0 built (notification email details)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `docs/CHANGELOG.md`; includes the notification mailer detail changes below.
- **Summary:** version bumped from 1.5.0 to 1.6.0 (minor: new user-facing email details) and the setup rebuilt with `npm run installer:build`. All stages passed: `check:version` (`Version consistent: 1.6.0`), pre/payload/setup checks, and compression (232 s). Signed `installer/output/DOTr-HRIS-Setup-1.6.0.exe` (292,855,808 bytes, `sha256:09f475bf6e082883cd70a0e7eeb45337404eaacd7380fa13193b5a365918288`, `CN=jjcompany`; PowerShell Status `UnknownError` on the build PC because its self-signed root is not trusted there). **Not verified:** not installed or tested on a test PC.

## 2026-12-18 - Automatic notification emails show position, place and contract dates

- **Module:** `backend/utils/birthdayNotificationJob.js`, `backend/utils/contractEndNotificationJob.js`, `backend/utils/contractSeparationJob.js`; docs — `BACKEND_GUIDE.md`.
- **Summary:** email items now carry a `detail` line (in-app notifications unchanged, no schema change). Birthday digest: official staff show position and `Place of Assignment: <place>` (current service record `designation`/`station_name`, fallback plantilla position title/`place_name`); COS/JO show `contract_information.position` only (no place field for contract staff). Contract Ended and Contract Expiration digests show `position · contract_type · engaged <date> · ended <date>`.
- **Checks:** `node --test tests/birthdayNotificationPronoun.test.js tests/notificationEmail.test.js tests/contractSeparation.test.js` — 20/20 pass. Read-only run of the new birthday query against `ENV_FILE=.env.test` (`hris_test`) executed without SQL errors (0 personnel rows in that DB, so no sample row was seen). **Not verified:** a real email with the new detail lines was not sent, and the new query was not run against the live database.

## 2026-12-18 - Release 1.5.0 built (in-app update cancel and update install flow)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `docs/CHANGELOG.md`; includes commit `9864561a` (cancel download, update install flow, signed-in update banner, setup update mode).
- **Summary:** version bumped from 1.4.0 to 1.5.0 (minor: new user-facing update features) and the setup rebuilt with `npm run installer:build`. All stages passed: `check:version` (`Version consistent: 1.5.0`), pre/payload/setup checks, and the Inno compile with the new update-mode script. Signed `installer/output/DOTr-HRIS-Setup-1.5.0.exe` (292,857,200 bytes, `sha256:a1c76750662a0b4231f30e7f3de508affe643b59bfa6aec3cdc98301311ed76d`, `CN=jjcompany`). **Not verified:** not installed or tested on a test PC; the in-app cancel and install flow were not run.

## 2026-12-18 - In-app update: cancel download, signed-in banner, update-mode setup

- **Module:** `desktop/main.js`, `desktop/preload.js`, `frontend/src/App.jsx`, `frontend/src/components/UpdateBanner.jsx` (new), `frontend/src/layout/mainlayout.jsx`, `frontend/src/pages/SettingsAbout.jsx`, `installer/hris.iss`;
- **Summary:** (1) **Cancel download:** `updates:download` takes a token, stores an `AbortController` in `activeDownload`, tags progress events with the token, and deletes the partial file when canceled; new `updates:cancel` IPC stops the read and aborts the request; Settings > About shows a **Cancel download** button while downloading and cancels on modal close, Escape, or page leave. (2) **Install flow:** `updates:install` no longer spawns the setup through `shell:true` or quits the app after 500 ms. It starts setup elevated with PowerShell `Start-Process -Verb RunAs` and `/update=1`, and returns an error when the UAC prompt is canceled. The app stays open; setup closes it in `StopPreviousInstall` when copying starts. Settings > About asks for confirmation before installing and shows setup progress notice. (3) **Update banner:** moved out of `App.jsx` into `UpdateBanner` mounted inside `MainLayout` and `SecurityPasscodeGate`, so it never shows on the login screen or lock screen. Its button opens Settings > About (which auto-checks for updates) instead of the GitHub release page. (4) **Setup update mode:** `installer/hris.iss` detects `{param:update}` with an existing install (`IsUpdateMode`), hides Welcome, Select Dir/Components/Program Group/Tasks and Ready pages, skips MySQL detection, suppresses the success message box, disables Cancel during install, and sets the Finish page text to say DOTr HRIS <version> is installed and to keep **Launch DOTr HRIS** checked and click Finish. Failure dialogs and the install check are unchanged.
- **Verification:** frontend `npm run build` passed; `node --check desktop/main.js` and `desktop/preload.js` passed. **Not verified:** the installer script was not compiled (no `npm run installer:build` yet), the update flow was not run in the desktop app, and no UAC prompt or real download cancel was tested.

## 2026-12-18 - Release 1.4.0 built (plantilla export feature)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `docs/CHANGELOG.md`; built from `4d691f7d feat(export): group plantilla exports by organizational unit and include vacant positions`.
- **Summary:** version bumped from 1.3.23 to 1.4.0 (minor bump for the new frontend/backend export feature) and the setup rebuilt with `npm run installer:build` (all pre/payload/setup checks passed; `app.asar` 1.4.0; payload clean). Signed `installer/output/DOTr-HRIS-Setup-1.4.0.exe` (292,866,232 bytes, `sha256:f35b1cf2241f3ad1e42d99fb07b2270a3c0e49964efef693ea79f4ca7125c3cb`, `CN=jjcompany`). **Not verified:** not installed on a test PC; signature chain shows not trusted on the build PC because the self-signed root is added only by setup on the target machine.

## 2026-12-17 - Release 1.3.23 built (restore fix, fresh logs, setup dialogs)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `docs/CHANGELOG.md`; built from the changes below.
- **Summary:** version bumped to 1.3.23 and the setup rebuilt with the full `npm run installer:build` (all pre/payload/setup checks passed; backend `node_modules` 3,636 files; `app.asar` 1.3.23; payload clean). The failed-check dialog uses `mbError` because Inno Setup 6 has no `mbWarning`. Signed `installer/output/DOTr-HRIS-Setup-1.3.23.exe` (292,697,856 bytes, `sha256:01a3fa96ba7257b46b9d826afedf55b4e92ac43383c11fe107308aca30c241cd`, `CN=jjcompany`). Includes: SQL restore fixed for binary-logged MySQL (1419/1227), backend logs reset on each start, setup install-check exit-code marker fixed and success/failure dialogs made clear. **Not verified:** not installed on a test PC; signature chain shows `UnknownError` on the build PC because the self-signed root is not yet trusted there.

## 2026-12-17 - Restore failed on MySQL binary logging (ERROR 1419 / 1227)

- **Module:** `backend/utils/backupService.js`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** restoring a `.sql` dump failed at the first trigger with `ERROR 1419 (HY000): You do not have the SUPER privilege and binary logging is enabled` (MySQL 8.4 logs by default; the app user `hris` has rights on `hris` only). Removing the `DEFINER` text alone is not enough: the same import then fails with `ERROR 1227` because a non-SUPER account cannot create an object for another definer. Restore now looks up the setup (root) account in `db-settings.json` next to the env file and, only when binary logging is on and `log_bin_trust_function_creators` is 0, sets `SET GLOBAL log_bin_trust_function_creators = 1` for the import, then puts the old value back in a `finally`. The imported SQL has its `DEFINER` clauses stripped, so triggers/views/routines belong to the application user. If the setup account is unavailable, the 1419 error is replaced by a clear message telling the operator to set `log_bin_trust_function_creators=1`. **Checks:** `node --check` OK; DB-backed restore test on `hris_test` as a new non-SUPER user (ALL on `hris_test` only, `log_bin=ON`, `trust=0`) passed: backup and restore succeeded, trigger recreated with the app user as definer, global setting returned to 0. **Not verified:** not rebuilt or installed; no browser UI check.

## 2026-12-17 - Post-install warning fixed: setup read every step's exit code as -1

- **Module:** `installer/hris.iss`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** after a healthy install, setup still showed "The latest installation check did not report PASS (exit code -1)". `RunSetupStep` wrote the step result with `echo %errorlevel%>"<marker>"`; cmd reads a digit before `>` as a file handle, so exit code `0` wrote an empty file and `1` wrote "ECHO is on.". Setup then parsed that as `-1` and treated a passing check as failed (the report said `RESULT: PASS`, so the dialog showed the generic message). The line is now `(echo %errorlevel%)>"<marker>"`, which writes a plain number. The same bug affected the logged exit code of every setup step. **Dialogs:** a passing check now shows an info confirmation with the app version, install folder, health URL and report path; a failed check now shows an error/warning dialog with the failed lines, report path and repair step (`mbError`; Inno Setup 6 has no `mbWarning` constant). **Checks:** cmd test of the old and new forms; expected content `0`/`1`. **Not verified:** not rebuilt or installed.

## 2026-12-17 - Backend logs reset on each start (no stale entries)

- **Module:** `backend/utils/logger.js`, `backend/server.js`, `installer/scripts/install-service.ps1`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `DEPLOYMENT_GUIDE.md`.
- **Summary:** log files used to accumulate across runs, so old errors (such as the earlier `SESSION_SECRET` startup trace) stayed in `backend-err.log`/`backend.log` after a healthy install and made the files harder to read. `logger.js` now opens `LOG_FILE` with `flags: 'w'`; `server.js` truncates `backend-out.log` and `backend-err.log` in the `LOG_FILE` folder before writing any startup line; `install-service.ps1` empties `backend.log`, `backend-out.log` and `backend-err.log` before it starts the service. NSSM's 10 MB rotation stays as a size cap within one long run. **Checks:** `node --check` on both backend files OK; PowerShell parser check on `install-service.ps1` OK. **Not verified:** no live service restart to see the cleared files; needs a rebuilt installer to reach installed machines.

## 2026-12-17 - Installer build guards, guaranteed install-check log, rebuild guide; rebuilt as 1.3.22

- **Module:** `installer/verify-build.js` (new), `package.json`, `installer/hris.iss`, `docs/BUILD_GUIDE.md` (new), `AGENTS.md`, `README.md`, `docs/ENVIRONMENT_GUIDE.md`, `docs/DEPLOYMENT_GUIDE.md`; docs — `CHANGELOG.md`, `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** the 1.3.21 setup rebuilt by Beam was compiled from an incomplete/stale payload: it contained 0 `backend/node_modules` files (3,636 missing vs 1.3.20) and the old 1.3.19 `app.asar`, so the installed app did not start. The setup also left only four log files in `ProgramData\HRIS\Logs` because `install-check.txt` was not written. New `installer/verify-build.js` runs in `npm run installer:build` in three stages: `pre` checks all source inputs and backend dependencies and removes stale `release/win-unpacked`; `payload` checks required files, every backend dependency, `app.asar` version equals `package.json`, and forbidden logs/certs/tests/`.env*`; `setup` checks the setup file exists, matches the version and is not too small. `hris.iss` now refuses to compile without `check-install.ps1`/`.cmd`, checks the script before running, and writes a fallback `install-check.txt` FAIL report whenever the check does not produce one, so the fifth log always exists. `docs/BUILD_GUIDE.md` is the rebuild checklist. **Checks:** `node --check installer/verify-build.js` OK, `package.json` parses. Rebuild: `npm ci --prefix backend` and `npm ci --prefix frontend` were needed because the repo's dependency folders were empty (the frontend dev server had to be stopped to unlock `rolldown-binding.win32-x64-msvc.node`). `npm run installer:build` for **1.3.22** passed `pre`, `payload` (backend `node_modules` = 3,636 files, `app.asar` version 1.3.22, no forbidden files) and `setup`, compiled and signed `installer/output/DOTr-HRIS-Setup-1.3.22.exe` (290,995,016 bytes, `sha256:07372965ff7de31557377abb4895bae591199eb29c1a572919efe0f8afc616bc`, `CN=jjcompany`). Version files are now 1.3.22. **Not verified:** not installed on the test PC yet; the 5-log result after install is still to be checked.

## 2026-12-17 - Install result warning follows latest check; clearer success/fail messages; optional taskbar pin (1.3.21)

- **Module:** `installer/hris.iss`, `installer/scripts/install-service.ps1`, `installer/scripts/check-install.ps1`; version files `package.json`, `package-lock.json`, `installer/hris.iss`; docs — `CHANGELOG.md`, `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** latest test logs showed `install-service.ps1` reached healthy after about 40 seconds, but the final installer check could still warn because it ran before the backend was ready, while a later manual check passed. `hris.iss` now deletes the old `install-check.txt` before the check and treats success only when the exit code is 0 and the fresh report says `RESULT: PASS`; it shows a success dialog on pass and the warning dialog on fail, and the Launch checkbox stays available after pass. `install-service.ps1` now uses a .NET request for health checks so caught connection errors do not flood the transcript, and it overwrites `install-service.log` each run. `check-install.ps1` retries health for 20 seconds. The status text is shortened to `Still working... N s elapsed.` An optional task pins the app to the taskbar. `npm run installer:build` compiled and signed: `installer/output/DOTr-HRIS-Setup-1.3.21.exe` (278,500,768 bytes, `sha256:25ab9884cef06fd32939ea3fb6effa4744b767011518f629cde8b5e432536241`, `CN=jjcompany`). **Not verified:** not installed on the test PC.

> Concise, chronological entries of **meaningful completed changes** — not a duplicate of `git log`. New entries go at the top. For known bugs/gaps see [PROJECT_KNOWLEDGE.md](PROJECT_KNOWLEDGE.md); current status lives in [CURRENT_STATE.md](CURRENT_STATE.md).

## 2026-12-17 - Installer no longer ships Aiven logs/certs and installed env wins over machine env (1.3.20)

- **Module:** `package.json` build payload filter, `backend/config/db.js`, `backend/server.js`, `backend/app.js`, `backend/scripts/clearLeaveAccruals.js`, `backend/scripts/resetData.js`, `backend/.env.example`, `backend/.gitignore`, `installer/scripts/init-config.ps1`, `installer/scripts/install-service.ps1`, `installer/scripts/check-install.ps1`; version files; docs — `CHANGELOG.md`, `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`, `README.md`, `ARCHITECTURE.md`, `DATABASE_GUIDE.md`, `ENVIRONMENT_GUIDE.md`, `SECURITY_RULES.md`, `AI_GUIDEBOOK.md`, `AGENTS.md`.
- **Summary:** installed logs in `temp logs/test` showed `db_connected {"host":"localhost","database":"hris"}`, but the packaged app still contained old Aiven clues: electron-builder shipped the repo's `backend/logs/app.log` (about 60 MB of history with `jjcompany-jjcompany.h.aivencloud.com` connections) and `backend/certs/ca_file_aivenHost.pem`. The backend payload now excludes `logs/**`, `certs/**`, `tests/**` and every `.env*` file. `backend/.env.aiven` and the Aiven CA certificate were deleted from the repo, `DB_SSL_CA` SSL handling was removed from `db.js` and the helper scripts, and all env loaders use `override: true` so the installed `.env` wins over any machine-level `DB_*` environment variable. `init-config.ps1` and `install-service.ps1` now force `DB_HOST=localhost` even without `db-settings.json`, strip `DB_SSL_CA` and `AIVEN_*` lines instead of leaving them blank, and the NSSM service also sets `DB_HOST=localhost`. `check-install.ps1` flags any `DB_SSL_CA` or `AIVEN_*` key as a configuration problem. Verified: PowerShell parse OK, `node --check` OK, temp-folder `init-config.ps1` upgrade test replaced Aiven host/port/user/password/SSL and repo paths with local MySQL values and removed the remote keys, a dotenv override test with `DB_HOST` set in the process kept the `.env` value, and the packaged payload has no logs/certs/`.env*`/Aiven strings. `npm run installer:build` compiled and signed: `installer/output/DOTr-HRIS-Setup-1.3.20.exe` (282,246,168 bytes, `sha256:1cb0ec415ad99ab14df3ca9dc68393f18c0519f1f6a6c7134fd2f80ed8ffa5bc`, `CN=jjcompany`). **Not verified:** not installed on the test PC.

## 2026-12-17 - Installed app keeps its own environment; no Aiven or repo paths (1.3.19)

- **Module:** `installer/scripts/init-config.ps1`, `installer/scripts/install-service.ps1`, `installer/scripts/check-install.ps1`, `desktop/main.js`; version files `package.json`, `package-lock.json`, `installer/hris.iss`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Summary:** an installed machine could keep an old `.env` with a remote Aiven `DB_HOST`, `DB_SSL_CA`, and data/log paths under the developer's repository, because the upgrade path kept existing values and only fixed local hosts. Every install/repair now rewrites the machine-specific keys to this installation: `DB_HOST=localhost`, the local MySQL port/name/user/password from `db-settings.json`, `DB_SSL_CA=`, `ENV_FILE` to `ProgramData\HRIS\config\.env`, and `BACKUP_DIR`/`LOG_FILE` under `ProgramData\HRIS`. The config folder ACL also grants the setup account, so the operator can open `.env` in a normal editor. The packaged desktop app now passes the installed `ENV_FILE` to a backend it spawns and reads `PORT` from it. The install check flags and repairs an environment that points away from the install. `init-config.ps1` upgrade path tested in a temporary folder: remote host, SSL path, repo paths and old credentials were replaced with local values. PowerShell parse OK; `node --check desktop/main.js` OK; `npm run installer:build` produced `installer/output/DOTr-HRIS-Setup-1.3.19.exe` (282,325,824 bytes, `sha256:3bc7adf9464f57d29a5a7ccf95489649d75cff2bab4aa6201b849f6d77afd329`, signed `CN=jjcompany`). **Not verified:** not installed on the test PC.

## 2026-12-17 - Service no longer depends on the MySQL service on start (1.3.18)

- **Module:** `installer/scripts/install-service.ps1`; version files `package.json`, `package-lock.json`, `installer/hris.iss`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Summary:** the 1.3.17 test run (`install-service.log`, 2026-12-17 10:52) still failed with `START: The dependency service or group failed to start` because the retry check matched plain text in nssm output that contains NUL bytes between characters (UTF-16 read as ANSI), so the fallback never fired. `install-service.ps1` no longer sets `DependOnService` at all; it already waits for MySQL and starts it when stopped. The fallback now strips NUL bytes and collapses spaces before matching. `npm run installer:build` produced `installer/output/DOTr-HRIS-Setup-1.3.18.exe` (294,829,040 bytes, `sha256:f95f9be8701ef451f297abdc7dea7084d64ad280cd86733b9d4024c5114ee711`, signed `CN=jjcompany`), version 1.3.18. **Not verified:** not run on the test PC.

## 2026-12-17 - Service start tolerates a failed MySQL dependency and reports only fresh errors

- **Module:** `installer/scripts/install-service.ps1`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Summary:** the 1.3.16 test logs (`temp logs/test/install-service.log`, 2026-12-17 09:43) showed the DB probe passing but `nssm start` failing with `The dependency service or group failed to start` while `MySQL84` was running, leaving `HRIS-Backend` Stopped. `install-service.ps1` now removes `DependOnService` and starts the service again when that message appears (MySQL was already confirmed running). It also records the length of `backend-err.log` before the start and shows only lines added after it; the old tail showed stale `Access denied` lines from earlier runs and hid the real start error. PowerShell parser OK. **Not verified:** not run on the test PC; installer rebuilt as 1.3.17.

## 2026-12-16 - Install check and service step self-heal missing env secrets

- **Module:** `installer/scripts/check-install.ps1`, `installer/scripts/install-service.ps1`.
- **Summary:** test logs showed a packaged install failing to start because `.env` existed but `SESSION_SECRET` was missing/empty, so `accountRoutes.js` threw at module load and NSSM paused the service. The install check now generates `SESSION_SECRET` (and `BACKUP_ENCRYPTION_KEY`) when they are missing, empty, placeholder, or too short, writes them into `.env`, and re-reads the file. `install-service.ps1` does the same before it registers and starts the service. Both scripts parse cleanly. **Not verified:** not run against a real packaged install.

## 2026-12-16 - Unlink Google account button enabled when a password exists

- **Module:** `backend/middleware/auth.js`, `frontend/src/api/accountApi.js`, `frontend/src/pages/ProfileSetting.jsx`.
- **Summary:** the "Unlink Google Account" button was always disabled because the account payload never carried password state, so `account.password_hash`/`hasPassword` were always falsy. `sanitizeUser` now exposes a `hasPassword` boolean (no secret), the frontend maps it, and the button is enabled only when the account has a password (Google-only accounts stay blocked with the existing "set a password first" message). **Checks:** `node --check`, `npm run build --prefix frontend`.

## 2026-12-16 - Per-user email notification opt-out

- **Module:** `backend/utils/notificationEmail.js`, `frontend/src/utils/refreshPreferences.js`, `frontend/src/context/ThemeContext.jsx`, `frontend/src/components/account/DisplaySettings.jsx`; tests — `frontend/tests/refreshPreferences.test.mjs`, `backend/tests/notificationEmail.test.js`.
- **Summary:** each account can now turn the automatic HR reminder email digests on or off from Settings → Appearance & Preferences (Email Notifications). The choice is stored in `users.preferences.emailNotifications` (default on). `notificationEmail.resolveRecipients`/`loadActiveAccountRecipients` now reads that flag and skips accounts that opted out; configured recipient lists (`NOTIFICATION_EMAIL_RECIPIENTS`) are unaffected. In-app notifications are unaffected. **Checks:** `node --test` notificationEmail (11/11), refreshPreferences (4/4), `npm run build --prefix frontend`. **Not verified:** browser view of the toggle and a live opted-out account being skipped by a job.

## 2026-12-16 - Version 1.3.15 built and published (plain SQL backup rework, cancel action, UI polish)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`; includes the backup, cancel, transfer-warning, and backup-page UI changes listed below; docs — `CHANGELOG.md`, `CURRENT_STATE.md`.
- **Summary:** version **1.3.15** carries the plain `.sql` backup/cloud rework (no File key), the **Cancel backup** action, the **Save transfer file** warning checkbox, the Automatic backups panel checkbox alignment fix, the Restore Logs solid card background, action icon hover effects, and the transfer-dialog warning spacing fix. `check:version` passed. Packaging and installer compile succeeded via an alternate output folder because `release/win-unpacked/resources/app.asar` was locked by a VS Code process; the produced `installer/output/DOTr-HRIS-Setup-1.3.15.exe` is 293,088,176 bytes, `sha256:73ffff50087692d56828b2beee74889ce3cd2f2c2a59cf674c67a1bec755fe2d`, signed `CN=jjcompany` (status on this PC: 1, expected for self-signed). **Not verified:** the setup was not installed, and the packaged app was not opened.

## 2026-12-16 - Save transfer file warns that the .sql file is unprotected

- **Module:** `frontend/src/pages/BackupRecoveryPage.jsx`, `frontend/src/components/ui/ConfirmDialog.jsx`, `frontend/src/styles/pages/BackupRecovery.css`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `CHANGELOG.md`.
- **Summary:** kept the **Save transfer file** name. Its dialog now shows a warning box: the plain `.sql` file is not encrypted, anyone who can open it can read all HR data, save it in a secured folder and delete it after restore. A checkbox (**I understand this file is not protected**) must be checked before **Create file** is enabled. `ConfirmDialog` gained an optional `confirmDisabled` prop; the export handler also checks the acknowledgement. No backend change. **Checks:** `npm run build --prefix frontend`, docs check. **Not verified:** browser view of the dialog and checkbox.

## 2026-12-16 - Cancel is available while a backup is created

- **Module:** `backend/utils/backupService.js`, `backend/routes/backupRoutes.js`, `frontend/src/api/backupApi.js`, `frontend/src/pages/BackupRecoveryPage.jsx`, `frontend/src/styles/pages/BackupRecovery.css`; docs — `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `CHANGELOG.md`.
- **Summary:** a backup to a remote database (Aiven) can take several minutes. The creating modal now has a **Cancel backup** button (Escape also cancels). The browser aborts the `POST /api/backups` request, the route aborts an `AbortController`, `createBackup` passes the signal to `runCommand`, and the server kills the `mysqldump` process tree and removes its temp `.sql`/`.sql.gz` files. A cancelled request answers 499 with code `backup_cancelled`; the page shows "Backup cancelled." and closes the modal. **Checks:** `node --check` on changed backend files, an already-aborted `createBackup` call rejected in 0 ms with `backup_cancelled`, backup tests 15/15, frontend build. **Not verified:** browser view of the cancel button and a live cancelled dump against Aiven.

## 2026-12-16 - File key removed from the whole backup flow

- **Module:** `backend/utils/backupService.js`, `backend/routes/backupRoutes.js`, `backend/utils/backupScheduleJob.js`, `backend/tests/backupTransfer.test.js`, `frontend/src/api/backupApi.js`, `frontend/src/pages/BackupRecoveryPage.jsx`, `frontend/src/styles/pages/BackupRecovery.css`; docs — `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `SECURITY_RULES.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `CHANGELOG.md`.
- **Summary:** after the cloud backup rework, the operator asked to remove all File Key code. Removed the `/api/backups/file-key` routes, stored `.file-key` record, key encryption/decryption helpers, `/api/backups/file-key` frontend API, File key bar, key dialog, copy/hint controls, key inputs, and key CSS. `POST /api/backups/:id/export` now returns the plain `.sql` dump as `<id>.sql`; `POST /api/backups/import` accepts a plain `.sql` body and rejects old `.hrisbackup` files with a clear message; cloud retrieve takes no key fields and rejects old `.hrisbackup` cloud files. Old `.sql.gz.enc` cloud files still open on the original computer with the internal machine key. `frontend` export downloads `<id>.sql`; restore-from-file accepts `.sql`. Local backups still use the internal `BACKUP_ENCRYPTION_KEY`. **Checks:** `node --check` on changed backend files; `ENV_FILE=.env.test node --test tests/backupTransfer.test.js tests/backupSchedule.test.js` 15/15; `npm run build --prefix frontend`; `node docs/check-docs.mjs`. **Not verified:** browser view of the updated page, live `.sql` export/import, or live Drive retrieve.

## 2026-12-16 - Backup creation fails fast without its key, and a busy modal blocks the page

- **Module:** `backend/utils/backupService.js`, `frontend/src/pages/BackupRecoveryPage.jsx`, `frontend/src/styles/pages/BackupRecovery.css`; docs — `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `CHANGELOG.md`.
- **Summary:** `createBackup` now checks `BACKUP_ENCRYPTION_KEY` before it starts `mysqldump` and removes the temporary `.sql`/`.sql.gz` files in a `finally` block, so a missing key fails in about 1 ms instead of after a slow dump and leaves no raw dump behind. The Backup & Restore page shows a blocking modal (`backup-busy-overlay`, `role="dialog"`, focus and scroll locked) while a backup is created. The Cloud tab shows a notice and button tooltip when the backend has no Google keys instead of a disabled button with no reason, and its subtitle now says cloud backups are plain MySQL dump files. **Checks:** `node --check backend/utils/backupService.js`, missing-key `createBackup` call returned `BACKUP_ENCRYPTION_KEY is not set in the selected env file.` in 1 ms, backup tests 22/22 (`ENV_FILE=.env.test`), `npm run build --prefix frontend`. **Not verified:** no browser view of the modal or the config notice; no live backup creation or Drive connect.

## 2026-12-16 - Cloud backups are plain MySQL dump files (no File key)

- **Module:** `backend/utils/backupService.js`, `backend/utils/backupScheduleJob.js`, `frontend/src/pages/BackupRecoveryPage.jsx`, `backend/tests/backupTransfer.test.js`, `backend/tests/backupSchedule.test.js`; docs — `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `SECURITY_RULES.md`, `PROJECT_KNOWLEDGE.md`, `CHANGELOG.md`.
- **Summary:** the operator chose a direct MySQL dump for Google Drive backups instead of the encrypted File key format. `uploadBackupToCloud` now verifies the local backup checksum, decrypts it to SQL and uploads `<id>.sql`; the File key is not used and the dump is not encrypted, so anyone with the Drive account can read the HR data. `retrieveCloudBackup`/`decodeCloudBackupBuffer` accept plain `.sql`, still decrypt older `.hrisbackup` transfer files (key needed only for those) and old `.sql.gz.enc` files. The automatic backup job uploads without a File key and skips only when Drive is not configured or connected. The page no longer requires a File key for cloud upload, cloud retrieve of `.sql` files needs no key field, and the dialogs warn that the dump is not encrypted. **Checks:** `node --check` on both backend files, `node --test tests/backupTransfer.test.js tests/backupSchedule.test.js` 22/22, `npm run build --prefix frontend`. **Not verified:** no real Google Drive upload/retrieve round trip, no browser view of the new dialog texts.

## 2026-12-16 - Version 1.3.14 built and published (Visual C++ runtime check matches the MySQL MSI)

- **Module:** `installer/scripts/setup-database.ps1`, `installer/scripts/check-install.ps1`, `package.json`, `package-lock.json`, `installer/hris.iss`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Summary:** the 1.3.13 test log (`temp logs/test/install-check (2).txt`, 2026-12-16 14:21) showed `msiexec failed with code 1603`; the MySQL MSI LaunchCondition said `This application requires Visual Studio 2019 x64 Redistributable`. The MSI checks `VS14REDISTX64_64_MAJOR = 14 AND VS14REDISTX64_64_MINOR >= 20` (or the 32-bit view). `Test-VcRuntime` accepted `Installed = 1` or `System32\vcruntime140.dll`/`vcruntime140_1.dll`; the test PC had the DLLs, so setup skipped `vc_redist.x64.exe` and the MSI refused to install. Both scripts now read `Major = 14` and `Minor >= 20` (the DLL fallback is removed), and the MSI failure hint names the registry values and the `vc_redist.x64.exe` path. No `MySQL84` service was registered, so the port and backend errors were symptoms, not a port bug. `check:version` passed; `npm run installer:build` produced `installer/output/DOTr-HRIS-Setup-1.3.14.exe` (287,834,680 bytes, `sha256:54bdaa73…e029`, signed `CN=jjcompany`, ISCC compile 256 s). **Not verified:** no setup was installed; the new check was not run on the test PC.

## 2026-12-16 - Version 1.3.13 built and published (MySQL MSI retry on busy Windows Installer)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, `installer/scripts/setup-database.ps1`; docs — `CHANGELOG.md`, `CURRENT_STATE.md`.
- **Summary:** version **1.3.13** carries the 1618 retry for the MySQL MSI install (entry below). `check:version` passed. `npm run installer:build` produced `installer/output/DOTr-HRIS-Setup-1.3.13.exe` (287,861,600 bytes, `sha256:c4929338…eb3d`, signed `CN=jjcompany`, ISCC compile 246 s). **Not verified:** the setup was not installed and the retry was not run against a busy Windows Installer on the test PC.

## 2026-12-16 - MySQL MSI install waits for a busy Windows Installer (code 1618)

- **Module:** `installer/scripts/setup-database.ps1`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Summary:** the 1.3.11 test logs (`temp logs/test/install-check.txt`, 2026-12-16 13:23) showed `msiexec failed with code 1618`, then no `MySQL*` service, `ECONNREFUSED 127.0.0.1:3306`, and `HRIS-Backend` Paused. Code 1618 is `ERROR_INSTALL_ALREADY_RUNNING`: another MSI install (Windows Update, TrustedInstaller, another installer) held Windows Installer. The old code called `msiexec` once and stopped. `setup-database.ps1` now retries the MySQL MSI up to 24 times with 20 s between attempts while the code is 1618, logs each attempt to `setup-database.log`, and names any running `msiexec.exe` processes plus the `TrustedInstaller`/`wuauserv` services. If 1618 persists, the error says Windows Installer stayed busy and asks for a restart; the pending-restart hint is no longer shown for 1618.
- **Checks:** PowerShell parser OK on `setup-database.ps1`. **Not run:** no setup was installed and the retry was not exercised against a busy Windows Installer on the test PC; this fix is not in the 1.3.12 build.

## 2026-12-16 - Version 1.3.12: setup trusts the publisher certificate automatically

- **Module:** `installer/hris.iss`, `installer/sign-artifacts.js`, `installer/certs-public/dotr-hris-codesign.cer` (new, public cert only); docs — `CHANGELOG.md`, `CURRENT_STATE.md`.
- **Summary:** setup exes were signed with the self-signed `CN=jjcompany` certificate, but Windows showed `Unknown publisher` because the certificate was not trusted on the PC. Setup now ships the public certificate, adds it to the machine's Trusted Root and Trusted Publishers stores with `certutil.exe`, and removes it on uninstall. The build fails when the signing key does not match the shipped public certificate. The first UAC prompt still shows `Unknown publisher`, because Windows shows it before setup runs; later prompts and the app exe show `jjcompany`.
- **Checks:** `npm run installer:build` and `check:version` (see `CURRENT_STATE.md`). **Not run:** no setup installed on the test PC.

## 2026-12-16 - Database login checks and repair use the backend driver, not mysql.exe

- **Module:** `installer/scripts/db-tool.js` (new), `installer/scripts/check-install.ps1`, `installer/scripts/install-service.ps1`, `installer/scripts/setup-database.ps1`, `installer/hris.iss`; docs — `CHANGELOG.md`, `CURRENT_STATE.md`.
- **Summary:** the 1.3.10 test logs showed `check-install.ps1` still picked `C:\xampp\mysql\bin\mysql.exe` (MariaDB client) and failed with `Plugin caching_sha2_password could not be loaded`. The test PC has a running `MySQL84` service but no MySQL 8 `mysql.exe`, so the probe could not work and the repair never ran. The login probes, account setup/reset, and schema bootstrap for an existing MySQL service now run through `db-tool.js` on the backend's own `mysql2` driver, started by `DOTr HRIS.exe` with `ELECTRON_RUN_AS_NODE=1`. Passwords pass through environment variables only. `setup-app-user` creates/updates the app account for both `'localhost'` and `'127.0.0.1'` and verifies the new login before writing `db-settings.json` and `.env`. `hris.iss` now ships `scripts\*.js`. The bundled MySQL 8.4 install path still uses the freshly installed `mysql.exe`.
- **Checks:** PowerShell parser OK on all three scripts; `node --check` OK on `db-tool.js`; `probe` against local `hris_test` returned `{"ok":true}`. **Not run:** no setup installed; the test PC was not retested.

## 2026-12-16 - Login probes use a MySQL 8+ client with its plugin folder, and repair the app account password

- **Module:** `installer/scripts/install-service.ps1`, `installer/scripts/check-install.ps1`, `installer/scripts/setup-database.ps1`; docs — `CHANGELOG.md`, `CURRENT_STATE.md`.
- **Summary:** the 1.3.9 test screenshot showed the login probe failed with `ERROR 1045 (28000): Plugin caching_sha2_password could not be loaded ... Library path is 'caching_sha2_password.dll'`, and then reported both the `.env` account and the `db-settings.json` account as wrong. That error comes from an old MySQL 5.7 or MariaDB client, not from a wrong password. All three scripts now pick a MySQL 8+ client first (`mysql.exe --version` reports `Ver 8.` or `9.`), prefer one whose `lib\plugin` folder exists, pass `--plugin-dir=<exe base>\lib\plugin` to every `mysql.exe` call, and log the chosen client and plugin folder. When a login still fails with a plugin load error, `check-install.ps1` reports it as a client tool problem, not as a wrong password. When the login fails on credentials, both scripts now repair it: first they copy the working application account from `db-settings.json` into `.env`; if that account does not log in either, they use the saved root login to set a new 24-character password on the application account (rights on the `hris` database only), verify the new login, and write `db-settings.json` and `.env`.
- **Checks:** `Parser::ParseFile` OK on all three scripts; the local `mysql.exe` reports `Ver 8.0.46`, which matches the version test. **Not run:** no setup installed and the repair path was not run against a real MySQL account on the test PC.

## 2026-12-16 - Login probes find mysql.exe in custom MySQL folders and always report

- **Module:** `installer/scripts/install-service.ps1`, `installer/scripts/check-install.ps1`; docs — `CHANGELOG.md`.
- **Summary:** the 1.3.8 test logs showed the new login check was skipped with no message, because `mysql.exe` was only searched in the standard folders, `db-settings.json`, and PATH. Both scripts now use the wider search from `setup-database.ps1`: the MySQL registry record, the `MySQL*` service binary folder, `Program Files` subfolders, and common zip-install folders on every drive. The service step now logs the tested user, database, host, and client path, then logs whether the login works. When `mysql.exe` is still not found, the service log and the check report say so instead of staying silent.
- **Checks:** both scripts parse with the PowerShell parser. **Not checked:** running the scripts on the test PC or a machine with MySQL in a custom folder.

## 2026-12-16 - Build signs the app and setup exe with the self-signed jjcompany certificate

- **Module:** `installer/sign-artifacts.js` (new), `package.json`; docs — `CHANGELOG.md`.
- **Summary:** `npm run installer:build` now runs `node installer/sign-artifacts.js app` before ISCC and `node installer/sign-artifacts.js setup` after it. The script uses `signtool.exe` from the Windows SDK and the untracked `installer/certs/dotr-hris-codesign.pfx` + `pfx-password.txt`, fails when those files or signtool are missing, and checks that the signature names `CN=jjcompany`. The `.pfx`, its password, and the public `.cer` stay untracked (ignored by `.gitignore`). On office PCs the public `.cer` must be installed in Trusted Root and Trusted Publishers before Windows shows the publisher as trusted.
- **Checks:** `node installer/sign-artifacts.js app` signed the 1.3.7 app exe and the signature reports `CN=jjcompany` (status NotTrusted on this PC until the certificate is trusted). **Not checked:** a signed setup installed on another PC.

## 2026-12-16 - Service step verifies the .env database login and check-install reports login failures

- **Module:** `installer/scripts/install-service.ps1`, `installer/scripts/check-install.ps1`; docs — `CHANGELOG.md`.
- **Summary:** The 1.3.7 test log (`temp logs/test/install-check.txt`, 2026-12-16 09:16) still showed `Access denied for user 'hris'@'localhost'` while MySQL84 was running. A local run of the fixed `init-config.ps1` with a copied config folder confirmed that it does rewrite `DB_PASSWORD` from `db-settings.json`, so the cause is a login the two files do not share on that machine. `check-install.ps1` now tests the actual login with `mysql.exe` using the `.env` user and password and prints the MySQL message; it also says whether the account in `db-settings.json` logs in, which separates a stale `.env` from a wrong account password. `install-service.ps1` performs the same probe before registering the service: when `.env` fails but the `db-settings.json` application account logs in, it rewrites `DB_USER`/`DB_PASSWORD` in `.env` from there. When neither logs in it writes a warning naming `setup-database.log` instead of starting a service that will sit Paused.
- **Checks:** `Parser::ParseFile` OK on the four installer scripts; the fixed `init-config.ps1` was run against a copied config folder and rewrote `DB_PASSWORD` as expected. **Not run:** no setup installed; the new login probes and the `.env` rewrite were not run against a real MySQL account.

## 2026-12-16 - Setup shows live progress during the long database, config, service and check steps

- **Module:** `installer/hris.iss`; docs — `CHANGELOG.md`.
- **Summary:** The three long setup steps (database prepare, config generation, backend service start) and the installation check ran as hidden `[Run]` entries with a fixed status line, and the database step can take many minutes, so setup looked frozen. They now run from Pascal script through `RunSetupStep`: the step runs hidden in the background, the status line shows the elapsed seconds and the words `Setup is not frozen; please wait.`, and the window repaints every second. Each step has a timeout (database 30 min, service/check 10 min, config 5 min); on timeout setup logs it and shows a message pointing to `setup-database.log` and the logs folder. The Launch entry stays in `[Run]`. The check now reports its exit code in the setup log.
- **Checks:** the `[Code]` section compiles with ISCC against a minimal setup script (2.3 s). **Not run:** no setup was installed; the live status text and timeout message were not seen in the wizard.

## 2026-12-16 - Repair install updates the saved database password in .env

- **Module:** `installer/scripts/init-config.ps1`; docs — `CHANGELOG.md`, `CURRENT_STATE.md`, `TODO.md`.
- **Summary:** The 1.3.6 test log (`temp logs/test/install-check.txt`, 2026-12-16 08:48) showed MySQL84 running and reachable, but `HRIS-Backend` Paused with `auto-migration failed; aborting startup: Access denied for user 'hris'@'localhost'`. `setup-database.ps1` gave the `hris` account a new password on the repaired install and wrote it to `db-settings.json`, but `init-config.ps1` only rewrote `DB_USER`/`DB_PASSWORD` in an existing `.env` when the user name changed. Because the name was still `hris`, the old password stayed and the backend could not log in. The repair condition now also checks the password against `db-settings.json` (`AppPassword`) and rewrites both values when either differs.
- **Checks:** `Parser::ParseFile` OK on `init-config.ps1`. **Not run:** no setup installed and the repair path was not run on a machine with an existing `.env`.

## 2026-12-16 - Interrupted fresh install reuses the existing MySQL data directory

- **Module:** `installer/scripts/setup-database.ps1`; docs — `CHANGELOG.md`, `TODO.md`.
- **Summary:** The clean-machine test log (`temp logs/test/install-check.txt`, 2026-12-16 08:11) stopped with `Refusing to overwrite the existing MySQL data directory 'C:\ProgramData\HRIS\MySQL\Data' because no MySQL service is registered.` An earlier setup run had created the data directory but left no `MySQL84` service behind, and every retry hit the same refusal. The fresh-install path now registers `MySQL84` on the existing data directory, starts it, and logs in with an empty root password (an interrupted `--initialize-insecure` run) or the password in `db-settings.json` / `.env`. A blank root password is replaced with a new one, `db-settings.json` is written before the schema steps, and `init-config.ps1` then sets the application account from it. If no password opens the directory, the service is removed again and setup stops with a message that keeps the data in place and says to rename or delete the folder only if it is not needed.
- **Checks:** `Parser::ParseFile` OK on `setup-database.ps1`. **Not run:** no setup installed and the recovery branch was not exercised on a machine with an existing data directory.

## 2026-12-15 - Automatic daily backups with optional Google Drive upload and retention

- **Module:** backend `utils/backupScheduleJob.js` (new), `utils/backupService.js`, `utils/driveService.js`, `routes/backupRoutes.js`, `server.js`, `tests/backupSchedule.test.js` (new); frontend `pages/BackupRecoveryPage.jsx`, `api/backupApi.js`, `styles/pages/BackupRecovery.css`; docs — `CHANGELOG.md`, `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`, `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `DATABASE_GUIDE.md`, `ARCHITECTURE.md`.
- **Summary:** Added a server-side daily backup schedule with admin settings on Backup & Restore (**Automatic backups** panel): enable/disable, time in Philippine time, **Also upload each automatic backup to Google Drive**, local/cloud retention counts (0 = keep all), and last run status. Settings and last run are stored in `BACKUP_DIR/.backup-schedule` (local JSON next to `.file-key`, outside the SQL dump, so restoring an old backup cannot reset the schedule); no schema change. `utils/backupScheduleJob.js` checks every minute, runs at the set time once per day, catches up a missed day once, and marks automatic local manifests `auto: true` (shown as **Auto** in the table). Cloud upload reuses the saved Backup File key through `uploadBackupToCloud` (portable `HRISBK2` with hint); if the key or Drive connection is missing, the local backup still runs and the skip is recorded as `partial`. Retention removes only old automatic backups (local `manifest.auto`, Drive `appProperties.hrisAutoBackup`), never manual ones. Endpoints: `GET`/`PUT /api/backups/schedule`.
- **Checks:** `node --check` on the touched backend files; `node --test backend/tests/backupSchedule.test.js backend/tests/backupTransfer.test.js` 20/20; `npm run build --prefix frontend`; docs check. **Not run:** no live schedule API round trip, no real scheduled backup or Google Drive upload, no browser check of the new panel, no rebuilt installer.
- **DB/breaking changes:** no schema change. Manual backups remain `auto` absent; Drive auto uploads add `appProperties.hrisAutoBackup = 'true'` and list requests now read `appProperties`. Schedule file `.backup-schedule` lives in `BACKUP_DIR`.

## 2026-12-15 - One saved Backup File key per computer with optional hint

- **Module:** backend `utils/backupService.js`, `utils/driveService.js`, `routes/backupRoutes.js`, `tests/backupTransfer.test.js`; frontend `pages/BackupRecoveryPage.jsx`, `api/backupApi.js`, `styles/pages/BackupRecovery.css`; docs — `CHANGELOG.md`, `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`, `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `SECURITY_RULES.md`.
- **Summary:** Replaced the per-upload/per-export File key prompt with one **Backup File key** saved per computer. The page has a key bar with **Set File key** / **Change File key**; the setup dialog shows the key, has a **Copy** button, an optional **Hint** (checked so it cannot contain the key), and requires the user to confirm the key was saved. Export and Google Drive upload use the saved key automatically and force setup first if no key is saved. On a new computer, import or cloud retrieve asks for the key once, remembers it after success, and shows the uploader's hint (Drive file description / `HRISBK2` header). The backend stores the key encrypted with `BACKUP_ENCRYPTION_KEY` in `BACKUP_DIR/.file-key`, never in Drive, a backup, or the SQL dump. Existing `HRISBK1` files and old machine-key cloud files still open as before. APIs: `GET`/`PUT /api/backups/file-key`; export takes no body; cloud upload takes `{ id }`; retrieve takes optional `{ fileKey, hint }`.
- **Checks:** `node --check` on the three backend files, `node --test tests/backupTransfer.test.js` 12/12, `npm run build --prefix frontend`, docs check. **Not run:** no browser check of the new key UI, no real Google Drive round trip, no rebuild of the installer.
- **DB/breaking changes:** none in the schema. API change: `POST /api/backups/:id/export` and `POST /api/backups/cloud/upload` no longer read a File key from the body; the frontend and backend must ship together. New transfer files use magic `HRISBK2` (optional plaintext hint); `HRISBK1` files remain readable with the same key.

## 2026-12-15 - Renamed "Passphrase" to "File key" across backup dialogs

- **Module:** frontend `pages/BackupRecoveryPage.jsx`, `api/backupApi.js`; backend `utils/backupService.js`, `routes/backupRoutes.js`, `tests/backupTransfer.test.js`; docs — `CHANGELOG.md`, `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`, `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `SECURITY_RULES.md`.
- **Summary:** The user-facing word **File key** is now **File key** everywhere: dialog labels (**File key**, **Repeat file key**), validation and error messages, the restore tip, and backend errors. The request field is now `fileKey` and the import header is `x-backup-file-key`; internal variable and function names are renamed to match (`transferFileKey`, `assertTransferFileKey`, `TRANSFER_MIN_FILE_KEY`).
- **Checks:** `node --check utils/backupService.js routes/backupRoutes.js`, `node --test tests/backupTransfer.test.js`, `npm run build --prefix frontend`, docs check. **Not run:** no browser check and no rebuilt setup.
- **DB/breaking changes:** API request field `file key` replaced by `fileKey` and header `x-backup-file key` replaced by `x-backup-file-key` (frontend and backend ship together; backup files themselves are unchanged).

## 2026-12-15 - Styled transfer file picker on Restore from file

- **Module:** frontend `pages/BackupRecoveryPage.jsx`, `styles/pages/BackupRecovery.css`; docs — `CHANGELOG.md`, `FRONTEND_GUIDE.md`.
- **Summary:** The **Restore from file** dialog used the browser's default file input. It now uses an app-styled **Choose file** button with a file icon and shows the selected file name (or "No file chosen"); the native input stays in the DOM for keyboard and screen-reader use. The password fields in these dialogs are already labeled **File key** / **Repeat file key**, so no wording change was needed.
- **Checks:** `npm run build --prefix frontend` passed. **Not run:** no browser check of the dialog.
- **DB/breaking changes:** none.

## 2026-12-15 - Removed the one-time Restore prompt; added a restore tip on Backup & Restore

- **Module:** frontend `layout/mainlayout.jsx`, `pages/BackupRecoveryPage.jsx`, `api/backupApi.js`, `styles/pages/BackupRecovery.css`, removed `components/ui/RestorePromptDialog.jsx`; backend `routes/backupRoutes.js`; docs — `CHANGELOG.md`, `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`, `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `DATABASE_GUIDE.md`.
- **Summary:** The first registered account is already an admin and can open Settings → Backup & Restore directly, so the one-time **Restore saved data?** prompt was removed with its API helpers and the `GET /api/backups/first-run` / `POST /api/backups/first-run/dismiss` routes. The `app_state` table and its migration stay in the schema. The Backup & Restore page now shows a short tip: use **Restore from file** with a transfer file and file key, or connect Google Drive and retrieve a backup; restoring replaces current data and signs the user out.
- **Checks:** `node --check routes/backupRoutes.js`; `npm run build --prefix frontend`; docs check. **Not run:** no browser check of the new tip, no rebuild/install.
- **DB/breaking changes:** none; unused `first-run` endpoints removed.

## 2026-12-15 - First-run Restore prompt showed over the Application Lock and its restore button did nothing

- **Module:** frontend `components/ui/RestorePromptDialog.jsx`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Summary:** After a fresh install and first sign-in, the one-time **Restore saved data?** prompt was portaled to `document.body`, so it appeared above the Application Lock setup screen. Clicking **Restore from backup** called `navigate('/settings/backup-recovery')`, but `SecurityPasscodeGate` blocks in-app navigation while locked, so the dialog closed, the navigation was cancelled, and the user only saw the Application Lock screen. The prompt now opens only when the gate status is `unlocked` (after the passcode is created and confirmed). Locking again closes it; unlocking brings it back until a choice is saved.
- **Checks:** `npm run build --prefix frontend` passed. **Not run:** no browser click-through of the fresh-install prompt over the gate, and no rebuilt setup.
- **DB/breaking changes:** none.

## 2026-12-15 - Restore failed with `spawn mysqldump ENOENT` when MySQL tools were not found

- **Module:** backend `utils/backupService.js` (`resolveMysqlBin`, `createBackup`, `restoreLocalBackup`); installer `scripts/setup-database.ps1`, `scripts/init-config.ps1`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Summary:** Restore on another laptop failed at the safety-backup step with `Could not create a safety backup before restore: spawn mysqldump ENOENT`; only cloud retrieve worked because it does not call a MySQL tool. `createBackup` used `process.env.MYSQLDUMP_PATH || 'mysqldump'` and restore used a guessed `mysql.exe`, so an empty or stale `MYSQLDUMP_PATH` in the installed `.env` broke every local restore. The backend now resolves `mysqldump` and `mysql` itself: the recorded path if it exists, the MySQL bin folder in `db-settings.json` next to the env file, `PATH`, and the usual MySQL install folders. A missing tool now gives a clear error instead of `spawn ... ENOENT`. `setup-database.ps1` records `MysqlBin` in `db-settings.json`; `init-config.ps1` finds `mysqldump.exe` with the broader search on fresh installs and repairs an empty or stale `MYSQLDUMP_PATH` on upgrade.
- **Checks:** `node --check utils/backupService.js`; `node --test tests/backupTransfer.test.js` 9/9; both edited PowerShell scripts parse; `resolveMysqlBin('mysqldump')` and `resolveMysqlBin('mysql')` found the local MySQL 8.0 binaries with `MYSQLDUMP_PATH` set to a missing path. **Not run:** no restore against a database, no real reinstall on the affected laptop, and no rebuilt setup.
- **DB/breaking changes:** none.

## 2026-12-15 - Cloud retrieve saved a transfer file that local restore could not decrypt

- **Module:** backend `utils/backupService.js` (`retrieveCloudBackup`, `decryptBackupBuffer`), `tests/backupTransfer.test.js`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Summary:** A Google Drive backup retrieved on another laptop failed on restore with `Backup decryption failed`. `retrieveCloudBackup` downloaded and validated the `HRISBK1` transfer file but then saved those bytes as the local backup `.sql.gz.enc`; the local restore path calls `decryptBackupBuffer`, which expects the machine-key format, so it failed on every computer. Retrieve now passes the decoded SQL to `writeLocalBackup`, which re-encrypts it with the local machine key like any other local backup. The `decryptBackupBuffer` error now tells the user when a file is damaged or was copied from another computer and points to **Save transfer file** / **Restore from file** with the file key.
- **Checks:** `node --test tests/backupTransfer.test.js` 9/9 (new test retrieves a transfer file, reads the saved local file and decrypts it with `decryptBackupBuffer`); `node --check utils/backupService.js`. **Not run:** no real Google Drive round trip, no restore on a second laptop, and no rebuilt setup.
- **DB/breaking changes:** none. Backups already retrieved with 1.3.3 are still stored as `HRISBK1` bytes and cannot be restored; retrieve them again after this fix.

## 2026-12-15 - Cloud backups also move between computers; fresh-install restore access hardened

- **Module:** backend `utils/backupService.js`, `utils/driveService.js`, `routes/backupRoutes.js`, `middleware/auth.js`, `tests/backupTransfer.test.js`; frontend `api/backupApi.js`, `pages/BackupRecoveryPage.jsx`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `SECURITY_RULES.md`.
- **Summary:** Local backup transfer files already used a file key, but Google Drive uploads stored the machine-key `.sql.gz.enc`, so retrieving them on another computer failed. Cloud upload now re-encrypts the dump as a file key-locked `.hrisbackup` transfer file (`HRISBK1`), and retrieve asks for that file key. Old machine-key cloud files are still readable on the computer that made them and show a clear message elsewhere. Any restore (local list, file import) now redirects to sign-in because the dump replaces users and sessions, and the confirmation says the account from the backup is the one to use. A fresh installation whose first account was created before the first-account admin claim (role `user`, no active admin, empty `personnel`) now becomes admin on sign-in or `/auth/me`, so the admin-only restore prompt and settings page are reachable.
- **Checks:** `node --test tests/backupTransfer.test.js` 8/8; `node --check` on the touched backend files; `npm run build --prefix frontend` OK. **Not run:** no real Google Drive round trip, no browser check of the new file key dialogs, no restore against a database, and no login test against a fresh database.
- **DB/breaking changes:** none. Cloud upload/retrieve requests now require `{ fileKey }`; cloud uploads use `.hrisbackup` names (old `.sql.gz.enc` files remain listed and retrievable on their original machine).

## 2026-12-15 - A backup can move to another computer as a file key-protected transfer file

- **Module:** backend `utils/backupService.js`, `routes/backupRoutes.js`, `tests/backupTransfer.test.js` (new); frontend `api/backupApi.js`, `pages/BackupRecoveryPage.jsx`, `components/ui/RestorePromptDialog.jsx`, `styles/pages/BackupRecovery.css`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `SECURITY_RULES.md`.
- **Summary:** A new installation could not use an old backup. Local backups are encrypted with `BACKUP_ENCRYPTION_KEY`, which is generated per machine, and the page had no way to add a file from another computer. The Backup & Restore page now has **Restore from file** in the header and **Save transfer file** on each local backup. A transfer file is the same SQL dump encrypted with a key derived from an administrator-chosen file key (scrypt + AES-256-GCM, magic `HRISBK1`), so it opens on any install. Import saves the file as a normal local backup and then restores it through the existing path (destructive confirmation, safety backup, checksum). After a restore the page returns to sign-in because the dump carries its own users and sessions. The first-run prompt no longer dismisses on an outside click or Escape, so a stray click cannot hide the restore option.
- **Checks:** `node --test tests/backupTransfer.test.js` 5/5 (round trip, wrong file key, short file key, wrong magic, truncated file); `node --check` on the service and routes; `vite build` OK. **Not run:** no export/import round trip through the API, no browser check of the dialogs, and no restore against a database.
- **DB/breaking changes:** none. New admin-only endpoints `POST /api/backups/:id/export` and `POST /api/backups/import` (raw `application/octet-stream`, 512 MB limit).

## 2026-12-15 - Desktop Google sign-in shows the result message again

- **Module:** `desktop/main.js` (`auth:google-open` → `maybeFinish`).
- **Summary:** The 1.3.1 reinstall test on the laptop (`temp logs/test/backend.log`) showed Google sign-in returning `302 /?google=already_logged_in` and the user landing back on the login page with no message. The auth window received the callback URL, but `maybeFinish` only called `mainWindow.reload()`, so the main window kept its old URL and the `google=` status (banner, error reason, and the "Sign out other device & sign in with Google" recovery action) was lost. `maybeFinish` now loads the full redirect URL into the main window when it has the same origin as the app (falling back to a reload otherwise) and runs only once per auth window. **Not verified:** the desktop window was not run; only `node --check desktop/main.js` passed.
- **DB/breaking changes:** none. The setup check itself passed (`install-check.txt`: PASS) and the backend was healthy; the trace also shows a second Google account (id 438) with an old active session from 11:51, which is what triggered `already_logged_in`.

## 2026-12-15 - Settings Auto Fill has separate Service Record and Leave Record signatories

- **Module:** backend `migrations/migrate_export_settings_leave_record.js` (new), `utils/exportSettings.js`, `controllers/exportSettingsController.js`; frontend `pages/SettingsAutoFill.jsx`, `utils/exportDefaults.js`, `utils/leaveRecordExport.js`, `tests/leaveRecordExport.test.mjs`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `DATABASE_GUIDE.md`, `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `README.md`.
- **Summary:** Settings → Auto Fill used to hold one signatory pair shared by the Service Record and Leave Record exports. It now has three sections — **Service Record**, **Leave Record**, **Certificates** — and six values: `leaveRecordSignatoryName` / `leaveRecordSignatoryPosition` were added next to the existing pair. `utils/leaveRecordExport.js` reads the new Leave Record pair; the Service Record form and certificates are unchanged. The migration adds the two `export_settings` columns (idempotent, checked in `information_schema`) and copies any existing saved Service Record pair into them once, so the Leave Record keeps printing the same name until an admin changes it. The `leaveRecordExport.test.mjs` default-name assertion now expects the shipped Auto Fill default (`AIRA TERRESSA V. BATAC`) instead of the old hardcoded `VERLYN MAY K. DISPO` (that test was already failing before this change).
- **Checks:** `node --check` on the migration, util and controller; `eslint` on the three frontend files; `vite build` OK; `node --test` on `leaveRecordExport`, `serviceRecordForm`, `exportDetails` — 34/34 pass; migration run twice on `hris_test` (`ENV_FILE=.env.test`) added the columns once and skipped on the second run. **Not run:** no save/load round trip through the API, no browser check of the Settings page, no live `hris` migration (auto-migrate applies it at backend start).
- **DB/breaking changes:** additive columns `export_settings.leave_record_signatory_name` and `leave_record_signatory_position` via `migrate_export_settings_leave_record.js` (auto-migrated at backend start). `PUT /api/settings/export-defaults` now accepts the two new keys; old payloads without them still save.

## 2026-12-15 - The first Google account on an empty database becomes admin

- **Module:** `backend/middleware/auth.js` (`createUserFromGoogle`).
- **Summary:** A 1.3.0 test on a fresh install signed in with Google and the new account always got role `user` (line `VALUES (..., 'user', 'active', 1, ...)`), unlike a first email registration which has the first-run bootstrap claim. So the restore prompt (admin-only) never appeared and Backup & Restore was unreachable. `createUserFromGoogle` now runs the same conditional claim after insert: `UPDATE users SET role = 'admin' WHERE id = ? AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM users WHERE status = 'active' AND id <> ?) other_active)`. Once any other active account exists the UPDATE changes nothing; a fresh Google account on an existing installation stays `user`. The existing account created before this fix stays `user` until it is promoted by SQL or `scripts/promoteAdmin.js`.
- **Checks:** `node --check backend/middleware/auth.js`. **Not run:** no Google sign-in or database test; not built into a setup.
- **DB/breaking changes:** none.

## 2026-12-15 - One-time restore prompt on a new installation

- **Module:** backend `routes/backupRoutes.js`, `migrations/migrate_app_state.js`; frontend `components/ui/RestorePromptDialog.jsx`, `layout/mainlayout.jsx`, `api/backupApi.js`; docs — `DATABASE_GUIDE.md`, `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** After a fresh install the first administrator gets a one-time dialog on app start: **Start fresh** or **Restore from backup**. Restore opens Settings → Backup & Restore (local files, Google Drive connect/retrieve); Start fresh writes `app_state.restore_prompt_dismissed` so the prompt does not return. The prompt shows only while `personnel` is empty and the flag is unset, so it stops on its own after a restore and never shows for non-admins (`GET /api/backups/first-run`, `POST /api/backups/first-run/dismiss`, admin-only).
- **Checks:** `node --check` on `backupRoutes.js` and the migration; `eslint` on the three frontend files; `vite build` OK. **Not run:** the endpoints and dialog were not exercised against a database or in a browser.
- **DB/breaking changes:** new table `app_state` (migration `migrate_app_state.js`, applied by auto-migrate at backend start).

## 2026-12-15 - A pending restart no longer blocks the MySQL install

- **Module:** `installer/scripts/setup-database.ps1`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** On the 1.2.1 test the leftover `MySQL80` service was removed, then setup stopped at its preflight because Windows reported a pending restart. That flag is often stale, so it is now a `NOTE:` line in `setup-database.log` listing the signals (`CBS`, `Windows Update`, `PendingFileRenameOperations`) and the MSI install still runs. If `msiexec` then fails, the error hint names the pending restart. The `msiserver` and free-space checks still block.
- **Checks:** `Parser::ParseFile` OK on `setup-database.ps1`. **Not run:** no setup installed; the install path after the note is unverified on a machine.
- **DB/breaking changes:** none.

## 2026-12-15 - A leftover MySQL service no longer blocks setup, and NSSM stderr no longer kills the service step

- **Module:** `installer/scripts/setup-database.ps1`, `installer/scripts/install-service.ps1`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Summary:** A 1.2.0 test on the laptop that produced the earlier logs showed the preflight working, then two more failures. The laptop's MySQL had been uninstalled by hand; the `MySQL80` service stayed registered with a path to a deleted binary, so it could not start and the setup kept exiting 2 without falling through to the bundled MySQL84. `setup-database.ps1` now deletes a `MySQL*` service whose recorded binary is missing (after logging it) and continues with the fresh-install path; a service with a real binary is untouched. `install-service.ps1` called `nssm start` with `2>&1` under `$ErrorActionPreference='Stop'`, so nssm's `Unexpected status SERVICE_START_PENDING in response to START control` line on stderr became a terminating error and the script exited 1 before waiting. Every nssm call now goes through `Invoke-Nssm` (preference relaxed, exit code returned); the wait loop stops on `Paused` and reports the NSSM throttle plus the backend error tail, and points at `setup-database.log` when no MySQL service is running. `setup-database.ps1` also searches common zip-install folders on all fixed drives and logs the service binary path when `mysql.exe` is missing.
- **Checks:** Parser::ParseFile OK on `install-service.ps1`, `setup-database.ps1`, `check-install.ps1`. **Not run:** the setup was not installed; the orphan-service removal and the nssm fixes are unverified on a machine.
- **DB/breaking changes:** none.

## 2026-12-15 - A broken backend install now names its cause instead of crashing silently

- **Module:** `backend/server.js`, `installer/scripts/install-service.ps1`, `installer/scripts/setup-database.ps1`, `installer/scripts/check-install.ps1`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** Logs from an installed device (`C:\ProgramData\HRIS\Logs\backend-err.log`, `install-service.log`, `install-check.txt`) showed three separate dead ends with no usable message. (1) A missing or half-written env file killed the backend at module load (`Error: SESSION_SECRET is required...` thrown from `routes/accountRoutes.js`) or, with empty `DB_*` keys, produced only MySQL's `Access denied for user ''@'localhost'`. `server.js` now preflights the env file before any other module loads and exits 1 with one line that names the file and the missing key. (2) `install-service.ps1` threw `Env file not found` when the config step had not written `.env`, leaving the machine with no service; it now generates the file with `init-config.ps1` first, and logs the keys that still have no value. (3) `setup-database.ps1` gave up silently (`exit 0`) when an existing `MySQL*` service had no locatable `mysql.exe` or rejected the stored password, and it wrote `db-settings.json` *before* testing the login — which is how `.env` ended up with an empty `DB_PASSWORD`. It now prefers a running service, starts a stopped one, finds the client through `Program Files\MySQL\*`, the `MySQL AB` registry key, the service binary path and `PATH`, writes `db-settings.json` only after a login succeeds, and exits 2 with a log line when the existing server cannot be used. `check-install.ps1` reports an empty `DB_PASSWORD` as a failure when `DB_USER` is not `root`. The health-check timeout message also said 90 s for a 180 s wait.
- **Checks:** `node --check backend/server.js`; three preflight runs with `ENV_FILE` pointing at a missing file, a file without `SESSION_SECRET`, and a file with the placeholder value — each printed the named message and exited 1. All four installer scripts parse (`Parser::ParseFile`). **Not run:** no setup was built or installed, so the new `setup-database.ps1` discovery order, service start and exit-2 path were never exercised on a machine, and the Windows service was not started.
- **DB/breaking changes:** none. On the failing device the remaining work is manual: `MySQL80` is stopped and cannot start, so that service must be repaired or removed before setup can provision its own `MySQL84`.

## 2026-12-14 - Settings pages share one defined layout

- **Module:** `frontend/src/components/settings/SettingsBlocks.jsx` (new), `frontend/src/pages/SettingsPage.jsx`, `SettingsAbout.jsx`, `SettingsSecurity.jsx`, `SettingsConfiguration.jsx`, `SettingsRetirement.jsx`, `SettingsAutoFill.jsx`, `SettingsLeaveEntitlements.jsx`, `SettingsComingSoon.jsx`, `BackupRecoveryPage.jsx`, `frontend/src/components/account/AccountSecurity.jsx`, `frontend/src/components/account/DisplaySettings.jsx`, `frontend/src/styles/pages/Settings.css` (rewritten), `frontend/src/styles/components/DisplaySettings.css`, `frontend/src/styles/components/SecurityPasscode.css`, `frontend/src/styles/pages/BackupRecovery.css`; docs — `CHANGELOG.md`, `FRONTEND_GUIDE.md`.
- **Summary:** Every Settings category was built from ad-hoc divs: a page title with no description, grey in-line blocks instead of cards, three different ways to show an error and a save bar that only some pages had. `SettingsBlocks.jsx` now exports the shared parts — `SettingsPageHeader` (icon, title, one-line description, optional action), `SettingsSection` (icon + title + description header, body, optional footer, `flush` variant), `SettingsField`, `SettingsNotice` (info/success/warning/error) and `SettingsSaveBar`. Each category renders header → section cards → one save bar, so the same thing sits in the same place everywhere. Saved values are read-only definition lists (`.settings-detail-list`), editable values use a two-column field grid or a labelled row list, and the toggle, pills and status text are single shared styles. The category navigation gained grouped labels, an accent bar on the active item, `aria-current="page"`, a sticky position on wide screens and a horizontal, scrollable strip with hidden group labels under 900 px. `AccountSecurity` now renders only its rows; the card around them comes from the page, so the login-credentials block matches the other sections. No API, route or behaviour changed — only markup, wording and CSS.
- **Checks:** `npm run build --prefix frontend` succeeds. `npx eslint` on the touched files reports 2 errors, both pre-existing `react-hooks/set-state-in-effect` findings in the unchanged `loadBackups`/`load` effects of `BackupRecoveryPage.jsx` and `SettingsConfiguration.jsx`. **Not run:** no browser session (the pages need a signed-in backend and live database), so the new layout was not viewed on screen; narrow widths and the two themes are unverified visually.
- **DB/breaking changes:** none. One old CSS block was kept on purpose: `.profile-step-*`/`.profile-otp-*` styles used by the Change Password dialog inside `AccountSecurity` live in `Settings.css`, so removing that file's contents would have broken the dialog.

## 2026-12-14 - Google Drive backup asks to reconnect instead of showing "invalid_grant"

- **Module:** `backend/utils/driveService.js`, `backend/routes/backupRoutes.js`, `frontend/src/api/backupApi.js`, `frontend/src/pages/BackupRecoveryPage.jsx`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** Opening Settings → Backup & Restore → Cloud backups showed a toast reading only `invalid_grant` and kept the panel on "connected". Google answers `invalid_grant` when the stored refresh token is gone — the usual cause is an OAuth consent screen left in **Testing**, where Google expires refresh tokens after 7 days; a changed password or a removed grant does the same. The token can never work again, so `driveService.getAccessToken` now recognises the error, deletes the stored token, writes the disconnect flag (so `isConnected()`/`/cloud/status` answer false) and throws `google_reconnect_required` with the message "Google Drive access expired or was revoked. Connect Google Drive again." A Drive call that answers 401 is treated the same way. `backupRoutes.js` sends that error as **409** with `{ error, code }` instead of a 500, and the page keeps `code` from `backupApi.readError`, switches the panel back to not connected and shows the reason once — so the Connect Google Drive button appears again.
- **Checks:** a temporary copy of `driveService.js` with a stubbed `google-auth-library` that throws `invalid_grant` was run: `isConnected()` was true before, the thrown error carries `code: google_reconnect_required` / `status: 409`, the token file was removed, the disconnect flag written and `isConnected()` was false afterwards. `node --check` on both backend files; `npm run build --prefix frontend` passes; `npx eslint` reports the one pre-existing `react-hooks/set-state-in-effect` finding in `BackupRecoveryPage.jsx` (the mount effect, unchanged). **Not run:** a real Google grant against the live Drive account, so the page behaviour after the 409 was not seen in a browser.
- **DB/breaking changes:** none. A revoked grant now disconnects itself instead of retrying forever.

## 2026-12-14 - Second gap pass: retry flow, preflight and permission messages

- **Module:** `installer/scripts/set-db-settings.ps1`, `installer/scripts/setup-database.ps1`, `installer/scripts/check-install.ps1`, `installer/hris.iss`; docs — `CHANGELOG.md`.
- **Summary:** Five more gaps that only show on a device with nothing installed. (1) `set-db-settings.ps1` (the wizard's "MySQL database" page) **replaced** `db-settings.json`, so on any machine where that page appears — every upgrade, and the retry after a failed first install — it silently dropped `Installed`/`AppUser`/`AppPassword` and sent the application back to root; it now merges into the existing file. (2) `setup-database.ps1` checks three conditions before the MSI that all end in the same `1603`: a pending Windows restart, a disabled Windows Installer service (`msiserver`) and less than 2 GB free on the drive holding MySQL. Each is named in `setup-database.log` (and therefore in the tail `install-check.txt` prints) instead of a bare exit code. (3) The Visual C++ test accepted `vcruntime140.dll` alone, which is the older 2015 runtime; it now needs the registry marker or **both** `vcruntime140.dll` and `vcruntime140_1.dll`. (4) `check-install.ps1` told a standard user "Configuration missing — re-run the setup file" because `C:\ProgramData\HRIS\config` is restricted to SYSTEM and Administrators; it now says the folder cannot be read and to run the check as administrator. (5) `hris.iss` sets `MinVersion=10.0.17763`, so setup refuses Windows older than 10 1809, which neither MySQL 8.4 nor the Electron runtime supports.
- **Checks:** all five scripts parse (`Parser::ParseFile`); the free-space, drive-letter, pending-restart and `msiserver` probes were run on this machine (`C`, 44.6 GB free, no pending restart, `msiserver` Manual). `check-install.ps1` still runs cleanly against the repo layout. `ISCC` compiled the setup (304 s). **Not run:** the merge path, the preflight failure branches and the permission message all need a machine in the matching state, so none was seen.
- **DB/breaking changes:** none.

## 2026-12-14 - Install flow audited for a clean machine

- **Module:** `installer/scripts/setup-database.ps1`, `installer/scripts/init-config.ps1`, `installer/scripts/install-service.ps1`, `installer/scripts/check-install.ps1`, `installer/hris.iss`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`, `TODO.md`.
- **Summary:** A pass over the whole setup order (`setup-database` → `init-config` → `install-service` → launch → check) for a machine with nothing installed found six gaps. (1) The fresh-MySQL branch wrote `db-settings.json` only at the very end, so any later failure (schema import, user creation) left a MySQL84 server whose root password was known to nobody and no way to repair it; the file is now written as soon as the root password is verified. (2) On a retry, `init-config.ps1` only replaced `DB_USER`/`DB_PASSWORD` when the old value was non-empty, so an `.env` left with empty values by a failed first attempt kept them; an empty value now counts as wrong. (3) The schema import now passes `--default-character-set=utf8mb4`. (4) `install-service.ps1` waited 45 s for the service to reach Running and 90 s for health; the backend applies pending migrations before it listens, so a fresh or slow VM could exceed both — now 150 s and 180 s. (5) `check-install.ps1` reported `StartPending (expected Running)` immediately; it now waits up to 120 s for a starting service to settle before failing. (6) `hris.iss` launched the app even when the check had just failed; the launch entry now has `Check: InstallCheckPassed`, so a broken install no longer opens on a dead backend.
- **Checks:** all four scripts parse (`Parser::ParseFile`). `check-install.ps1` was run again against the repo layout (report to a temp folder) with no runtime error. `ISCC` compiled the setup after the changes: `installer/output/DOTr-HRIS-Setup-1.1.9.exe` (262 s). **Not run:** the fresh MySQL branch, the retry path and the longer waits all need a machine without MySQL — none of this was exercised end to end.
- **DB/breaking changes:** none.

## 2026-12-14 - Setup installs the Visual C++ runtime MySQL needs before the database step

- **Module:** `installer/hris.iss`, `installer/scripts/setup-database.ps1`, `installer/scripts/check-install.ps1`, `installer/tools/vc_redist.x64.exe` (new, tracked), `.gitignore`; docs — `DEPLOYMENT_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CHANGELOG.md`.
- **Summary:** The clean-VM failure (`msiexec ... 1603`, then `HRIS-Backend` in StartPending) came from the MySQL MSI, and the most common cause on a machine with no MySQL is a missing Microsoft Visual C++ 2015-2022 x64 runtime. The setup now ships `vc_redist.x64.exe` (Microsoft-signed 14.44.35211, from `https://aka.ms/vs/17/release/vc_redist.x64.exe`) to `{app}\tools` and `setup-database.ps1` installs it before the MySQL MSI whenever the runtime is not registered. Exit codes `0`, `1638` (a newer version is already present) and `3010` are all accepted, the result goes to `setup-database.log`, the marker key is re-checked for up to 20 s, and a runtime that still is not registered stops the database step with one sentence naming the fix. The runtime test now also accepts `System32\vcruntime140.dll` / `vcruntime140_1.dll`, because some machines carry the DLLs without the marker key. The MSI failure message gained the installer path, so the documented by-hand install is one click away, and `check-install.ps1` reports a missing runtime plus the MSI path inside `install-check.txt` (one screenshot of the report is enough on a locked VM). `hris.iss` refuses to compile when the redistributable is missing, the same way it already treats `nssm.exe`; `.gitignore` keeps the 25 MB file tracked.
- **Checks:** both PowerShell scripts parse (`Parser::ParseFile`). `Install-VcRuntime` was run on this machine through a temp `{app}\tools` layout: it found the existing runtime, ran the redistributable (`exit code 1638`), wrote that to `setup-database.log` and returned no error; the re-check loop and the missing-file branch were exercised only where the runtime was already present. `ISCC` compiles `installer/hris.iss` (exit 0, temp output folder, `installer/output/` untouched). `check-install.ps1` was run against the repo layout (report written to a temp folder) and reported normally. **Not run:** a machine without the runtime, so the `exit 0` install path and the fix itself are unproven until the clean VM is tested (TODO #1); no setup was installed end to end.
- **DB/breaking changes:** none. The installer grows by ~25 MB.

## 2026-12-14 - A failed MySQL MSI now reports its own reason

- **Module:** `installer/scripts/setup-database.ps1`; docs — `CHANGELOG.md`.
- **Summary:** A clean machine aborted the database step with `msiexec failed with code 1603. See C:\ProgramData\HRIS\config\mysql-install.log`, and the multi-megabyte log cannot be read (or copied) on a locked-down VM. The script now reads `mysql-install.log` after a failed install, finds the last `Return value 3.` marker (or the first `Error NNNN` line when the marker is absent) and puts the 12 lines above it into the thrown message, so `setup-database.log` — and the tail of it that `install-check.txt` already prints — shows the cause. It also checks the registry for the Microsoft Visual C++ 2015-2022 x64 runtime (`Installed = 1`) and adds the hint "Install vc_redist.x64.exe, then run setup again" when it is missing, because MySQL 8.4 fails with 1603 on a machine without it.
- **Checks:** `Parser::ParseFile` reports no errors for `setup-database.ps1`. **Not run:** a real failing MSI, so the quoted lines and the runtime check are unproven on a machine without MySQL (TODO #1 — needs a clean VM).
- **DB/breaking changes:** none.

## 2026-12-14 - Install check no longer gives two opposite answers about the database

- **Module:** `installer/scripts/check-install.ps1`; docs — `CHANGELOG.md`.
- **Summary:** When nothing answered on the database port, the report printed `[WARN] No MySQL* Windows service is registered, but something answers on localhost:3306` right after `[FAIL] No database server answers at localhost:3306`. The port test result was never stored, so the service-list branch assumed a server was listening. The result now goes into `$dbReachable`, and the service-less case reports `nothing answers ... The MySQL server is not installed on this machine.` Only the wording changed; pass/fail counts and exit codes are the same.
- **Checks:** `Parser::ParseFile` on `check-install.ps1` reports no errors. **Not run:** a full check on a machine with no MySQL service (needs a second machine).
- **DB/breaking changes:** none.

## 2026-12-14 - Configuration is locked down, versioned and visible (TODO items 10-13)

- **Module:** `installer/scripts/init-config.ps1`, `installer/config/.env.template`, `backend/app.js`, `backend/routes/adminRoutes.js`, `frontend/src/pages/SettingsConfiguration.jsx` (new), `frontend/src/pages/SettingsPage.jsx`, `frontend/src/routes/index.jsx`, `frontend/src/api/adminApi.js`, `frontend/src/styles/pages/Settings.css`; docs — `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `SECURITY_RULES.md`, `DEPLOYMENT_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `TODO.md`.
- **Summary (TODO item 10):** `init-config.ps1` now applies an explicit ACL to `C:\ProgramData\HRIS\config` and to `.env`, `db-settings.json`, `app-secrets.json` and `config-version.json`: inherited entries are removed and only `SYSTEM` (the `HRIS-Backend` account) and `Administrators` keep full control. SIDs are used, not group names, because group names are localised. Files are locked first and the folder last, because protecting a folder makes its children recompute their inherited entries at once and the elevated setup would otherwise lose access to the files it is still writing. A failure is written to `Logs\init-config.log` instead of aborting the install.
- **Summary (TODO item 11):** `init-config.ps1` writes `config-version.json` (format version, app version, timestamp, what the run did, keys it added and keys that still need a value) next to `.env` on both a fresh install and an upgrade. `$ConfigVersion` is bumped when the shape of `.env` changes, not when a key is merely appended. The template gains `APP_VERSION=`, and `init-config.ps1` rewrites it on every run from the installed executable's version, so the value describes the build actually on disk.
- **Summary (TODO item 12):** `GET /api/health` still returns `ok` and `database` (the desktop shell and both installer scripts poll it) and now also returns `version`, `environment` and `database.schema` (latest `schema_migrations` row, or `tracked: false`). It never returns a path, a user name or a secret.
- **Summary (TODO item 13):** new admin-only `GET /api/admin/configuration` and `POST /api/admin/configuration/test-database`, plus Settings → System → Configuration (`SettingsConfiguration.jsx`) showing build, uptime, backend port, env-file path, database host/port/name/user, connection state, last migration, configuration marker and `HRIS-Backend` service state. The password is never read, so it cannot leak, and the page is read-only: changing a value still means editing the file on the server and restarting the service. A "restart the service" button was deliberately left out — the backend cannot usefully restart itself while answering the request, and the installer's **Check installation** entry already repairs the service. `sc query` is called with a fixed service name.
- **Checks:** all seven installer scripts parse (`Parser::ParseFile`). `init-config.ps1` was run against temp layouts: a fresh one wrote `.env`, `config-version.json` (`lastRun: fresh`) and an ACL of exactly `SYSTEM` + `Administrators` with inheritance blocked; an upgrade over an existing `.env` kept the sentinel `SESSION_SECRET`, appended the missing template keys, recorded `lastRun: upgrade`, and the marker listed the added and pending keys. Version normalisation was checked on `1.1.8.0` → `1.1.8` and `1.10.0` unchanged. `node --check` on `backend/app.js` and `backend/routes/adminRoutes.js`; `npm run build --prefix frontend` succeeds. **Not run:** the endpoints against a live backend with an admin session, so the page was never opened in a browser; no packaged install was built, so the ACL on a real `ProgramData\HRIS` and the service still starting under the new ACL are unverified.
- **DB/breaking changes:** none. `.env` gains an optional `APP_VERSION` key; a new marker file appears in the config folder; a non-elevated local Windows account can no longer read the config folder (intended — it holds the database password and both secrets).

## 2026-12-14 - Reference lookups reach upgrades; the app no longer runs as MySQL root

- **Module:** `backend/migrations/migrate_reference_lookups.js` (new), `backend/migrations/data/referenceLookups.js` (new), `backend/utils/backupService.js`, `installer/scripts/setup-database.ps1`, `installer/scripts/init-config.ps1`; docs — `DATABASE_GUIDE.md`, `DEPLOYMENT_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `TODO.md`.
- **Summary (TODO item 8):** `seed.sql` is imported only into a new database, so a lookup row added in a release never reached an upgraded install. The new migration applies the four code lists the app depends on (area types, contract employment types, employment statuses, position levels) from one data file: it inserts a missing row by primary key and updates the display columns of an existing one, never deletes, and never touches office-owned tables (offices, positions, plantilla items, places of assignment, area codes, PPAs, eligibilities) — those hold real office data and are not release content. Add a new lookup row to both the data file and `seed.sql`.
- **Summary (TODO item 7):** `setup-database.ps1` now creates `hris`@`localhost`, grants rights on `hris.*` only, verifies the login with a `SELECT 1`, and records the account in `db-settings.json` as `AppUser`/`AppPassword` (root stays in `User`/`Password`, because setup still needs it). `init-config.ps1` writes those into `DB_USER`/`DB_PASSWORD` on a fresh install and corrects them on an upgrade, while keeping an existing account that still works. If the account cannot be created, the install keeps root and logs the reason. `backupService.js` now passes `--no-tablespaces` to `mysqldump`: MySQL 8 otherwise demands the `PROCESS` privilege, which the dedicated account does not have, and every backup would fail after the switch.
- **Checks:** `node --check` on the migration, the data file and `backupService.js`; all installer scripts parse. The migration ran twice against the disposable `hris_test` (`ENV_FILE=.env.test`): first run `17 added`, second run `17 unchanged`, and after a deliberate rename on the test copy it reported `1 updated` and restored the name. `init-config.ps1` was run on three temp layouts — fresh, upgrade from `DB_USER=root`, and upgrade already on `hris` — and wrote `DB_PORT=3307`, `DB_USER=hris` and the recorded password in all three. **Not run:** creation of the MySQL account itself (it would add a user to the live local server), so the least-privilege path is unproven end to end; a real setup and the backup/restore path were not executed either.
- **DB/breaking changes:** a new table-less migration file (idempotent, no schema change) and a new MySQL account on machines where setup can log in as root. Existing `.env` files get `DB_USER`/`DB_PASSWORD` rewritten only when `DB_HOST` is local and the recorded account differs.

## 2026-12-14 - Setup wizard asks for the MySQL port and root password

- **Module:** `installer/hris.iss` (new "MySQL database" page), `installer/scripts/set-db-settings.ps1` (new); docs — `DEPLOYMENT_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** When setup finds an existing `MySQL*` service it reuses that server, but it could not know the root password, so a wrong or empty one only surfaced later as "access denied" in `backend-log` / `install-check`. Setup now shows one page after "Select Destination Location" with the MySQL **port** (prefilled with the port read from the service) and the **root password** (masked, plus a "the root account has no password" checkbox). Clicking Next runs `set-db-settings.ps1` hidden: it finds `mysql.exe`, runs `SELECT 1` against that port as root, and on success writes `C:\ProgramData\HRIS\config\db-settings.json`, which `setup-database.ps1` and `init-config.ps1` already read for `DB_PORT`/`DB_PASSWORD`. A rejected login shows the reason and keeps the operator on the page, so nothing is installed against a server it cannot use. An empty password field keeps the value a previous setup saved. The password travels to the script in a temporary file, so quotes or `&` in it cannot break the command line. The page is skipped in silent installs and on machines without a MySQL service (setup installs MySQL84 there on 3306 with a generated random password), and the host and database name stay fixed (`localhost`, `hris`).
- **Checks:** `set-db-settings.ps1` was run on this machine: detect returned `PORT=3306`/`SERVICE=MySQL80`; a wrong password returned exit 1 with `STATUS=auth_failed` and wrote no settings; a password containing `"` and `&` passed through the file reached the server and still only produced the clean "did not accept" message. `ISCC` compiles `installer/hris.iss` (exit 0, output to a temp folder so `installer/output/` is untouched). **Not run:** a real setup, so the page itself was not clicked through and the success path (correct root password) was not exercised — this machine has no known root password to test with.
- **DB/breaking changes:** none. Schema, API and backend code are unchanged. On a silent or unattended install the previous behaviour is kept.

## 2026-12-14 - Installer fix: the MySQL port was hardcoded to 3306

- **Module:** `installer/scripts/setup-database.ps1`, `installer/scripts/check-install.ps1`, `installer/scripts/init-config.ps1`; docs — `DEPLOYMENT_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** When a `MySQL*` service already existed, `setup-database.ps1` wrote `Port = 3306` into `db-settings.json` (and `init-config.ps1` copied it into `DB_PORT`) without asking the server which port it uses. On a machine whose MySQL listens on another port, the backend could never connect, and every later check said "No database server answers at localhost:3306" while `HRIS-Backend` stayed `StartPending`. The existing-service branch now detects the real port (from the service's `--defaults-file`/`my.ini`, then the recorded value, then 3306–3309), verifies it with a `SELECT 1` login, falls back to the first port that accepts a TCP connection, and uses it for every `mysql.exe` call (`--protocol=TCP --host=127.0.0.1 --port=N`). `check-install.ps1` falls back to the port in `db-settings.json` when `.env` has no `DB_PORT`, and warns when `.env` disagrees with `db-settings.json` or when MySQL answers on another nearby port, naming the value to set. On an upgrade, `init-config.ps1` corrects a local `DB_PORT` that disagrees with the recorded port (a remote `DB_HOST` is never touched).
- **Checks:** all three scripts parse under PowerShell 5.1. `Get-MySqlServicePort` returned 3306 for the local `MySQL80` service, matching its `my.ini`. `check-install.ps1` ran against a temp config with `DB_PORT=3399` and nothing listening: the report holds the `[FAIL]`, the "MySQL answers on 127.0.0.1:3306" hint, and (with `db-settings.json` at 3307) the port-mismatch warning. `init-config.ps1` ran over an existing `.env` with `DB_PORT=3306` and `db-settings.json` at 3307 and rewrote the line to `DB_PORT=3307`, keeping the other values. **Not run:** a real setup (it would install MySQL/a service on this machine), so adoption of a second MySQL instance on a custom port is still unproven.
- **DB/breaking changes:** none. Schema, API and runtime are unchanged; existing installs keep their `.env` unless its `DB_PORT` disagrees with the recorded port on a local host.

## 2026-12-14 - Version 1.1.8 built (first setup with both installer fixes)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, build output `installer/output/`.
- **Summary:** The patch count moves from 1.1.7 to **1.1.8** in both places (`version` and `#define AppVersion`), so the new setup does not overwrite the published 1.1.7 artifact. `installer/output/DOTr-HRIS-Setup-1.1.8.exe` is the first build that carries the two fixes from today: `init-config.ps1` now writes `.env` on a fresh install (no more "Env file not found" from `install-service.ps1`), and the setup ships `config\.env.bundle` as `.env.template`, so `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URIS` and the four `EMAIL_*` keys reach `C:\ProgramData\HRIS\config\.env` without a hand edit. `setup-database.ps1` also accepts msiexec `3010`/`1641` and waits up to 120 s for `mysqld.exe`.
- **Checks:** `npm run check:version` passes (1.1.8). `npm run installer:build` exited 0: `vite build`, `electron-builder --dir`, ISCC `Successful compile (268.7 sec)`; the setup reports `ProductVersion 1.1.8` and is 253 MiB. `installer/config/.env.bundle` was regenerated during the build: the seven shared keys are non-empty, and `DB_PORT`/`DB_NAME` are still `__PLACEHOLDER__` values that `init-config.ps1` fills per machine. **Not run:** the new setup is not installed, so whether a clean VM ends with a working `.env` and a running `HRIS-Backend` is still unproven; the MySQL failure from the 1.1.7 run is still unexplained.
- **DB/breaking changes:** none in code or schema. A 1.1.x install upgrades in place to 1.1.8. Tag `v1.1.8` (annotated, on `backend`) is pushed and GitHub release `DOTr HRIS 1.1.8` is published as Latest with the exe attached — the release asset digest `sha256:e6d52ca9…bfd2a` matches the local file (264,602,080 bytes), so the in-app updater verifies and offers 1.1.8. The 1.1.7 release is kept. The setup carries the Google client secret and the mail app password (see `SECURITY_RULES.md`), so the build machine must hold them; rotate them when a build leaves the office.

## 2026-12-14 - Installer ships the fixed Google/SMTP settings in its env template

- **Module:** `installer/build-env-template.js` (new), `installer/hris.iss`, `package.json` (`installer:build`), `installer/scripts/init-config.ps1`, `installer/scripts/check-install.ps1`, `.gitignore`; docs — `DEPLOYMENT_GUIDE.md`, `SECURITY_RULES.md`, `PROJECT_KNOWLEDGE.md`, `TODO.md`.
- **Summary:** A new device had to be configured by hand: the tracked `installer/config/.env.template` holds only placeholders and empty keys, so the install wrote `GOOGLE_CLIENT_ID=` / `GOOGLE_CLIENT_SECRET=` empty (Google sign-in answered `not_configured`) and had no `EMAIL_*` keys at all. The build now runs `installer/build-env-template.js`, which copies a fixed whitelist (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URIS`, `EMAIL_HOST/PORT/USER/APP_PASSWORD`, `NOTIFICATION_EMAIL_RECIPIENTS`) from an untracked source — `installer/config/.env.fixed` first, then `backend/.env.local` — into the gitignored `installer/config/.env.bundle`, and the setup ships that bundle as `{app}\config\.env.template`. Machine-specific values (`DB_*`, `PORT`, `SESSION_SECRET`, `BACKUP_ENCRYPTION_KEY`) are never bundled; `init-config.ps1` still generates them per machine. On an upgrade, a key that exists in `.env` but is **empty** now takes the bundled value (a set value is never overwritten), so existing installs get the settings without a hand edit. `check-install.ps1` warns when the Google client id/secret are empty. `hris.iss` refuses to compile without the bundle.
- **Checks:** `node --check` passes; the script ran against this repo and bundled 7 keys (only `NOTIFICATION_EMAIL_RECIPIENTS` is empty in `backend/.env.local`), values never printed. `init-config.ps1` generated a fresh `.env` from the real bundle with `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `EMAIL_USER`, `EMAIL_APP_PASSWORD`, `SESSION_SECRET`, `DB_HOST` and `LOG_FILE` all set; on a synthetic template it filled only the empty `PORT` and `GOOGLE_CLIENT_ID`, kept the existing `DB_PASSWORD`, appended the missing `EMAIL_USER`, and a second run changed nothing. All installer scripts parse. **Not run:** `ISCC`/`installer:build` (it would overwrite the published 1.1.7 setup) and a real install.
- **DB/breaking changes:** none in schema or API. The setup now carries credentials, so the build machine must hold them; see `SECURITY_RULES.md` § Environment variables.

## 2026-12-14 - Installer fix: a fresh install wrote no `.env`, so it had no backend

- **Module:** `installer/scripts/init-config.ps1`, `installer/scripts/setup-database.ps1`, `installer/scripts/check-install.ps1`; docs — `DEPLOYMENT_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `TODO.md`.
- **Summary:** A clean machine finished setup with no `C:\ProgramData\HRIS\config\.env`, so `install-service.ps1` threw "Env file not found" and the machine had no `HRIS-Backend` service — the frontend then had nothing to talk to. Cause: `init-config.ps1` wrote the placeholder values with `Join-Path $LogsDir 'backend.log' -replace '\\','\\\\'`, which PowerShell binds as a `Join-Path` parameter and rejects (`A parameter cannot be found that matches parameter name 'replace'`); the script died before `Set-Content` wrote `.env`. That line only runs when a **new** `.env` is generated, which is why upgrades were fine and fresh installs were not. The path values are now built in their own variables and written as plain Windows paths (one backslash per separator, as the live `.env` already had) instead of four. `setup-database.ps1` also treats msiexec `3010`/`1641` (success, restart requested) as success instead of aborting the database step, and polls up to 120 s for `mysqld.exe` after the MSI instead of failing on the first look (msiexec can return before the Windows Installer service finishes copying). `check-install.ps1` now appends the tail of `config\setup-database.log` to the report when nothing answers on the database port.
- **Checks:** All five installer scripts parse under PowerShell 5.1. `init-config.ps1` was run the way setup calls it (no `-NoProfile`) into a temp layout: before the fix it exited 1 with the `-replace` error and wrote no `.env`; after the fix it exits 0 and writes `BACKUP_DIR`, `LOG_FILE`, `MYSQLDUMP_PATH` as `C:\...` paths. The existing-`.env` (upgrade) branch still exits 0 and keeps every value. `check-install.ps1` was run with `DB_PORT=3399` (nothing listening): the report holds the `[FAIL]` line plus the `setup-database.log` tail. **Not run:** the fresh-MySQL branch (it installs a second server on this machine) and a real setup run — so whether the MySQL step itself now completes on a clean VM is still unproven.
- **DB/breaking changes:** none. No schema, API or runtime change; existing installs are unaffected (their `.env` is kept).

## 2026-12-13 - Version 1.1.7 built (patch release)

- **Module:** `package.json`, `package-lock.json`, `installer/hris.iss`, build output `installer/output/`.
- **Summary:** The patch count moves from 1.1.6 to **1.1.7** in both places (`version` and `#define AppVersion`). The setup bundle packs everything committed since 1.1.6: the History Logs folding and summary cards, the Admin user card look, the Archive/Trash Bin quiet refetch and Delete labels, the employee and COS/JO table scrollbar, gutter and row-number fixes, the shared row-select tick animation, the Add-form tooltip z-index fix, the crash-page text and the COS/JO select-crash fix. Output: `installer/output/DOTr-HRIS-Setup-1.1.7.exe`. The 1.1.6 setup is left in `installer/output/` untouched.
- **Checks:** `npm run check:version` passes (1.1.7). `npm run installer:build` succeeded (frontend `vite build`, `electron-builder --dir`, ISCC compile, exit 0). The new setup was not installed or launched.
- **DB/breaking changes:** none in code or schema. A 1.1.x install upgrades in place to 1.1.7 (the setup only refuses to run over a newer installed version). GitHub: commit `4ba34455` and tag `v1.1.7` are pushed to `backend`, and release `DOTr HRIS 1.1.7` is published with `DOTr-HRIS-Setup-1.1.7.exe` attached (264,603,864 bytes, `sha256:76ec76bd…15d5`, matching the local file). It is the Latest tag, so `updates:check` now offers 1.1.7. The 1.1.6 release is kept.

## 2026-12-13 - User Management: no container surface behind the cards and toolbar

- **Module:** `frontend/src/styles/pages/AdminUsers.css`.
- **Summary:** The white wrapper around the whole page is gone. The four summary cards and the search/filter row now sit straight on the page wash, like the Dashboard. The filter row lost its grey band and its bottom line, and the error banner lost its side margin. The table keeps its own white card, with rounded top corners on the header row and rounded bottom corners on the last row.
- **Checks:** The frontend `vite build` passes. Not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-13 - History and Admin summary cards match the Dashboard cards

- **Module:** `frontend/src/styles/pages/History.css`, `frontend/src/styles/pages/AdminUsers.css`.
- **Summary:** The four History Logs metric cards and the four Admin user cards now use the Dashboard statistic card look: white surface, 14px radius, 1px border, soft card shadow, a 4px tone bar across the top, a 40px solid-tone icon tile with a white glyph and a small shadow, the label on the left in 12px muted text, and the figure on the right in 1.45rem semibold. Tones follow the Dashboard palette: blue, purple, green and orange on History; blue, green, red and purple on Admin. The cards keep one row, and the label wraps instead of truncating.
- **Checks:** The frontend `vite build` passes. Not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-13 - Employee tables: reserved scrollbar gutter no longer leaves a white notch

- **Module:** `frontend/src/styles/pages/Employees.css`, `frontend/src/styles/components/ContractServiceTable.css`.
- **Summary:** With `scrollbar-gutter: stable`, a short table kept a 12px empty gutter beside the rows, and it showed as a white notch under the full-width header. The wrappers now paint that right strip in the track colour (`--bg-tertiary`) down the full height instead of the header height only, so a non-scrolling table shows the same soft gutter as a scrolling one.
- **Checks:** The frontend `vite build` passes. Not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-13 - Employee tables: action column keeps its inset without a scrollbar

- **Module:** `frontend/src/styles/global.css`.
- **Summary:** The employee and contract table wrappers now use `scrollbar-gutter: stable`. A table with too few rows to scroll used to lose the 12px scrollbar width, so the right-aligned Restore / Delete pair sat 12px closer to the card edge than on a scrolling table. The width is now reserved in both cases, so the action pair keeps one inset on every page, including the Plantilla employee table on Archive and Trash Bin.
- **Checks:** The frontend `vite build` passes. Not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-13 - Archive and Trash Bin: Delete button now carries a label

- **Module:** `frontend/src/components/employees/EmployeeRow.jsx`, `frontend/src/components/contracts/ContractofServiceTable.jsx`, `frontend/src/styles/pages/Archive.css`, `frontend/src/styles/components/ContractServiceTable.css`.
- **Summary:** The icon-only trash button next to Restore is now a red pill with the word "Delete", matching the Restore pill: 30px height, 12px side padding, 7px icon gap, 20px radius, 12px semibold text. The employee and contract tables on both pages use the same box, and each action column grew from 150/170/190px to 200px so the pair still fits on one line. The tooltip still says "Delete forever" in the Trash Bin and "Move to Trash" in Archive; the visible label is the same in both.
- **Checks:** ESLint passes on both components, the frontend `vite build` passes, and no test uses the old icon-only selectors. The pages were not opened in a browser.
- **DB/breaking changes:** none.

## 2026-12-13 - History Logs: entries fold by date, newest date open

- **Module:** `frontend/src/pages/History.jsx`, `frontend/src/styles/pages/History.css`.
- **Summary:** The fold unit is now the date group, not the single record. Each date header is a button with a chevron, `aria-expanded` and `aria-controls`; the entries of a date show only while that date is open. The newest shown date (by event time, whatever the sort order) opens by itself and every older date stays collapsed. Opening a date collapses the other one, and clicking the open date closes it. A tab, sub-tab, search, severity, sort, filter chip or Clean Up change returns to the default. A record's own details still open and close on their own. `groupByDate` now returns a Manila day key for each group; "Today" and its full date never split.
- **Checks:** ESLint passes on the page, the frontend `vite build` passes, and no test refers to the old group markup. The page was not opened in a browser.
- **DB/breaking changes:** none.

## 2026-12-13 - History Logs: one open record, newest first

- **Module:** `frontend/src/pages/History.jsx`.
- **Summary:** The entry list now works as a single-open accordion. The page keeps the open record instead of each entry keeping its own flag. The newest shown entry (by event time, whatever the sort order) opens by itself, so a page load or a Refresh shows one open record and all older records collapsed. Opening another record collapses the previous one, and clicking the open record closes it. A tab, sub-tab, search, severity, sort or filter-chip change returns to the default: newest open, rest collapsed.
- **Checks:** ESLint passes on the page and the frontend `vite build` passes. The page was not opened in a browser.
- **DB/breaking changes:** none.

## 2026-12-13 - Archive and Trash Bin: empty lists also keep their table when sorting

- **Module:** `frontend/src/pages/Archive.jsx`, `frontend/src/pages/TrashBin.jsx`.
- **Summary:** The earlier quiet refetch keyed on "rows are on screen", so a list with no rows (empty tab, or a search with no match) fell back to the loader on every sort or filter click: the table was replaced by the page loader and then came back as the empty state. Each list now keeps a `*.LoadedRef` that turns true after the first successful answer, and that ref decides the quiet mode. The first load still shows the loader; every later sort, search, filter and refresh keeps the table, empty or not.
- **Checks:** ESLint passes on both files and the frontend `vite build` passes. The pages were not opened in a browser.
- **DB/breaking changes:** none.

## 2026-12-13 - Archive and Trash Bin: no loading flash when sorting, searching or filtering

- **Module:** `frontend/src/pages/Archive.jsx`, `frontend/src/pages/TrashBin.jsx`.
- **Summary:** Changing the sort, the search text or a filter on these two pages started a refetch with the loading flag on, so the table body swapped to "Loading employees..." and back on every click. The Employee page avoids this by refetching in a quiet mode. Both pages now do the same: each list loader takes a `quiet` option that skips the loading flag, and the effects that refetch after a query change pass `quiet` when rows are already on screen (tracked by a small row-count ref updated in its own effect). The first load, an empty list and the error state still use the normal loader, and "Load more" is unchanged. Hover/focus transitions were not changed.
- **Checks:** ESLint passes on both files and the frontend `vite build` passes. The pages were not opened in a browser.
- **DB/breaking changes:** none.

## 2026-12-13 - Add forms: validation tooltip no longer hidden behind the Sex toggle

- **Module:** `frontend/src/styles/components/Addform.css`, `frontend/src/styles/components/DatePicker.css`, `frontend/src/styles/components/ContractServiceAddForm.css`, `frontend/src/styles/components/SexRadio.css`.
- **Summary:** A field's error tooltip opens upward into the field above it. The Sex toggle paints its floating label at `z-index: 30` and its icon circle at `15`, while every `.field-error-tooltip` used `z-index: 5`, so the sex control covered the red message (seen on the Date of Birth tooltip under Sex in the Add Employee form). All four tooltip rules now use `z-index: 40`, so the message draws above the neighbouring field.
- **Checks:** CSS-only change; the form was not opened in a browser.
- **DB/breaking changes:** none.

## 2026-12-13 - Row-select checkbox: one short tick animation, no jumpy pop

- **Module:** `frontend/src/styles/components/EmployeeCheckbox.css` (shared `.employee-checkbox`), `frontend/src/styles/components/ContractServiceTable.css`, `frontend/src/styles/components/ServiceRecordTable.css` (`.service-row-checkbox`).
- **Summary:** Covers every circle-select control in the app: the Plantilla Employee list, the COS/JO list, the export employee picker and the Service Record table. Ticking a row made the 16px circle and the tick pop at the same time with an overshoot (`scale(0.8 → 1.1 → 1)`), and the circle also transitioned `box-shadow` and `transform`, so every frame painted the area around the circle. The circle now transitions colour only (`background-color` / `border-color`, 120ms ease-out). The tick runs one 140ms ease-out animation (`employee-checkbox-tick-in`) on `opacity` and `transform: scale(0.6 → 1)` only, so the browser composes it on the GPU with no layout or paint work. Both icons are centred with `inset: 0` + flex, so the tick's scale cannot shift it; the COS/JO copy of the checkbox and the old `employee-checkbox-pop` keyframes are gone (the COS file had a second checkbox block that overrode the shared one). The Service Record table's own copy (`service-checkbox-pop`) got the same change with a local `service-checkbox-tick-in` keyframe, because its stylesheet does not load `EmployeeCheckbox.css`. `prefers-reduced-motion: reduce` turns the animations off in all three files.
- **Checks:** frontend `vite build` passes and `tests/employeeTableLayout.test.mjs` passes (3/3); the animation was not watched in a browser.
- **DB/breaking changes:** none.

## 2026-12-13 - COS/JO page: page and table spacing matched to the Plantilla Employee page

- **Module:** `frontend/src/styles/pages/ContractofService.css`, `frontend/src/styles/components/ContractServiceTable.css`.
- **Summary:** The Plantilla Employee page uses `padding: 5px 10px` on its page shell and no bottom padding under the table (`padding-bottom: 0`), so the table sits closer to the window edge. The COS/JO page now matches: `.contract-service-page-shell` uses `padding: 5px 10px` (was `10px 15px`) and `.contract-service-table-wrapper` uses `margin-bottom: 0` (was `6px`). The inner content padding (`5px 0`) was already the same on both pages.
- **Checks:** read the rule changes only; the pages were not opened in a browser.
- **DB/breaking changes:** none.

## 2026-12-13 - Employee and COS/JO tables: pill scrollbar, no arrow buttons, track starts below the header

- **Module:** `frontend/src/styles/global.css` (shared rules), `frontend/src/styles/pages/Employees.css` and `frontend/src/styles/components/ContractServiceTable.css` (header height per table).
- **Summary:** The vertical scrollbar of both table wrappers had step arrow buttons at the ends and its track ran the full height of the box, so the thumb could sit beside the sticky header row. The scrollbars are now 12px wide with the arrow buttons hidden, one rounded pill thumb (2px inset, `--scrollbar-thumb-hover` — one step darker than the app-wide thumb — and `#64748b` on hover) and a soft track (`--bg-tertiary`, the same tone as the table header) so the bar does not look empty. The track has a top margin equal to the table's header height (`--table-scrollbar-top`, 36px; 33px on screens 600px wide or less), so the thumb starts and ends inside the body area only, below the header. The scrollbar also took 12px of width, so the sticky header stopped short of the card's right edge and left a white notch in the rounded corner. The wrappers now paint that 13px strip in the header colour (`--bg-tertiary`) behind the transparent track, so the header looks full width. The strip is 1px taller than the header, and the track has square corners and no side or bottom margin, so the bar fills its whole column from the header's bottom edge to the card's bottom without a white seam. The app's global `* { scrollbar-color: … }` rule made Chromium switch to its native bar (with arrows) and ignore the `::-webkit-scrollbar` rules, so these two wrappers reset `scrollbar-width` / `scrollbar-color` to `auto`. Firefox keeps `scrollbar-width: thin` and the theme thumb color; it has no track-offset property, so the offset applies to Chromium only.
- **Checks:** CSS-only change. Screenshot of a test page that loads the three edited stylesheets with both table markups: thumb starts below the header, no arrow buttons. The real pages were not opened; existing layout tests (`tests/employeeTableLayout.test.mjs`, `tests/contractHistoryLayout.test.mjs`) pass.
- **DB/breaking changes:** none.

## 2026-12-13 - COS/JO and Plantilla Employee lists: row number keeps its gap at row 100+, header checkbox aligned

- **Module:** `frontend/src/styles/components/ContractServiceTable.css`, `frontend/src/styles/pages/Employees.css`.
- **Summary:** The row number was pinned at a fixed offset inside the 60px select column. Three-digit numbers (100+) ran past the column edge and sat against the name text, and smaller numbers left an uneven gap. The select column now left-aligns its header and rows: the header checkbox and every row checkbox start at the same 11px offset (6px on screens 600px wide or less), with a 6px gap before the row number. The header circle therefore sits directly above the row circles, and 1- to 4-digit numbers keep the same spacing in every row. The checkbox wrapper stays `position: relative`, so the absolute check icon still centres inside the circle instead of on the whole checkbox + number group.
- **Checks:** read the rule changes; frontend build not run and the pages were not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-13 - Crash pages show user-facing text, not a developer placeholder

- **Module:** `frontend/src/components/ui/ErrorBoundary.jsx` (catches render crashes for the whole app, mounted in `main.jsx`), `frontend/src/components/RouteErrorFallback.jsx` (router `errorElement` in `routes/index.jsx`).
- **Summary:** Both error screens said "Hey developer — something crashed. We could make a better experience for this." — placeholder text visible to any user who hits an error. They now show "Something went wrong" (or "Page not found" for a 404) with a short instruction: reload, and contact the HRIS administrator if it repeats. The route fallback no longer prints the raw error message on screen; the error object is logged to the browser console only, like the boundary already did.
- **Checks:** ESLint passes on both files; the screens were not triggered in a browser.
- **DB/breaking changes:** none.

## 2026-12-13 - COS/JO list: selecting a row no longer crashes the page

- **Module:** `frontend/src/components/contracts/ContractofServiceTable.jsx`.
- **Summary:** The local select-check icon used `Check` from `lucide-react`, but `Check` was never imported, so ticking a row checkbox threw `Check is not defined` and the page went blank. The local icon copy is gone: the table now imports the shared `ui/CheckboxCheckIcon`, the same component the Plantilla Employee list uses, so the two cannot drift apart again.
- **Checks:** ESLint passes on the file; the page was not opened in a browser.
- **DB/breaking changes:** none.

## 2026-12-13 - Visual-test seed script for COS/JO with long contract and certificate history

- **Module:** `backend/scripts/seedVisualContract.js` (developer tool; no schema or API change).
- **Summary:** Adds a script that creates one synthetic Contract of Service / Job Order employee through the real API — a long name, position, address and file name, 17 contract periods (1 original + 16 renewals alternating COS/JO) and 18 certificate history rows (COE/COS) with stored PDFs and spread-out generated dates — so long lists and wide text can be tested in the UI. A temporary admin account supplies the session and is deleted at the end. `--cleanup <personnelId>` removes the demo employee, its contract periods, its certificate rows and stored files, and its audit rows.
- **Checks:** ran against local `hris` (`.env.local`); verified 17 `contract_service_record` rows, 18 `certificate_history` rows, 17 contract-history audit rows, stored PDFs on disk, and no leftover temporary user. UI not viewed.
- **DB/breaking changes:** none — additive synthetic rows only; cleanup is opt-in.

## 2026-12-13 - Version 1.1.6 built; patch count kept, old setup files removed (superseded by 1.1.7)

- **Module:** `package.json`, `installer/hris.iss`, build output `installer/output/`.
- **Summary:** The patch count continues from 1.1.5, so `package.json` `version` and the `AppVersion` define in `installer/hris.iss` are now **1.1.6** (patch +1, not a restart). The 1.1.0–1.1.5 entries below stay as written; no number is rewritten or removed. The setup file, the Windows Apps entry and the in-app updater all report 1.1.6. The older setup files were deleted from `installer/output/` and `release/`; the only artifact kept is `installer/output/DOTr-HRIS-Setup-1.1.6.exe`. `npm run check:version` passes.
- **Checks:** `npm run installer:build` succeeded (frontend build, `electron-builder --dir`, ISCC compile, exit 0). The new setup was not installed or launched.
- **DB/breaking changes:** none in code or schema. A 1.1.x install upgrades in place to 1.1.6 (the setup blocks only a lower number, e.g. a leftover 1.0.0 build). GitHub: the five old releases (v1.0.0, v1.1.0 "Update Fix", v1.1.1, v1.1.2, v1.1.5) and their tags were deleted, and `v1.1.6` was published with `DOTr-HRIS-Setup-1.1.6.exe` attached (tag target: `backend`). It is the only release and the Latest tag, so `updates:check` now offers 1.1.6.

## 2026-12-12 - Archive: advanced filters on both archived lists

- **Module:** frontend — `pages/Archive.jsx`, `components/archive/ArchiveFilterPanel.jsx` (new), `api/recordStateApi.js`, `api/contractApi.js`, `styles/pages/Archive.css`; backend — `controllers/recordStateController.js`, `controllers/employeeController.js`.
- **Summary:** The Archive page now has a **Filters** panel on both tabs. Plantilla Employees filters by Operating Unit, Place of Assignment, Sex, Civil Status and Date Archived (an Employment Status facet was dropped: it is not a useful filter for a former employee); Contract of Service / Job Order filters by Contract Type, Sex, Civil Status and Date Archived. The panel is a Filters button with a count badge, removable chips plus Clear all, and a popover with a filter search and checkbox options that apply on change; switching tabs clears the picks. Picks are sent to the server with the page request, so the `total`, the rows and "Load more" all describe the filtered set. `stateFilterClause` in `recordStateController` applies the facets to the list query and its COUNT; the employee count query gained the `operating_unit` / `place_assignment` joins and the contract count query gained the latest-contract-type joins. `readListParam` is now exported from `employeeController` and shared.
- **Checks:** `npm run build` passes; ESLint clean on the four changed frontend files; `node --check` on both controllers. Ran the archived/trashed list queries against the disposable `hris_test` database (`ENV_FILE=.env.test`, read-only): all facet combinations execute, and the contract facets matched the data (Job Order 16, Contract of Service 0, Male 16, Single 0). The test copy has no archived employees, so the Plantilla facets were only checked to execute, not to filter rows. Not viewed in a browser.
- **DB/breaking changes:** none. The archived list endpoints accept new optional query parameters; existing calls are unchanged.

## 2026-12-12 - Administrator page: header title renamed and aligned with the table

- **Module:** frontend — `pages/AdminUsersPage.jsx`, `styles/pages/AdminUsers.css`.
- **Summary:** The page header now reads **User Account Management** instead of **Administrator**; the "User account management" subtitle was removed because the title already says it, and the dead `.admin-subtitle` rule was deleted. The browser tab title follows (`User Account Management | HRIS`). `.admin-header` gained the same 24px side padding as `.admin-main`, so the title lines up with the left edge of the users table card.
- **Checks:** `npm run build` passes. ESLint on the page shows 8 pre-existing errors (unused imports and `setState` in an effect) in code this change did not touch. Not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-12 - History Logs: layout aligned with the list pages

- **Module:** frontend — `pages/History.jsx`, `styles/pages/History.css`, `styles/components/SearchBar.css`.
- **Layout:** The page no longer sits in its own white rounded card — it is a transparent shell with the same `10px 15px` padding as Employees, COS/JO and Archive. The activity tabs left the toolbar and now sit on their own row in a bordered pill group, with the active tab filled `--hp-blue` and white text (the same shape as the Archive tabs). The toolbar is a separate row below: shared `SearchBar`, then the Severity and Sort pill dropdowns (shared trigger style), then the filter chips.
- **Sort:** The in-feed sort toggle moved into the toolbar as a Sort dropdown (Newest first / Oldest first), so the results bar only shows the count.
- **Header and filters:** The page title now carries the same count pill as Archive and COS/JO (`history-total-number`, total loaded entries). The toolbar drops the dead square filter icon and the one-off "Reset" ghost button; it keeps the shared `SearchBar` and `FilterDropdown`, and shows the same removable filter chips plus **Clear all** as the Employees, COS/JO and Positions pages (`employees-active-chips` / `employees-chip` / `employees-clear-all`, imported from `EmployeeToolbar.css`). The Severity dropdown labels now match the page's own severity names — Informational, Successful, Warning, Error — instead of the mismatched Notice/Warning/Critical list, and the missing **Error** option is added. Unused `.history-filter-btn` and `.history-btn-ghost` rules were removed.
- **Checks:** `npm run build` passes; ESLint clean on the page; `tests/historyLogColumns.test.mjs`, `tests/auditHistory.test.mjs` and `tests/searchBar.test.mjs` 16/16. Not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-12 - Position Management detail: Back to Positions moved to the right

- **Module:** frontend — `pages/PlantillaPositionDetail.jsx`, `styles/pages/PlantillaPositionDetail.css`.
- **Summary:** The **Back to Positions** button no longer sits above the header card on the left. `.ppd-header` is now a flex row: the position header card takes the left side and the back button sits at the top right, styled as a white pill (12px radius, blue bold label, `ArrowLeft` icon), matching the employee-profile back tab. On narrow screens the button wraps under the card.
- **Checks:** `npm run build` passes. ESLint on the page shows 6 pre-existing unused-variable errors (`Save`, `TextField`, `DropdownField`, `startEditing`, `handleSave`, `sectionEditing`) in code this change did not touch. Not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-12 - Position Management: year, area and assignment filters

- **Module:** frontend — `pages/PlantillaPositions.jsx`, `utils/plantillaPositions.js`; backend — `controllers/positionHistoryController.js`.
- **Summary:** The Position Management filter panel now also filters by **Plantilla Year**, **Area Type**, **Area Code**, **Place of Assignment**, and **Organizational Unit** (the GASS/LTO unit, also shown as Operating Unit in the table). `POSITIONS_SQL` joins `area_code` and `area_type_code`, and each listing row carries `plantillaYear`, `areaCode`/`areaName`, `areaTypeCode`/`areaTypeName` and `placeName`. `filterPlantillaPositions` accepts the new keys and matches them locally, like the existing filters; no new API parameters were added.
- **Checks:** `npm run build` passes; ESLint clean on both changed frontend files; `node --check` on the controller. `tests/searchBar.test.mjs` 4/4, `tests/positionManagement.test.mjs` 13/15 (same 2 pre-existing failures). Not viewed in a browser.
- **DB/breaking changes:** none (read-only joins; the listing response gains fields).

## 2026-12-12 - Position Management: advanced filter panel added

- **Module:** frontend — `pages/PlantillaPositions.jsx`, `tests/searchBar.test.mjs`.
- **Summary:** The Position Management tab now has the same **Filters** panel as Position History and the Employees page: a **Search filters...** field, grouped checkboxes (Organization → Operating Unit, Position → Salary Grade, Position Level) with option checkboxes when ticked, and **Reset** / **Apply Filters**. It only covers the fields this tab shows (no employee, sex or status filters). The panel edits a copy, and the page changes only after Apply Filters. The toolbar dropdowns, Clear all button and the local row filtering stay the same.
- **Checks:** `npm run build` passes; ESLint clean on the page; `tests/searchBar.test.mjs` 4/4 (one expected count changed from 1 to 2 for the panel's search field). `tests/positionManagement.test.mjs` keeps the same 2 pre-existing failures (PlantillaPositions action column / `colSpan`, PositionEditDrawer `showError`). Not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-12 - Position History: advanced filter uses the Employees filter panel

- **Module:** frontend — `pages/PositionHistory.jsx`, `tests/searchBar.test.mjs`.
- **Summary:** The **Filters** button on the Position History (Position Management → Position History) page opened a popover with three dropdowns and no search. It now uses the same panel as the Employees page: a **Search filters...** field, grouped checkboxes (Organization → Operating Unit, Employment → Employment Status, Position → Position Occupancy) that reveal their option checkboxes when ticked, and **Reset** / **Apply Filters** buttons. The panel edits a copy, and the page (URL filters) changes only when Apply Filters is pressed. Each filter still holds one value because the server matches a single value. The toolbar dropdowns and the filter chips stay as they were.
- **Checks:** `npm run build` passes; ESLint clean on the page. `tests/searchBar.test.mjs` 4/4. `tests/positionManagement.test.mjs` 9/11 — the two failures (`colSpan={6}` / no action column in PlantillaPositions, and the missing `showError` in PositionEditDrawer) do not involve this change. Not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-12 - COS/JO page: Position Title added to the search bar

- **Module:** frontend — `pages/ContractofService.jsx`, `components/contracts/ContractofServiceToolbar.jsx`.
- **Summary:** The COS/JO list search now also matches the record's **Position Title** (`contract.position`, from `contract_information.position`), together with full name, email and TIN digits. The toolbar placeholder reads "Search by Name or Position Title".
- **Checks:** `npm run build` passes. Not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-11 - History page: standard export pill, manual Refresh removed

- **Module:** frontend — `pages/History.jsx`, `styles/pages/History.css`.
- **Summary:** The header's **Export PDF** button now uses the same export pill as the Dashboard and the list pages (primary border/text, 20px radius, `FileDown` icon) instead of the page-specific 44px rounded-rectangle button, and Clean Up keeps its red palette in the same pill shape. The **Refresh** button is removed (with its handler, `RefreshCw` import and the now-unused `.history-btn-outline` / `.history-spin` rules); the feed is pushed live, and the page still reloads after a Clean Up through the existing `refreshKey`.
- **Checks:** `npm run build` passes; ESLint clean on the page. Not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-11 - History export: preview and PDF no longer fail on unencodable characters

- **Module:** frontend — `utils/exportTemplatePDF.js`.
- **Summary:** The History export preview showed "Could not load the export preview." on real data because the letterhead PDF is drawn with the base-14 Helvetica fonts, which only support WinAnsi: a promotion description containing `→` ("Step Increment (Step 1 → Step 2)") made pdf-lib throw `WinAnsi cannot encode "→"`. `buildExportPDF` now converts every block's strings once, before measuring or drawing (`toWinAnsi`): common typographic characters map to ASCII equivalents (`→` → `->`, curly quotes, en/em dashes, ellipsis, bullets, ≥/≤) and anything else outside Latin-1 becomes `?`. The fix covers every export built on this template (History, Archive, Trash Bin, list exports), not just History.
- **Checks:** built the History PDF headlessly with the real columns/template and an arrow-bearing description — previously threw the WinAnsi error, now returns a Blob (two sample rows verified, including curly quotes and `✓`); `tests/historyLogColumns.test.mjs` 2/2; `npm run build` passes; ESLint clean.
- **DB/breaking changes:** none.

## 2026-12-11 - Login: admins land on the Dashboard, not Administrator

- **Module:** frontend — `pages/LoginPage.jsx`.
- **Summary:** After a successful sign-in the page sent admins to `/admin` and everyone else to `/dashboard`. Because the application-lock passcode screen is rendered over the route the login navigated to, a fresh admin session unlocked straight into the Administrator (user management) page. Sign-in now always navigates to `/dashboard`; an admin still reaches Administrator from the sidebar and its `/admin` route is unchanged.
- **Checks:** `npm run build` passes. The login test files run 15/16 — the one failure (`loginPasswordFeedback.test.mjs`: onChange ordering regex) is pre-existing and unrelated to this line. Not verified in a browser (needs a real admin login + passcode).
- **DB/breaking changes:** none.

## 2026-12-11 - Administrator page: shield icon removed from the page header

- **Module:** frontend — `pages/AdminUsersPage.jsx`, `styles/pages/AdminUsers.css`.
- **Summary:** The Administrator page header led with a 40×40 blue shield badge before the title. It is removed: the header now starts with the **Administrator** title and its "User account management" subtitle, matching the other page headers. The unused `.admin-badge` rule and the now-empty `.admin-header-left` wrapper were deleted; the `Shield` import stays because the Admin stat card still uses it.
- **Checks:** `npm run build` passes; ESLint clean on the page. Not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-11 - Filter dropdown: no useless horizontal scrollbar

- **Module:** frontend — `styles/components/Sorting.css` (`FilterDropdown`, shared by the Dashboard's Recent Promotions year picker and the list toolbars).
- **Summary:** The dropdown menu is shrink-to-fit, so it already widens to its longest option; once the list grew past `max-height: 226px`, the vertical scrollbar's width came out of that same box and pushed the nowrap options sideways, adding a horizontal scrollbar (and its left/right arrow buttons) under a list that has nothing to scroll across. `.filter-dropdown-list` now sets `overflow-x: hidden`, so only the vertical scrollbar the menu actually needs remains. Option labels are not cut: the menu's width still fits them, the extra width was only the scrollbar.
- **Checks:** `npm run build` passes. CSS-only; not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-11 - COS/JO toolbar: same fixed horizontal grid as Plantilla Employees

- **Module:** frontend — `styles/components/ContractServiceToolbar.css` (`ContractofServiceToolbar.jsx` untouched).
- **Summary:** The Contract of Service / Job Order page kept its own flex row (search + Sex, Civil Status, Employment Status, Expiration + Filters), so it still reflowed the same way: a long selected value widened its filter and moved the rest. It now uses the same grid as the Plantilla Employees toolbar — search in one track capped at 420px, the four filters in four equal `minmax(0, 1fr)` tracks, Filters in an `auto` track — with each trigger filling its cell and its label ellipsized. Below 1100px it becomes two columns (search and Filters span the row), below 768px one column. `FilterDropdown` and `SearchBar` are unchanged.
- **Checks:** `npm run build` passes. CSS-only; the rendered row was not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-11 - Plantilla Employees toolbar: fixed horizontal grid

- **Module:** frontend — `styles/components/EmployeeToolbar.css` (`EmployeeToolbar.jsx` untouched).
- **Summary:** The quick-filter row was a wrapping flex row: a long selected value (e.g. a long Operating Unit or office name) widened its dropdown, which shrank the search field and eventually wrapped the row, so the controls moved depending on each other's text. The row is now a grid — search gets one track capped at 420px, the four dropdowns four equal `minmax(0, 1fr)` tracks, Filters an `auto` track — and each trigger fills its cell with the label ellipsized (`overflow: hidden` + `text-overflow: ellipsis`), so long values truncate instead of resizing anything. Below 1100px the same grid becomes two columns (search and Filters span the full row), below 768px one column. `FilterDropdown` and the shared `SearchBar` are unchanged, so other toolbars keep their current layout.
- **Checks:** `npm run build` passes. CSS-only; the rendered row was not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-11 - Leave ledger table: large monetization reason shown in Date & Action

- **Module:** frontend — `utils/leaveMonetization.js` (new shared rule), `components/leave/LeaveLedgerTable.jsx`, `utils/leaveRecordExport.js`.
- **Summary:** The export moved a large monetization's written reason into **Date & Action**, but the on-screen Leave Ledger still showed it under **ABS UND W/O PAY**, so the same row read differently in the app and in the file. The rule now lives in one place, `utils/leaveMonetization.js` (`isMonetization`, `monetizationTypeOf`, `monetizationDaysOf`, `monetizationReasonOf`, `monetizationReasonInAction`, `MONETIZATION_REASON_MIN_DAYS`), which both the table and the export import. On screen, a monetization above 10 days now prints the date then the reason in Date & Action and leaves its ABS UND W/O PAY cell blank; 10 days or fewer are unchanged, and the edit row still shows the reason input so it remains editable.
- **Checks:** `node --test tests/leaveRecordExport.test.mjs` — 17/18, the same single pre-existing `K27` signatory failure; ESLint clean on `leaveMonetization.js` and `leaveRecordExport.js` (the table keeps its pre-existing findings). Verified against the real ledger rows for leave accounts 597/598: the built XLSX now reads `December 10, 2026;\ntesting` in column P with the ABS UND W/O PAY cell empty. Not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-11 - Leave Record export: large monetization reason moves into Date & Action

- **Module:** frontend — `utils/leaveRecordExport.js`; tests — `tests/leaveRecordExport.test.mjs`.
- **Summary:** A monetization above 10 days requires a written reason (the same rule the server enforces when the entry is posted), but the export printed that reason in the VL/SL **ABS UND W/O PAY** column while **Date & Action** held only the date. For those rows the reason is now appended to Date & Action (date, then reason, separated by `;` like a leave remark) and the ABS UND W/O PAY cell stays blank, so the text prints once and in the action column. Monetizations of 10 days or fewer are unchanged (date only in Date & Action, blank remarks), and the new helpers also accept the flat `absenceWithPay`/`absenceWithoutPay` field names used by non-ledger callers. Applies to both the PDF and XLSX exports, since both read `dateActionParts`/`rowValues`.
- **Checks:** `node --test tests/leaveRecordExport.test.mjs` — 17/18, including the two new cases (11 days → `February 11, 2025;\ntesting` in column P with K blank; 10 days → date only). The one failure (`K27` signatory expects `VERLYN MAY K. DISPO`, template/default now `AIRA TERRESSA V. BATAC`) reproduces on HEAD and is unrelated to this change.
- **DB/breaking changes:** none.

## 2026-12-11 - Plantilla Employees: Civil Status removed from the quick-filter row

- **Module:** frontend — `components/employees/EmployeeToolbar.jsx`.
- **Summary:** The quick-filter row above the Plantilla Employees table offered Civil Status as an inline `FilterDropdown` while the same filter also existed in the **Filters** popover, so the option appeared twice and crowded the row. The inline dropdown is removed; the advanced panel's Personal → Civil Status group, its state, URL sync, active-filter chip and reset behavior are untouched, so filtering by civil status still works exactly as before — it is simply selected from the Filters panel now.
- **Checks:** ESLint on the file shows only the 3 pre-existing findings (`setDraftField` unused, `matches` unused, React Compiler memoization notice); no new findings. Not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-11 - Export preview dialog: narrower shell, sidebar unchanged

- **Module:** frontend — `styles/components/ExportPreviewModal.css`.
- **Summary:** The PDF preview dominated the dialog at 1240px wide. `.coe-modal.export-preview-modal` is now `min(100%, 1080px)` — the shared certificate-modal width — while `.coe-form-pane.export-format-pane` keeps its 340px sidebar, so the preview pane alone loses ~160px. The 900px stacking breakpoint is unchanged.
- **Checks:** CSS-only; not viewed in a browser.
- **DB/breaking changes:** none.

## 2026-12-11 - Export dialog: wider shell and sidebar

- **Module:** frontend — `components/ui/ExportPreviewModal.jsx`, `styles/components/ExportPreviewModal.css`.
- **Summary:** The dialog reuses the certificate modal's shell (`CertificateModal.css`: `.coe-overlay`, `.coe-modal`, `.coe-header`, `.coe-body`, `.coe-form-pane`, `.coe-btn`), so it inherited its 1080px width and the export sidebar was only 280px — the employee picker truncated names and item numbers almost immediately. The modal's root now carries `export-preview-modal`, and `ExportPreviewModal.css` scopes the expansion to it: width `min(100%, 1080px)` (later narrowed from 1240px — see the entry above) and `.coe-form-pane.export-format-pane` 340px, with a `max-width: 900px` fallback to full width that matches the shared breakpoint. The certificate modal and other `.coe-modal` users are unchanged.
- **Checks:** `npm run build` passes; `tests/exportPreview.test.mjs` passes; ESLint clean on the modal. Not viewed in a browser — the proportions were checked against the shared shell's rules.
- **DB/breaking changes:** none.

## 2026-12-11 - Export preview: Clear button beside Select All

- **Module:** frontend — `components/ui/ExportPreviewModal.jsx`, `styles/components/ExportPreviewModal.css`.
- **Summary:** The employee picker (Full Employee Data, Service Records, Leave Records) only offered **Select All**, which toggles the filtered results — there was no way to empty the selection in one click. A **Clear** button now sits at the right end of that row and drops the entire selection (`onSelectedIdsChange([])`), including employees hidden by the picker's search; it is disabled when nothing is selected. With zero picked, the preview pane shows `Select at least one employee to preview this export.` instead of calling a builder with an empty list (which surfaced as "Could not load the export preview."), the existing `Select at least one employee to continue.` note stays under the picker, and the Download button remains disabled.
- **Checks:** `npm run build` passes; `tests/exportPreview.test.mjs`, `tests/employeeSelection.test.mjs`, `tests/employeeExportRoster.test.mjs` — 20/20; ESLint on the modal is clean. Not viewed in a browser (signed-in dialog).
- **DB/breaking changes:** none.

## 2026-12-11 - Export preview: the employee picker's rows are compact again

- **Module:** frontend — `styles/components/ExportPreviewModal.css`.
- **Summary:** In the export dialog's "Employees to Export" list, the plantilla item number (`OSEC-DOTrB-ADOF4-132-2017`) had no truncation, so it wrapped onto a second and sometimes third line in the narrow sidebar and every row grew to roughly twice the intended height. The row is now a fixed two-line block: the id gets `white-space: nowrap` + `text-overflow: ellipsis` like the name, the text column takes the remaining width (`flex: 1`), row padding is 6px and both lines use `line-height` 1.35 — a one-line name over a one-line item, ~44px per row instead of ~60–70px. No markup or selection logic changed.
- **Checks:** `npm run build` passes; `tests/exportPreview.test.mjs` + `tests/searchBar.test.mjs` — 15/15. Not viewed in a browser (the signed-in dialog); the fix was derived from the reported screenshot and the row's CSS.
- **DB/breaking changes:** none.

## 2026-12-11 - Full Employee Data preview: capped at 25 profiles with progress and Preview all

- **Module:** frontend — `pages/Employees.jsx`, `utils/employeeExport.js`, `components/ui/ExportPreviewModal.jsx`; tests — `tests/employeeListExport.test.mjs`; docs — `FRONTEND_GUIDE.md`.
- **Summary:** Only the Service/Leave Record previews were capped; **Full Employee Data** still built every selected employee's four documents (Personal Information, Service Record, Leave Record, Suspension) before showing anything, so a 136-employee dialog froze and produced a huge PDF. It now uses the same pattern: `buildExportPreviewPdf` slices the selection to `PREVIEW_FORM_LIMIT` (25), fetches histories only for those employees, and returns `{ blob, note, shown, total }` with `Preview shows the first 25 of 136 employee profiles. Downloading will include all 136.`; the caption's **Preview all 136** rebuilds the whole set on demand. `exportEmployeeListPDF` gained an `onProgress(done, total)` callback (one call per finished employee) so the caption shows `Generating preview… 7 of 25 employee profiles` instead of a still screen; the loading phase reports through the Service Record history fetch. The modal's caption noun is now a `previewNoun` prop (`employee profiles` for this category, `employee forms` by default). Downloads are unchanged and always cover the whole selection. Employee Data Only remains one compact list document and is not capped.
- **Checks:** `node --test tests/employeeListExport.test.mjs tests/recordSetExport.test.mjs tests/exportPreview.test.mjs` — 39/39, including a new test asserting one in-order progress callback per employee with the selected total; `npm run build` passes; ESLint on the changed files shows only the 3 pre-existing `Employees.jsx` findings. Not viewed in a browser: the capped preview caption and Preview all toggle for this category.
- **DB/breaking changes:** none.

## 2026-12-11 - Employees export covers the filtered population; realtime refresh keeps the loaded pages

- **Module:** frontend — `pages/Employees.jsx`, `api/employeeApi.js`, `components/ui/ExportMenu.jsx`, `styles/components/ExportMenu.css`; tests — `tests/employeeExportRoster.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The table is paginated (100 on first load, 10 per **Load more**), but every export path was scoped to `sortedEmployees` — the rows loaded so far. Opening an export with "All in view" therefore capped the picker's **Select all** and the download at the loaded page (e.g. 100 of 136 employees), and a realtime/WebSocket refresh replaced the list with the server's first page, silently collapsing the rows the user had paged through. `openExportPreview` is now async: for "All in view" it resolves the whole matching roster with `getAllOfficialEmployeesForExport({ q, filters, sort, dir })` — the same 200-rows-per-request, follow-`total` helper the Dashboard's Plantilla list uses, now accepting the current view's query — and stores it as `exportRoster`; the picker, the Service/Leave previews and every download read that roster. "Selected" still exports exactly the ticked rows. The Export trigger reports **Preparing…** while the roster loads, and a failed roster fetch falls back to the loaded rows with an error toast. The menu's scope labels now show the population count (`dbTotalCount`) instead of the loaded-row count. Separately, the refresh bus (`fetchEmployees(..., { keepCount: true })`) re-reads the same number of rows the table currently holds, in ≤200-row pages, instead of resetting to 100 — a websocket event no longer undoes **Load more** or shrinks an in-progress export selection. Search/filter/sort changes still re-query the first page, as before.
- **Checks:** `node --test tests/employeeExportRoster.test.mjs` — 2/2 (135 rows over 100-row server pages; the current `q`/`operatingUnit`/`sort`/`dir` are forwarded); `tests/exportCategories.test.mjs`, `tests/employeeSelection.test.mjs`, `tests/exportPreview.test.mjs`, `tests/recordSetExport.test.mjs` — 34/34; `npm run build` passes (pre-existing chunk-size warning); ESLint on the changed files shows only the 3 pre-existing `Employees.jsx` findings. Not driven in a browser: the busy trigger and the full-roster picker were verified by source review, not visually.
- **DB/breaking changes:** none.

## 2026-12-11 - Export modal: normal-sized search field, capped and progress-reporting record previews

- **Module:** frontend — `components/ui/ExportPreviewModal.jsx`, `styles/components/ExportPreviewModal.css`, `utils/recordSetExport.js`, `pages/Employees.jsx`; tests — `tests/recordSetExport.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** Three problems in the Export dialog. (0) **The multi-employee Service Record PDF could never be generated.** `utils/recordSetExport.js` imported `SERVICE_RECORD_TEMPLATE_NAME` from `exportServiceRecordXLSX.js` (which exports the **workbook** name) and passed that buffer to `buildServiceRecordPDF` → `PDFDocument.load` failed with `No PDF header found` on a 1.9 MB .xlsx, so the preview showed only the generic error and "Download PDF" failed the same way. The PDF builder now imports the template name from `serviceRecordForm.js` (`SERVICE RECORD-template.pdf`) and the XLSX builder keeps the workbook name; a regression test stubs `fetch` and asserts only the PDF template is requested. (1) The employee search field stood about 420 px tall: `SearchBar` is styled for row toolbars with `flex: 0 1 420px`, and in the modal's `flex-direction: column` sidebar that basis applies to the height. A scoped `.export-employee-panel .search-bar` rule gives it a normal 36 px control height and full width. (2) A 100-employee Service/Leave Record preview built every employee's form, merged them into one blob and dropped it into an `<iframe>` with no feedback — tens of megabytes, a long frozen wait and a PDF viewer that often refuses the document. The preview now builds at most `PREVIEW_FORM_LIMIT` (25) forms (`buildServiceRecordSetPreview`, `buildLeaveRecordSetPreview`, and the XLSX counterparts), and only fetches histories for those forms — a 100-employee dialog no longer makes 100 requests before its first page. It returns `{ blob | bytes, note, shown, total }` and reports `onProgress(done, total, stage)`: the caption reads `Loading employee records… 8 of 25` while histories arrive, then `Generating preview… 12 of 25 employee forms`. The note reads `Preview shows the first 25 of 100 employee forms. Downloading will include all 100.` (future tense — nothing has been downloaded yet) and the caption offers **Preview all N**, which rebuilds the whole set on demand and resets when the document changes. The downloads are unchanged and still contain every employee, one form (or sheet) each. `buildPdf` may now return a Blob or `{ blob, note, shown, total }` and receives `(onProgress, { previewAll })`.
- **Checks:** `node --test tests/recordSetExport.test.mjs` — 10/10 (per-employee PDF/sheet tests, the PDF-not-XLSX template regression test, progress callback, cap + future-tense note + shown/total, whole-set preview has no note); `tests/serviceRecordExportSidebar.test.mjs`, `tests/exportBirthdayMonth.test.mjs`, `tests/searchBar.test.mjs`, `tests/exportPreview.test.mjs` — 23/23; `npm run build` passes (pre-existing chunk-size warning); ESLint on the three changed JS files has only the 3 pre-existing findings in `Employees.jsx`. A Node harness built the real templates: 25 forms ≈ 2 s / 7 MB / 25 pages, 100 forms ≈ 7.4 s / 28 MB / 100 pages, 25 heavy forms (40 records each) ≈ 5.6 s / 13.5 MB / 50 pages. The preview was then run **inside Chrome** from a temporary page against 25 real employees and their real service records (read-only queries against the dev DB): it reproduced `No PDF header found` before the fix and built a 10 MB blob after it. The temporary page and data file were deleted. The new caption/toggle were not viewed in the signed-in app.
- **DB/breaking changes:** none.

## 2026-12-11 - Docs: environment separation and execution safety for AI agents

- **Module:** docs — `AGENTS.md`, `docs/ENVIRONMENT_GUIDE.md` (new), `docs/WORKFLOW.md`, `docs/AI_GUIDEBOOK.md`, `docs/check-docs.mjs`, `README.md`.
- **Summary:** Agent instructions did not distinguish the dev stack, the Electron shell, the packaged build, the installed `HRIS-Backend` NSSM service, or their databases, so a verification step could silently start a backend against live data or touch an installed machine. Added `docs/ENVIRONMENT_GUIDE.md` as the single detailed reference (environment table, only the package scripts that actually exist, `ENV_FILE` resolution, database targets, Electron dev/packaged/client modes, NSSM and installer restrictions, pre-command checklist, symptom table). `AGENTS.md` now opens with a short CRITICAL environment section that defaults every task to the dev/test environments and forbids automatic service, installed-file, and production-DB operations, linking to the guide instead of duplicating it. Corrected the stale test guidance: backend `npm run test:db` / `ENV_FILE=.env.test node tests/<file>.test.js`, since plain backend `npm test` and plain `node ...` load `.env.local` (live local `hris`). The docs checker now requires the new guide.
- **Checks:** `node docs/check-docs.mjs` — 17 required files and links in 37 Markdown files, `Documentation consistency: OK`. Runtime behaviour was audited from `package.json` (root/backend/frontend), `server.js`, `config/db.js`, `utils/autoMigrate.js`, `desktop/main.js`, `vite.config.js`, and `installer/`; no server, service, installer, or database was started or modified.
- **DB/breaking changes:** none. Documentation and the docs checker only.

## 2026-12-11 - Login: the Google callback offers the same session takeover

- **Module:** backend — `middleware/auth.js`; frontend — `pages/LoginPage.jsx`, `api/authApi.js`; tests — `backend/tests/googleLoginTakeover.test.js` (new), `frontend/tests/loginTakeover.test.mjs`; docs — `SECURITY_RULES.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** `?google=already_logged_in` was still a dead end after the password form gained its recovery. `/api/auth/google` now accepts `take_over=1`, records it in the server-created OAuth state (login mode only, never readable from the callback URL), and the callback revokes the tracked session only when that flag is present — after Google's verified-email and account-status checks. The login page keeps the callback `code` with the banner and offers "Sign out other device & sign in with Google", which restarts the same authorization request with the flag; the regular Google button was extracted into one `handleGoogleSignIn({ takeOver })` handler. Both takeover prompts (this one and the password form's) render as an **inline word link** inside the notice message via `AccountStatusNotice`'s new `inlineAction` prop, so the compact banner does not grow a wrapped button column. The regular `actions` array is unchanged for the verification/resend buttons.
- **Checks:** `node --check middleware/auth.js`; new source suite `backend/tests/googleLoginTakeover.test.js` 6/6 (flag read, state-only, default refusal, revoke-before-sign-in, logging, email verification before the branch); `frontend/tests/loginTakeover.test.mjs` 4/4; `npm run build` passes; ESLint shows only the pre-existing `LoginPage.jsx` findings. Not run: a live Google round trip (needs real OAuth credentials), so the take-over branch was verified by source assertions only.
- **DB/breaking changes:** none.

## 2026-12-11 - Login: recover from ALREADY_LOGGED_IN after a crash or shutdown

- **Module:** backend — `middleware/auth.js`; frontend — `pages/LoginPage.jsx`, `api/authApi.js`; tests — `backend/tests/loginTakeover.test.js` (new, DB-backed), `frontend/tests/loginTakeover.test.mjs` (new); docs — `SECURITY_RULES.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** Sessions live in MySQL so a backend restart signs nobody out, but nothing cleared `users.current_session_id` when the machine died — after a crash/force shutdown the tracked session still blocked every login with `ALREADY_LOGGED_IN` until its row expired (24 h to 7 days). `POST /api/auth/login` now accepts `takeOver: true`; once the password has been verified it destroys that account's sessions, clears `current_session_id` and signs this device in (`log.warn('login_takeover')`). The flag is ignored for a normal sign-in, and a wrong password still answers 401 without touching the other session. The login page turns the 409 into a "Sign out other device & sign in" action on the existing status notice; there is no change to the Google callback, which still answers `?google=already_logged_in`.
- **Checks:** `node tests/loginTakeover.test.js` against `hris_test` — 8/8: first login 200, second refused 409, wrong-password takeover 401 with the first session still valid, correct takeover 200, old cookie 401, logout 200; `node --check middleware/auth.js`; frontend static suite 3/3; `npm run build` passes. Not driven in a browser (the notice action itself).
- **DB/breaking changes:** none. Behavior change: an account owner can now end their own stale session by re-entering the password.

## 2026-12-11 - Login page: remove the undefined Google session-conflict setter

- **Module:** frontend — `pages/LoginPage.jsx`; docs — `PROJECT_KNOWLEDGE.md`.
- **Summary:** The Google-callback effect still called `setGoogleSessionConflict(code === "already_logged_in")`, but that state was removed when the single-session flow moved to the login `409 ALREADY_LOGGED_IN` response. The call threw `ReferenceError: setGoogleSessionConflict is not defined` on every return to `/login?google=<code>` (any code, e.g. after signing in on another device), which React rendered as the error boundary — the login page appeared broken. The dead line is deleted; the "Already signed in elsewhere" banner from `messages.already_logged_in` is the remaining, working notice.
- **Checks:** ESLint on `LoginPage.jsx` no longer reports `no-undef` (only the pre-existing `react-hooks/set-state-in-effect` errors and one `exhaustive-deps` warning remain); `npm run build` passes. Not driven in a browser.
- **DB/breaking changes:** none.

## 2026-12-11 - Plantilla Employees: Service/Leave Record exports cover a multi-employee selection

- **Module:** frontend — `utils/recordSetExport.js` (new), `utils/exportCategories.js`, `pages/Employees.jsx`, `components/ui/ExportPreviewModal.jsx`; tests — `tests/recordSetExport.test.mjs` (new), `tests/exportCategories.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The Export menu's Service Records and Leave Records categories were disabled whenever the scope held more than one employee (`singleRecordEmployee`), so selecting two or more personnel left those formats unusable — the reported "can't export 2 or more records". Both categories are now available for any non-empty scope and write one form per employee: PDFs are the single-document forms joined with `mergePDFBlobs` (page layout untouched), workbooks hold one sheet per employee merged with `mergeWorkbooks`. The preview's employee picker now also covers these two categories, so the exported set is visible and adjustable; the editable details panel (name, birth date, signatory) stays for a one-employee scope only, because those fields belong to that person. The modal's PDF-on-screen behavior became an explicit `alwaysShowPdf` prop so the record exports still preview their XLSX sheets.
- **Checks:** new `tests/recordSetExport.test.mjs` 6/6 (two-employee PDF page counts, one sheet per employee with unique ≤31-char names, single-employee plain name, empty scope returns null); `exportCategories` + `exportPreview` 23/23; `npm run build` passes (pre-existing chunk-size warning). Not verified in a browser: the multi-employee picker and a real download from the running app.
- **DB/breaking changes:** none.

## 2026-12-11 - Installer: post-install verification and backend-service repair

- **Module:** installer - `installer/scripts/check-install.ps1` (new), `installer/scripts/check-install.cmd` (new), `installer/hris.iss`, `installer/scripts/install-service.ps1`; docs - `DEPLOYMENT_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** An install could finish with no backend: `install-service.ps1` runs hidden in `[Run]`, and Inno ignores `[Run]` exit codes, so a failed service registration (existing MySQL rejecting `DB_PASSWORD`, a previous service that would not disappear, a partial copy) still ended with "Finish" and Task Manager showed nothing. Added `check-install.ps1`, which verifies the app payload (`DOTr HRIS.exe`, `resources\backend\server.js`, backend `node_modules`, `frontend/dist`, `shared/tableIII.json`, `tools\nssm.exe`, `scripts\install-service.ps1`), the `.env` keys (`SESSION_SECRET` length, `DB_*`, placeholders, `# WARNING` lines), MySQL service/port reachability, the `HRIS-Backend` registration and its binary path, its `Running` state, and `/api/health` (including a `database unreachable` detail from the 503 body), then writes `C:\ProgramData\HRIS\Logs\install-check.txt`. With `-Repair` it re-runs `install-service.ps1` for a missing/stopped service and starts stopped `MySQL*` services. Setup calls it from `CurStepChanged(ssPostInstall)` and shows an error box listing every `[FAIL]` line (silent installs keep the report only); a new Start Menu entry "DOTr HRIS (Check installation)" runs the same check elevated via `check-install.cmd`. `install-service.ps1` now reads `PORT` from the env file instead of hardcoding 5000, which previously made an install on a custom port report a false health failure.
- **Checks:** `Parser::ParseFile` clean on all five installer scripts; `check-install.ps1` run against this machine exercised the failure paths (missing payload, no config), the real `MySQL80` detection, a service registered against another install directory, and a passing `/api/health`, exiting 1; ISCC compile of `installer/output/DOTr-HRIS-Setup-1.1.5.exe` succeeded with the new files, shortcut and `[Code]`. Not verified: a real install over a machine whose service step fails, and the elevated `-Repair` re-registration end to end.
- **DB/breaking changes:** none. New installer files and a Start Menu shortcut are added; the installer output was rebuilt.

## 2026-12-11 - Installer/updater: make upgrades safe

- **Module:** installer - `installer/hris.iss`, `installer/scripts/init-config.ps1`, `installer/check-version.js` (new); desktop - `desktop/main.js`, `desktop/preload.js`; frontend - `pages/SettingsAbout.jsx`; `package.json`.
- **Summary:** Upgrades shipped with four gaps, closed here. (1) **Downgrades:** a setup now reads the installed executable's version through `GetVersionNumbersString` and, when it is newer than the setup, returns a refusal from `PrepareToInstall` with a message ("older setup, database may already use the newer schema") instead of silently rolling files back. (2) **New `.env` keys:** `init-config.ps1` no longer ignores an existing `.env`; it appends only the plain keys present in `.env.template` and missing from `.env`, never overwriting a value, and writes a `# WARNING` comment listing keys whose template value is a `__PLACEHOLDER__` (those are not added because they need a real secret). Secrets and existing values are never re-rolled. (3) **Updater integrity:** `updates:install` now only accepts the exact file `updates:download` produced in this session (module-level `pendingInstallerPath`), the asset name is reduced to its basename so it cannot escape `Downloads\DOTr-HRIS`, and the download is hashed while streaming; when the release provides an asset `digest` (`sha256:<hex>`), a mismatch deletes the file and returns an error. `Settings -> About` shows "SHA-256 checksum verified", or warns that the release published no checksum. (4) **Version drift:** `installer/check-version.js` fails the build when `package.json` and `#define AppVersion` differ, and `npm run installer:build` now runs it first (`npm run check:version` is available alone).
- **Checks:** `ISCC` compile of 1.1.5 succeeded (`installer/output/DOTr-HRIS-Setup-1.1.5.exe`, 252 MB); `node --check` on `desktop/main.js`, `desktop/preload.js`, `installer/check-version.js`; ESLint clean on `SettingsAbout.jsx`; `init-config.ps1` merge exercised on a temp dir - existing values kept, `NEW_FLAG` and the empty `GOOGLE_CLIENT_ID` appended, `NEW_SECRET` placeholder skipped with the WARNING line, second run added nothing. Not executed: a real upgrade over an installed build, and a live updater download/checksum round trip.
- **DB/breaking changes:** none. Upgrades now refuse to run an older setup over a newer install; the only way to roll back is to uninstall first.

## 2026-12-11 - Installer: reliable MySQL provisioning and existing-server handling
- **Module:** installer — `installer/scripts/setup-database.ps1`; docs — `DEPLOYMENT_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The MySQL step could not complete on a fresh machine for three reasons, all fixed in the script: (1) every native call merged stderr with `2>&1` while `$ErrorActionPreference='Stop'`, so the first `mysql` warning (and `mysqld`'s own logging) became a terminating `NativeCommandError` — `Test-TableExists` threw, schema import never ran, and the readiness loop could never see the new server, ending in "MySQL84 did not become ready within 60s"; native calls now run through `Invoke-Native`, which relaxes the preference and returns exit code + output. (2) If a MySQL/MariaDB server answered on `127.0.0.1:3306` without a `MySQL*` service, setup installed a second instance and then pinged/`ALTER USER`'d the *foreign* server; setup now refuses before the MSI runs. (3) The existing-MySQL branch silently skipped the schema when the stored password was wrong or `mysql.exe` was not in the two default roots; it now finds the client from the service path/`PATH`, verifies root login, and records the reason in `config\setup-database.log` while keeping `.env` correctable. Docs corrected: no `my.ini` is generated, `setup-database.log` is the database-step transcript.
- **Checks:** `setup-database.ps1` parses cleanly; existing-service branch run against the local MySQL 8.0 — correct stored password: schema check skipped (already present), settings preserved, exit 0; wrong password: exit 0, warning written to `setup-database.log`, settings still written. The fresh-MySQL branch was not run (it would install a second server); it remains the one unverified path.
- **DB/breaking changes:** none.

## 2026-12-11 — Fresh install: first registered account becomes the administrator
- **Module:** backend — `middleware/auth.js`, `scripts/promoteAdmin.js` (new); frontend — `pages/Register.jsx`, `pages/LoginPage.jsx`; tests — `tests/firstAdminBootstrap.test.js` (new), `tests/pendingRegistrationPassword.test.js` (fixture).
- **Summary:** A packaged install starts with an empty `users` table and no SMTP configuration, so the first registration would stay pending forever and no admin would exist to promote anyone. `registerForAddress` now claims the new row as `role='admin'`, `status='active'`, `email_verified=1` with one conditional UPDATE when no account is active yet, skips the PIN, and answers `bootstrapAdmin:true`; the register page then lands on `/login?setup=admin`, which shows an "Administrator account created" notice. Once any account is active the claim changes nothing (existing installs are never promoted by a signup). Added `backend/scripts/promoteAdmin.js` for the upgrade/recovery case where a database has active `role='user'` accounts but no admin. The installer already imported `schema.sql`/`seed.sql`; no schema change and no seeded credential.
- **Checks:** `node --check` on the changed backend files; `node tests/firstAdminBootstrap.test.js` and `node tests/pendingRegistrationPassword.test.js` pass (6/6); frontend build passes (pre-existing chunk-size warning); ESLint on the two edited pages reports only the pre-existing `LoginPage.jsx` findings (`setGoogleSessionConflict` undefined, effect setState).
- **DB/breaking changes:** none. Behavior change: on a database with no active account, the first registration is an active admin and receives no verification email.

## 2026-12-10 — Settings → Auto Fill for export signatories
- **Module:** backend — `migrations/migrate_export_settings.js` (new), `utils/exportSettings.js` (new), `controllers/exportSettingsController.js` (new), `routes/employeeRoutes.js`, `utils/permissions.js`; frontend — `pages/SettingsAutoFill.jsx` (new), `pages/SettingsPage.jsx`, `routes/index.jsx`, `api/exportSettingsApi.js` (new), `utils/exportDefaults.js` (new), `utils/exportDefaultsLoader.js` (new), `utils/serviceRecordForm.js`, `utils/leaveRecordExport.js`, `pages/EmployeeProfile.jsx`, `pages/ContractServiceProfile.jsx`, `pages/Employees.jsx`.
- **Summary:** The signatory blocks of the Service Record, Leave Record, Certificate of Employment and Contract of Service certificate no longer rely on hardcoded names. A new Settings → Auto Fill page (HR Configuration) stores two pairs — Certified Correct By / Signatory Position for Service & Leave Records, and Chief / Authorized Signatory Name / Signatory Position / Title for certificates — in the single-row `export_settings` table (`GET`/`PUT /api/settings/export-defaults`). Exports prefill from the saved values and remain fully editable in the export modal. Before the settings load (or if the table is unavailable) the shipped defaults apply.
- **Checks:** `node --check` on the new backend files; migration applied to `hris` and `hris_test`; `GET /api/settings/export-defaults` answers 401 without a session (guard intact); focused frontend suites `serviceRecordForm` + `leaveRecordExport` 24/24; production build passes; ESLint clean on the new files. Not verified in a browser: the Settings page itself and a saved-then-export round trip.
- **DB/breaking changes:** additive, idempotent `migrate_export_settings.js` creates `export_settings`. Run it before opening Settings → Auto Fill. No existing columns or rows are modified.

## 2026-12-10 — Backup: cloud restore replaced with retrieve-to-local flow
+- **Module:** backend — `utils/backupService.js`, `routes/backupRoutes.js`; frontend — `api/backupApi.js`, `pages/BackupRecoveryPage.jsx`.
+- **Summary:** Direct restore from cloud is no longer allowed. Cloud backups must first be retrieved (downloaded + validated + saved as a local backup) via `retrieveCloudBackup(fileId)` / `POST /api/backups/cloud/:fileId/retrieve`; replay then happens through the existing local restore path. Removed `restoreCloudBackup` and the `POST /cloud/:fileId/restore` endpoint. Cloud tab now offers a "Retrieve" action instead of "Restore"; retrieved snapshots appear in Local backups for restore.
+- **DB/breaking changes:** none.

## 2026-12-10 — Backup: restore from local and cloud backups implemented
- **Module:** backend — `utils/backupService.js`, `routes/backupRoutes.js`; frontend — `api/backupApi.js`, `pages/BackupRecoveryPage.jsx`.
- **Summary:** Closed B-014. Added `restoreLocalBackup(id)` and `restoreCloudBackup(fileId)`: verify checksum (local), decrypt (AES-256-GCM), gunzip, validate the SQL, create an automatic safety backup, then replay the dump into the database via the `mysql` client (binary derived from `MYSQLDUMP_PATH`). Endpoints `POST /api/backups/:id/restore` and `POST /api/backups/cloud/:fileId/restore` (admin-only). Frontend restore buttons enabled with a destructive confirmation dialog, safety-backup toast, and restore-log entries. Verified end-to-end against `hris_test`.
- **DB/breaking changes:** Restore replaces the target database contents with the snapshot; a safety backup is created first. Restore is irreversible beyond that.

## 2026-12-10 — Installer: upgrades over an existing install no longer hang
- **Module:** installer — `installer/hris.iss`, `installer/scripts/uninstall-service.ps1`, `installer/scripts/install-service.ps1`, `installer/scripts/setup-database.ps1`.
- **Summary:** Root cause of the upgrade hang: setup copied files while the `HRIS-Backend` service was running (NSSM restarts the executable immediately) and Inno's Restart Manager closed the window with `WM_CLOSE`, which the app answered with a blocking confirmation dialog. `CloseApplications=no` disables that loop; `PrepareToInstall` now runs `uninstall-service.ps1` **before** file copy, which stops/removes the service, waits until it is gone, then force-stops the desktop window, and aborts with a clear message if the service survives (instead of retrying forever). `install-service.ps1` verifies the old service is really removed before re-registering. `setup-database.ps1` no longer deletes an existing MySQL data directory when the service is missing — it refuses and explains, protecting the live `hris` database. `[InstallDelete]` replaces `resources`/`locales` so stale files from older releases do not linger. Recompiled `installer/output/DOTr-HRIS-Setup-1.1.2.exe` (same app payload).
- **Checks:** PowerShell parser clean for all three scripts; `uninstall-service.ps1` returns 0 with no service present; Inno Setup compile succeeded. Not re-run: an actual upgrade over a machine with `HRIS-Backend` installed.
- **DB/breaking changes:** none. Upgrading force-closes the app, so unsaved form input is lost — save before running setup.

## 2026-12-10 — Desktop: splash startup auto-retry and service readiness wait
- **Module:** desktop — `desktop/main.js`.
- **Summary:** Packaged startup no longer fails on the first `sc query HRIS-Backend` result while the service is still `START_PENDING`; `waitForHrisBackendServiceRunning()` polls for up to 30s. `runStartupSequence()` now retries the whole startup up to 3 times automatically before surfacing an error (and the manual Retry button), keeping the splash screen in the loading state instead of dropping straight to retry. Rebuilt `release/win-unpacked` and `installer/output/DOTr-HRIS-Setup-1.1.2.exe`.
- **Checks:** `node -c desktop/main.js` clean; `npm run package:dir` and Inno Setup compile succeeded.
- **DB/breaking changes:** none.

## 2026-12-10 — Installer: post-install launch and optional desktop shortcut
- **Module:** installer — `installer/hris.iss`.
- **Summary:** Added a standard post-install wizard page offering a "Launch DOTr HRIS" checkbox (checked by default) and made the desktop shortcut an optional task ("Create desktop icon"), matching typical installer UX. Removed the obsolete Quick Launch shortcut task. Recompiled `installer/output/DOTr-HRIS-Setup-1.1.2.exe`.
- **Checks:** Inno Setup compile succeeded (DOTr-HRIS-Setup-1.1.2.exe).
- **DB/breaking changes:** none.

## 2026-12-10 — Installer: bootstrap schema + harden service lifecycle
- **Module:** installer — `installer/hris.iss`, `installer/scripts/setup-database.ps1`, `installer/scripts/install-service.ps1`, `installer/scripts/uninstall-service.ps1`, `installer/mysql/schema.sql`, `installer/mysql/seed.sql`.
- **Summary:** Root cause of `HRIS-Backend` never reaching `Running` on new installs: the installer created an empty `hris` database, so `auto-migrate` aborted startup on the first migration referencing the not-yet-existing `personnel` table (`process.exit(1)`), killing the service. Now `setup-database.ps1` imports `schema.sql` (full structure) and `seed.sql` (reference data + `schema_migrations` baseline) into a fresh `hris` DB, so the backend boots and auto-migrate baselines instead of running all migrations. `install-service.ps1` waits for MySQL to be `Running` before depending on it, captures `nssm` output, and waits up to 90s for health. `uninstall-service.ps1` removes the service robustly with an `sc.exe` fallback when `nssm.exe` is already gone. `schema.sql`/`seed.sql` are tracked in git.
- **Checks:** PowerShell syntax parse OK for all three scripts; schema/seed imported successfully into a test DB and packaged backend booted (auto-migrate baselined, `/api/health` reachable); `npm run installer:build` succeeded; installer asset re-uploaded to GitHub Release v1.1.2.
- **DB/breaking changes:** New installs now ship a pre-built schema + reference data instead of an empty database.

## 2026-12-10 — Installer: NSSM availability guard + service install diagnostics
- **Module:** installer — `installer/hris.iss`, `installer/scripts/install-service.ps1`.
- **Summary:** Added a compile-time guard so the installer build fails fast (with a clear message) when `installer/tools/nssm.exe` is missing, instead of silently producing an installer that cannot register the backend service. `install-service.ps1` now verifies NSSM exists before doing anything, records its transcript to `Logs\install-service.log`, checks the exit codes of `nssm install`/`nssm start`, and stops the transcript on success, so a failed service registration is diagnosable instead of leaving the backend absent from Task Manager.
- **Checks:** PowerShell syntax parse OK for `install-service.ps1`; Inno Setup preprocessor guard added (not compiled — rebuild pending user approval).
- **DB/breaking changes:** none.

## 2026-12-10 — Packaged Google sign-in: accept backend port + avoid dev backend attach
- **Module:** desktop — `desktop/main.js`; backend — `backend/utils/googleOAuth.js`.
- **Summary:** Fixed Google sign-in in installed builds: `getDerivedRedirectUris()` now derives redirect URIs for both `APP_FRONTEND_PORT` and `PORT`, so stale installed `.env` files that still set `APP_FRONTEND_PORT=5173` still allow the packaged app's `localhost:5000` redirect. Packaged Electron no longer attaches to a stray dev backend occupying port 5000; it verifies the `HRIS-Backend` Windows service is running and errors out instead of silently depending on the VS Code/dev process. Rebuilt `installer/output/DOTr-HRIS-Setup-1.1.1.exe` (version bumped to 1.1.1 so the in-app updater can detect it).
- **Checks:** `node --check` clean; manual allow-list check accepts both 5173 and 5000 redirect URIs; installer build succeeded.
- **DB/breaking changes:** none.

## 2026-12-10 — Installer: robust MySQL provisioning + backend-first startup
- **Module:** installer — `installer/hris.iss`, `installer/scripts/setup-database.ps1`, `installer/scripts/install-service.ps1`.
- **Summary:** Hardened the clean-install MySQL provisioning branch (previously unverified): wait for the MySQL service and TCP readiness before setting the root password, verify the generated password, and fail loudly with the underlying error instead of leaving a mismatched `.env`. `install-service.ps1` now waits for `HRIS-Backend` to reach `Running` and includes backend error-log tails on failure. Added wizard `StatusMsg` lines so the install clearly progresses database → config → backend service before the app is usable. Bumped installer/app version to 1.1.2 and rebuilt `installer/output/DOTr-HRIS-Setup-1.1.2.exe`.
- **Checks:** PowerShell syntax parse OK for both scripts; `npm run installer:build` succeeded (DOTr-HRIS-Setup-1.1.2.exe).
- **DB/breaking changes:** none.

## 2026-12-10 — Auto-migration on startup
- **Summary:** Backend now runs pending `backend/migrations/migrate_*.js` scripts automatically on startup (`backend/utils/autoMigrate.js`), tracked in a new `schema_migrations` table. Existing databases are baselined on first run; fresh databases run all migrations. Prevents manual migration steps after updates.
- **Key files:** `backend/utils/autoMigrate.js`, `backend/server.js`.

<!-- =====================================================================
     ENTRY ANCHOR — the only place in this file where entries are added.
     Write your new entry on the line directly below this comment block.


     DO NOT: add an entry anywhere else, sort older entries, renumber
     dates, or rewrite/shorten an entry you did not write.

     MERGE POLICY — this file is the designated conflict point.
     Every branch inserts at the same line, so when two branches are merged
     git reports exactly one conflict, here. Resolve it by keeping BOTH
     entry blocks: newest date first, oldest last, one blank line between
     blocks, nothing else changed.      Never delete or merge away your co-worker's entry to make the merge go away — losing an entry is the only unacceptable outcome. Because nobody edits the middle of this file, other files merge cleanly and the conflict stays predictable.
     ===================================================================== -->

### 2026-12-10 — Leave record PDF prints on A4 landscape

- **Module:** frontend — `src/utils/leaveRecordExport.js`, `tests/leaveRecordExport.test.mjs`.
- **Summary:** The leave record PDF export now outputs A4 landscape pages (841.89 × 595.28 pt) instead of the official form's 1008 × 612 pt landscape size. The whole page — including the template letterhead and every continuation page — is scaled uniformly (≈0.835) with `setSize`/`scaleContent`/`translateContent`, the same pattern `serviceRecordForm.js` uses for portrait A4. The form was initially centred vertically; a later entry on the same date top-anchors it so the official header is not pushed down. No table coordinates, column widths, text content or XLSX export changed; the A4 choice was confirmed with the user (landscape over portrait to keep the wide table readable).
- **Checks:** `node --test tests/leaveRecordExport.test.mjs` 12/12 pass, including a new A4 page-size assertion; `npm run build` passes. Full `npm test` is 792/814 with 22 pre-existing failures from the uncommitted working-tree changes, none in the leave-record export suite. Not verified with a physical printout.
- **DB/breaking changes:** none.

### 2026-12-10 — Complete Employee Record includes Leave Record

- **Module:** frontend — `src/utils/employeeExport.js`, `src/utils/exportProfileXLSX.js`, `src/utils/mergeWorkbooks.js`, profile/list export tests.
- **Summary:** Added the Leave Record as the 4th document in the Complete Employee Record (profile All Data + Full Employee Data list), after Suspension/Service order ends with Leave. PDF merge rotates Leave Record pages 90° (`page.setRotation(degrees(90))`) so the paper follows portrait in the merged file while the leave form content/layout stays landscape (A4 landscape page size preserved). XLSX merge adds a Leave Records sheet; `mergeWorkbooks` now merges custom `numFmts` (with id offset) so the leave template's custom format can be combined.
- **Checks:** `profileAllDataPDF` 5/5, `profileXLSX` 10/10, `employeeListExport` 17/17, `xlsxPreview` 3/3, `fullDetailsServiceRecord` 6/6, `npm run build` pass. Full `npm test` had 9 pre-existing unrelated failing test files (leaveDateSelection, leaveInlineEdit, loginPasswordFeedback, pinAutoSubmit, positionManagement, securityPasscodeProgressive, suspensionSectionRestrictions) — unchanged by this work. No physical printout checked.
- **DB/breaking changes:** none.

### 2026-12-10 — Letterhead exports forced to exact A4

- **Module:** frontend — `src/utils/exportTemplatePDF.js`, `tests/exportPreview.test.mjs`.
- **Summary:** The shared letterhead PDF builder now sets every page to exact A4 portrait (595.28 × 841.89 pt) rather than relying on the template's fractionally larger box (595.32 × 841.92). This covers the Personal Information and Suspension exports and every other report on that letterhead. Guard asserts exact A4 dimensions on both PDFs.
- **Checks:** `exportPreview` + `dashboardReport` 63/63, full `npm test` 800/822 with the same 22 pre-existing failures from unrelated working-tree edits, `npm run build` passes. No physical printout checked.
- **DB/breaking changes:** none.

### 2026-12-10 — Letterhead exports use the aligned agency footer

- **Module:** frontend — `src/utils/exportTemplatePDF.js`, `tests/exportPreview.test.mjs`.
- **Summary:** The shared letterhead PDF builder now covers the template's unaligned footer strip and redraws the same four agency contact lines on the report's own table edges: address at `MARGIN.left`, Regional Director centred between the left/right table edges, phone right-aligned, location line below. This gives the Personal Information and Suspension exports (and every other report on this letterhead) the same footer alignment as the Leave Record and Service Record PDFs. The page stamp at y 29.16 is outside the masked band and is unchanged. Guard checks the three part order and boundaries on both personal and suspension PDFs.
- **Checks:** `exportPreview` 10/10, full `npm test` unchanged at 798/820 with the same 22 pre-existing failures from unrelated working-tree edits, `npm run build` passes. No physical printout checked.
- **DB/breaking changes:** none.

### 2026-12-10 — Service Record PDF on A4 with the agency footer

- **Module:** frontend — `src/utils/serviceRecordForm.js`, `tests/serviceRecordForm.test.mjs`.
- **Summary:** Confirmed the Service Record export already writes A4 portrait pages (595.28 × 841.89 pt, existing guard) and added the same agency contact footer the Leave Record PDF carries: address at the left, Regional Director centred, phone at the right, with the location line below, all within the record table's own edges (form x 54–558) and inside the bottom margin. Coordinates are converted from A4 points into the template space because `setSize`/`scaleContent`/`translateContent` run after drawing. The footer repeats on every page, including continuations.
- **Checks:** focused service-record suites 40/40, full `npm test` 798/820 with the same 22 pre-existing failures from unrelated working-tree edits, `npm run build` passes. No physical printout checked.
- **DB/breaking changes:** none.

### 2026-12-10 — Leave record PDF carries the agency footer

- **Module:** frontend — `src/utils/leaveRecordExport.js`, `tests/leaveRecordExport.test.mjs`.
- **Summary:** Added the same agency footer the Personal Information export shows on its letterhead to every page of the leave record PDF. The first line is split into three aligned parts — "A7 Swamp, 3K Building" at the left, "Regional Director" centred, "(074) 661 1481" right-aligned — with "Betag, La Trinidad, Benguet" on the second line at the left. All three use the ledger table's own left/right edges as their boundaries (form x 18.984 to 986.16, converted to A4 space), not the page margins, so the footer lines up with the table; positions are clamped inside those edges so no text spills past the table or paper. It sits inside the 1 inch bottom margin below the certification block; text and placement are converted from A4 space into the template's coordinate space so the existing page transform still applies. Guard checks all four segments, their y position and their left-to-right order on every page of a multi-page export.
- **Checks:** focused export suite 16/16, `npm run build` passes. No DB/breaking changes.

### 2026-12-10 — Certification follows the last leave table

- **Module:** frontend — `src/utils/leaveRecordExport.js`, `tests/leaveRecordExport.test.mjs`.
- **Summary:** The PDF's Date Prepared / Prepared By block now sits one gap below the last table row instead of being pinned to the 1 inch footer. It still moves to its own page only when the table reaches the printable bottom and leaves no room for the signature block. Test updated to measure the gap between the lowest table rule and the certification baseline, and to confirm the block stays above the footer.
- **Checks:** focused export suite 15/15, `npm run build` passes. No DB/breaking changes.

### 2026-12-10 — Leave record PDF row height shared across pages

- **Module:** frontend — `src/utils/leaveRecordExport.js`, `tests/leaveRecordExport.test.mjs`.
- **Summary:** `layoutLeavePages()` now computes one row-height factor for the whole document instead of one per page. The densest page decides it, so a long ledger that spills onto another page keeps the same row height everywhere: previously a 30-entry November 2026 ledger rendered page 1 rows at ~1.2× and the two-row continuation at the 4× cap. Sparse single-page ledgers still expand to the cap. Pagination still uses base heights and reserves room for the certification on the final page. Guard added to compare the smallest record-row gap on both pages of a 30-entry export.
- **Checks:** focused export suite 15/15, `npm run build` passes. No DB/breaking changes.

### 2026-12-10 — Export total rows collapse blank cells

- **Module:** frontend — `src/utils/leaveRecordExport.js`, `tests/leaveRecordExport.test.mjs`.
- **Summary:** The PDF and XLSX TOTAL BALANCE rows now use the same collapsed layout as the on-screen footer: label across A:I, VL balance in J, one spacer over K:M, SL balance in N, one spacer over O:P. The PDF keeps only the six boundaries for those cells (others suppressed on the total row) and centres the label across A:I; the XLSX emits merges `A:I`, `K:M`, `O:P` for each closing row. Both balances stay under their own BALANCE columns, and the XLSX merge-count guard was updated for the two new spacer ranges per year.
- **Checks:** focused export suite 14/14, `npm run build` passes. No DB/breaking changes.

### 2026-12-10 — Leave ledger footer drops blank cells

- **Module:** frontend — `src/components/leave/LeaveLedgerTable.jsx`, `tests/leaveInlineEdit.test.mjs`.
- **Summary:** The on-screen TOTAL BALANCE footer no longer uses six separate blank `<td />` cells. The three columns between the VL and SL balances and the three after SL are now each one `<td colSpan={3} />`, so the SL figure stays under the SL **Balance** column (column 15) instead of drifting into ABS UND W/O PAY. The footer keeps five cells total: label, VL balance, spacer, SL balance, spacer. PDF and XLSX total rows are unchanged. Guard in `tests/leaveInlineEdit.test.mjs` asserts each cell's column span.
- **Checks:** new guard passes; focused leave suite 31/32 with the same pre-existing `PARTICULARS_FIELDS` failure from unrelated working-tree edits. No DB/breaking changes.

### 2026-12-10 — Leave ledger total label shortened

- **Module:** frontend — `src/components/leave/LeaveLedgerTable.jsx`, `src/utils/leaveRecordExport.js`, `tests/leaveRecordExport.test.mjs`.
- **Summary:** The closing row label now reads "TOTAL BALANCE" instead of "Total Balance for the year" in the on-screen ledger, the PDF export and the XLSX export, keeping all three surfaces consistent. The label is centred in its cell on all three: the UI footer cell uses `text-align: center`, the PDF label uses `drawCentered` across the Period column, and the XLSX label gets a centred copy of column A's format. Closing balance values, year grouping and row layout are untouched.
- **Checks:** focused leave-export suite 14/14 pass. No DB/breaking changes.

### 2026-12-10 — Leave record header inside the one-inch top margin

- **Module:** frontend — `src/utils/leaveRecordExport.js`.
- **Summary:** Clarified the top spacing: the header must sit *inside* the 1 inch top margin, not on its lower boundary. `headerMargin` is 20 pt, so the logo/heading starts 20 pt from the page top while the employee name block lands ~84 pt (just past 1 inch) and the ledger table ~129 pt from the top. Side (0.5 in) and footer (1 in) margins, row expansion and certification anchoring are unchanged. Test guard restored to the 14 pt header margin.
- **Checks:** focused suite 14/14, `npm run build` passes. Full `npm test` unchanged (794/816, same 22 pre-existing unrelated failures). No physical printout checked.
- **DB/breaking changes:** none.

### 2026-12-10 — Leave record PDF top margin set to one inch

- **Module:** frontend — `src/utils/leaveRecordExport.js`, `tests/leaveRecordExport.test.mjs`.
- **Summary:** Set the header margin to 1 inch (72 pt) so the official logo/heading block starts at the one-inch top line, matching the 1 inch footer and 0.5 inch side margins. `offsetY` follows from that target, so the header, name block and table move down together; the table still expands to the printable bottom and the certification stays above the footer. Test guard updated from a 14 pt to a 72 pt header margin.
- **Checks:** focused suite 14/14, `npm run build` passes. Full `npm test` result unchanged (794/816, same 22 pre-existing unrelated failures). No physical printout checked.
- **DB/breaking changes:** none.

### 2026-12-10 — Leave record PDF printing margins

- **Module:** frontend — `src/utils/leaveRecordExport.js`, `tests/leaveRecordExport.test.mjs`.
- **Summary:** Set the leave record PDF's printable margins to 0.5 inch (36 pt) on each side and 1 inch (72 pt) at the foot. The A4 fit scale is now derived from the printable width (`width - 2 * sideMargin`) instead of the full page width, so the form is centred inside those side margins; the header margin stays 14 pt. The printable-bottom conversion already drives row expansion and the anchored certification block, so the table and signature now stop above the 1 inch footer. Test helpers now read the page transform's x and y separately.
- **Checks:** focused suite 14/14, including new assertions for the 36 pt side margin and the 1 inch footer; `npm run build` passes. Full `npm test` 794/816 with the same 22 pre-existing failures from unrelated working-tree edits. No physical printout checked.
- **DB/breaking changes:** none.

### 2026-12-10 — Leave record PDF fills the A4 page

- **Module:** frontend — `src/utils/leaveRecordExport.js`, `tests/leaveRecordExport.test.mjs`.
- **Summary:** Tightened the A4 layout so the official letterhead starts 14 pt from the top (was ~48 pt), the employee block and table keep their original form positions, and the leave ledger now uses the printable height down to a 22 pt bottom margin. `layoutLeavePages()` paginates at base row heights against a certification-reserved bottom, then stretches every row and gap on a page by one capped factor (max 4× rows, 1.5× text) so a short ledger expands and a long one continues without shrinking. The certification block is anchored to the bottom margin instead of following a short table directly. Logos, heading text, employee fields, columns, borders, blue year rows, balances and the XLSX export are unchanged; 42 entries now use two pages instead of three.
- **Checks:** focused suite 14/14 (new guards for header margin, expanded rows and near-bottom content; multi-page assertion updated to 2 pages), `npm run build` passes. Full `npm test` 794/816 with the same 22 pre-existing failures from unrelated working-tree edits. No physical printout checked.
- **DB/breaking changes:** none.

### 2026-12-10 — Leave record PDF header moved to the top of the A4 page

- **Module:** frontend — `src/utils/leaveRecordExport.js`, `tests/leaveRecordExport.test.mjs`.
- **Summary:** Corrected the A4 conversion so the scaled form is top-anchored instead of vertically centred. `PDF_A4_PAGE.offsetY` is now `height - sourceHeight * scale` (~84.13 pt) rather than half of that (~42.07 pt), which pulled the official letterhead up from ~90 pt to ~48 pt below the page top on every page. Letterhead content, logo images, heading text, employee fields, table coordinates and the A4 landscape page size are unchanged; the slack from fitting the wide form by width now sits below the table, not above the header. No HTML/preview-only change.
- **Checks:** new guard parses the logo's transformed `cm` and page transform and asserts the header top margin stays under 60 pt on every page of a 3-page export (old value 90.4 pt failed it); focused suite 13/13, `npm run build` passes. No physical printout checked.
- **DB/breaking changes:** none.

### 2026-12-10 — Packaged Google sign-in: use localhost origin + robust redirect allow-list

- **Module:** desktop — `desktop/main.js`; backend — `backend/utils/googleOAuth.js`.
- **Summary:** Packaged admin builds now load the UI from `http://localhost:<PORT>/` instead of `http://127.0.0.1:<PORT>/`, so the Google redirect URI sent by the frontend matches the `localhost:5000` URI already registered in Google Cloud Console for dev builds (no new Console registration needed). `getAllowedRedirectUris()` now also derives the standard loopback redirect URIs (localhost and 127.0.0.1, ports from `PORT`/`APP_FRONTEND_PORT`, plus `APP_BASE_URL`) in addition to any configured list, so stale installed `.env` files no longer cause "Invalid Google redirect URI configuration." Rebuilt `release/win-unpacked` and `installer/output/DOTr-HRIS-Setup-1.0.0.exe`.
- **Checks:** `node --check` clean; `node tests/...` not applicable; simulated allow-list accepts both localhost and 127.0.0.1 redirect URIs with empty configured list; `npm run package:dir` and `npm run installer:build` succeeded.
- **DB/breaking changes:** none.

### 2026-12-10 — Packaged distribution: robust frontend serving + exclude secrets from installer

- **Module:** backend — `backend/app.js`; packaging — `package.json` (`build.extraResources`); dev — `backend/nodemon.json`.
- **Summary:** `backend/app.js` now resolves the built frontend (`frontend/dist`) from several candidate locations (dev layout, `resources/frontend/dist`, `resources/app/frontend/dist`) and logs which one it serves, so a packaged install that previously returned "Cannot GET /" now serves the UI reliably. electron-builder's backend `extraResources` entry now filters out `.env`, `.env.local`, `.env.test` and `.env.aiven`, so dev database/Google secrets are no longer shipped inside the installer. `backend/nodemon.json` now watches `.env`/`.env.local`, so the dev backend auto-restarts when env vars (including Google OAuth) change. Rebuilt `release/win-unpacked` and `installer/output/DOTr-HRIS-Setup-1.0.0.exe`.
- **Checks:** simulated packaged run served `/` with HTTP 200 and logged `Serving frontend from .../resources/frontend/dist`; verified `release/win-unpacked/resources/backend/.env*` now contains only `.env.example`; `npm run package:dir` and `npm run installer:build` succeeded.
- **DB/breaking changes:** none.

### 2026-12-09 — Desktop splash: verify server port, DB port and connection; fix Google sign-in for packaged builds

- **Module:** desktop — `desktop/main.js`; backend — `backend/app.js`, `backend/config/db.js`; frontend — `frontend/src/App.jsx`; installer — `installer/config/.env.template`.
- **Summary:** Packaged startup now verifies the server port, the database port, and the database connection before showing the UI: `/api/health` returns `{ ok, database: { ok, host, port, name } }`, `db.js` defaults `DB_PORT` to 3306 when unset, and the splash screen reports each step and fails with a clear message if any step fails. A frontend connectivity guard in `App.jsx` pings `/api/health` every 15s and shows a red banner when the backend/database is unreachable. Google sign-in in packaged builds was failing with "Invalid Google redirect URI configuration." because the app is served from `127.0.0.1:5000` while the allow-list only had `localhost:5000`; added the `127.0.0.1` variants to the installed `.env` and the installer template.
- **Checks:** packaged backend returned health ok with database connected; `/api/auth/google?redirect_uri=http://127.0.0.1:5000/...` now redirects to Google instead of 400; `npm run build:frontend`, `npm run package:dir` and `npm run installer:build` succeeded.
- **DB/breaking changes:** none.

### 2026-12-09 — Desktop shell: packaged builds are attach-only and load the UI from the backend origin

- **Module:** desktop — `desktop/main.js`; backend — `backend/app.js`; docs — `DEPLOYMENT_GUIDE.md`.
- **Summary:** Packaged (non-dev) builds no longer spawn or stop a backend process: `ensureBackendStartedOrReady` only waits for/attaches to the already-running HRIS-Backend service and reports an error if it never becomes ready, so schedulers cannot run twice. The main window now loads `http://127.0.0.1:<PORT>/` in production (and the resolved server URL in client mode) instead of `loadFile(frontend/dist/index.html)`, matching the guide's single-origin invariant. `backend/app.js` serves `frontend/dist` with an SPA fallback when the build output exists, so the backend origin actually returns the UI.
- **Checks:** `node -c` on both files; backend started and `/api/health` returned `{"ok":true}` and `/` returned the built `index.html`; existing backend tests `sessionGuard` and `permissionEnforcement` still pass.
- **DB/breaking changes:** none.

### 2026-12-09 — Position forms: salary grade can no longer go negative

- **Module:** frontend — `components/position-history/PositionCreateModal.jsx`, `components/position-history/PositionEditDrawer.jsx`, `tests/positionCreate.test.mjs`; docs — `FRONTEND_GUIDE.md`.
- **Summary:** Both position forms (Add Position and the plantilla editor) used `type="number"` for Salary Grade, which still accepted `-`, `+`, `e` and `.` and let the spinner step below 1. The field now carries `min=1 max=127 step=1` and rejects those keys in `onKeyDown`; the existing `validatePositionEdit` and server `positionCreateRules`/`positionUpdateRules` bounds are unchanged. Position Title intentionally stays a catalog dropdown: `plantilla_information.position_id` is a foreign key to the `positions` table, and no runtime lookup-write API exists.
- **Checks:** frontend `node --test tests/positionCreate.test.mjs tests/positionEdit.test.mjs` 12/12.
- **DB/breaking changes:** none.

### 2026-12-08 — Delete positions, and the Application Lock on every position write

- **Module:** backend — `controllers/positionHistoryController.js` (`deletePosition`, `plantillaReferenceCounts`), `routes/positionHistoryRoutes.js` (`DELETE /positions/:plantillaId`, passcode guard on `POST /positions`), `tests/positionCreate.test.js`, `tests/positionEdit.test.js` (the "no DELETE" assertion is now scoped to the updater); frontend — `pages/PlantillaPositions.jsx` (admin-only Actions column, delete confirmation), `components/position-history/PositionCreateModal.jsx` and `PositionEditDrawer.jsx` (passcode dialog before saving), `api/positionHistoryApi.js`, `styles/pages/PlantillaPositions.css`, `tests/positionCreate.test.mjs`; docs — `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `SECURITY_RULES.md`, `PROJECT_KNOWLEDGE.md`, `TASK_TRACKER.md`.
- **Summary:** Position Management can now delete a plantilla item, and all three position writes require the Application Lock. `DELETE /api/positions/:plantillaId` is admin-only and passcode-gated; it locks the row, counts references in `official_employment`, `service_record` (voided ones included) and `position_history_manual`, answers `409 { error, references }` while anything points at it, and otherwise removes only that `plantilla_information` row and audits `deleted position`. `POST /positions` gained the same `requirePasscodeForDestructiveAction` guard. The create modal and the edit drawer validate first, then confirm through `SecurityPasscodeConfirmDialog` and pass the verified passcode into the API call — which also repairs the editor's save: `PUT /positions/:plantillaId` already required `body.passcode`, but the drawer never sent one, so every save was refused with `400 Enter your application lock passcode.`
- **Checks:** backend `node --test tests/positionCreate.test.js tests/positionEdit.test.js` 13/13; frontend `node --test tests/positionCreate.test.mjs tests/positionEdit.test.mjs` 11/11; scoped ESLint clean; `npx vite build` succeeds. Live-DB guard check: item 1 (2 employment rows) reports a 409 path, an unreferenced item deletes inside a transaction and rolls back cleanly, table stays at 150 rows. UI not clicked through in a browser.
- **DB/breaking changes:** none — no schema or migration change. New API route `DELETE /api/positions/:plantillaId`; `POST /api/positions` now also requires `passcode` in the body (clients must send it).

### 2026-12-08 — Admin can add new plantilla positions from Position Management

- **Module:** backend — `controllers/positionHistoryController.js` (`createPosition`, `getPositionCreateOptions`, `plantillaItemExists`), `routes/positionHistoryRoutes.js`, `middleware/validators.js` (`positionCreateRules`), `middleware/permissions.js` (`requireAdmin`); frontend — `components/position-history/PositionCreateModal.jsx` (new), `pages/PlantillaPositions.jsx`, `api/positionHistoryApi.js`, `styles/pages/PlantillaPositions.css`; tests — `backend/tests/positionCreate.test.js` (new), `frontend/tests/positionCreate.test.mjs` (new), `backend/tests/positionEdit.test.js` (the "no INSERT" assertion is now scoped to the updater); docs — `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `TASK_TRACKER.md`.
- **Summary:** Position Management gains an admin-only **Add Position** button opening a modal for a new plantilla item (item number, plantilla year, salary grade, position title and the optional lookups). `POST /api/positions` applies the same schema bounds as the editor, checks every foreign key and the `UNIQUE(position_id, item_number, plantilla_year)` triple inside a transaction (400 / 409 instead of a MySQL 500), inserts only existing `plantilla_information` columns, audits `added position` and returns the created row; `GET /api/positions/options` supplies the dropdowns for a row that does not exist yet. The route uses `requireAdmin` rather than `requirePermission('plantilla','create')` because every role's default set currently grants plantilla `full`. Creation never writes employee, service-record or holder data, so a new item starts Vacant. The position dropdowns deliberately omit `ComboField`'s opt-in `showChevron`: the field is already the dropdown trigger, and the extra chevron rendered as a stray bar under each input in this modal layout — removed from both the create modal and the shared `PositionEditDrawer` so the two forms match.
- **Checks:** backend `node --test tests/positionCreate.test.js tests/positionEdit.test.js` 10/10; frontend `node --test tests/positionCreate.test.mjs tests/positionEdit.test.mjs` 9/9; scoped ESLint clean on every touched frontend file; `npx vite build` succeeds (chunk-size warning only). Repo-wide `npm run lint` still reports the pre-existing 114 errors in untouched files. Not clicked through in a browser.
- **DB/breaking changes:** none — no schema change or migration; the existing table and constraints are used.

### 2026-12-08 — Documentation corrected against code and live schema; cleanup audit recorded

- **Module:** docs — `README.md`, `CURRENT_STATE.md`, `TASK_TRACKER.md`, `PRODUCTION_PLAN.md`, `PROJECT_KNOWLEDGE.md`. No application code changed.
- **Summary:** the full-repo audit corrected claims that had drifted: README no longer says "no role-based authorization exists" (roles were added 2026-12-03 and `requirePermission`/`requireAdmin` guard employee, certificate, activity-log, backup and position routes), its test-file counts are 124 frontend / 71 backend (were 107 / 61), CURRENT_STATE is re-dated 2026-12-08 with the permission system, admin-only backups, emailed notifications, the verified leave-ledger migrations and the `suspensionCompletion` suite no longer reproducing; TASK_TRACKER closes B-009 (real backup backend), opens B-014 (restore) and B-015 (repo cleanup), and drops the "no role middleware" claim from F-003 and the "not applied" note from F-008; PRODUCTION_PLAN's status line now separates what exists (Electron shell, backups) from what does not (packages, service install, restore). PROJECT_KNOWLEDGE records the drift and the unused-dependency/asset inventory.
- **Checks:** `node docs/check-docs.mjs`; schema facts read with `SHOW COLUMNS` against `hris`; dependency references checked by repo-wide grep (no removal performed).
- **DB/breaking changes:** none.

### 2026-12-08 — Removed the dead birthday pre-check guard

- **Module:** backend — `utils/birthdayNotificationJob.js`; docs — `PROJECT_KNOWLEDGE.md`.
- **Summary:** `hasBirthdayNotificationToday()` was never called and was not exported — dead code left over from when the birthday job produced one notification for everybody. Birthdays are deduplicated per person (`dedup_key = birthday:<date>:<personnel_id>`), so a sweep-level "has any birthday been notified today?" check would be wrong: it would suppress a birthday recorded later the same day. The function was deleted instead of reconnected. `downloadCloudBackup()` (`utils/driveService.js`) was deliberately left untouched — it is the primitive the planned restore feature needs. `hasRecentExecution()` (`utils/notificationService.js`) is also unreferenced and was left in place.
- **Checks:** `node --test tests/notificationEmail.test.js tests/birthdayNotificationPronoun.test.js` — 12/12 pass; `node --check` on the edited job; both modules load; no remaining references.
- **DB/breaking changes:** none.

### 2026-12-08 — Automatic HR notifications are emailed to the office

- **Module:** backend — `utils/notificationEmail.js` (new), `utils/mailer.js` (exports `sendMail`), `utils/birthdayNotificationJob.js`, `utils/contractEndNotificationJob.js`, `utils/contractSeparationJob.js`, `utils/suspensionEndNotificationJob.js`, `utils/optionalRetirementNotificationJob.js`, `utils/mandatoryRetirementJob.js`; config — `backend/.env.example`; tests — `tests/notificationEmail.test.js` (new); docs — `BACKEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** the automatic reminders that previously existed only in the Notification Center (birthdays, contract ended, contract expiration, suspension ended, optional retirement eligibility, mandatory retirement archiving) are now also emailed. Each job sends ONE digest per sweep — the birthday sweep no longer means one message per employee — through the existing Gmail/SMTP configuration, and records `summary.emailed`. Recipients default to every active account (matching the in-app fan-out) and can be pinned to a shared mailbox with `NOTIFICATION_EMAIL_RECIPIENTS`. The in-app notification is still created first, so the Notification Center remains the source of truth; email delivery is best-effort and never throws, so a broken SMTP setup cannot fail a maintenance sweep.
- **Duplicate delivery is suppressed:** every job skips the email when its `createNotification()` came back as a dedup no-op, and `uq_notifications_dedup_key` is unique in the schema, so a restart, a concurrent sweep or the manual maintenance trigger cannot mail the same digest twice. This matters most for birthdays — that job has no "already notified today" pre-check and runs hourly, so without the guard it would re-mail every celebrant all day (regression test: a repeated birthday sweep emails once). A digest with no records is never sent (`no_items`), so a caller that finds nothing cannot mail a blank reminder.
- **Checks:** `node --test tests/notificationEmail.test.js tests/birthdayNotificationPronoun.test.js tests/contractSeparation.test.js tests/mandatoryRetirement.test.js tests/suspensionCompletion.test.js tests/notificationLifecycle.test.js` — 42/42 pass (MySQL-backed suspension suite included). All patched modules load. Schema read-only check: `uq_notifications_dedup_key` is `NON_UNIQUE=0`.
- **DB/breaking changes:** none (no schema or route change).

### 2026-12-07 — Backup & Restore is admin-only again (server guard restored, page hidden for non-admins)

- **Summary:** `routes/backupRoutes.js` had its `router.use(requireSession, requireAdmin)` guard commented out as `// TEMP DEBUG`, leaving create/delete of local backups, Drive connect/disconnect, and cloud upload/delete open to any signed-in user. The guard is restored, so non-admins now get `403 Admin access required.` and signed-out requests `401 Not signed in.`. The frontend matches: `/settings/backup-recovery` sits behind `AdminRoute` (non-admins are redirected to `/dashboard`) and the "Backup & Restore" nav entry is hidden unless the account role is `admin`, instead of offering a page that can only answer 403. Both admin accounts still share the one local backup folder and the one connected Google Drive — behavior unchanged for admins.
- **Key files:** `backend/routes/backupRoutes.js`, `backend/tests/permissionEnforcement.test.js`, `frontend/src/routes/index.jsx`, `frontend/src/pages/SettingsPage.jsx`, `frontend/tests/settingsNavigation.test.mjs`.
- **DB/breaking changes:** None. Behavior change: non-admin and signed-out callers of `/api/backups*` are now rejected (403/401).

### 2026-12-07 — Dev server: nodemon no longer restarts on backup/Drive storage writes

- **Summary:** `npm run dev` runs `nodemon server.js` with `watch: *.*`, so writing/deleting `backend/storage/*` (Drive `drive-token.json`, `drive-disconnected.flag`, and every `storage/backups/BKP-*.json` manifest) restarted the API mid-request. Disconnecting or reconnecting Google Drive killed the OAuth callback (`ERR_CONNECTION_RESET`) and creating a backup bounced the server. Added `backend/nodemon.json` ignoring `storage/**` and `logs/**`, and renamed the Drive token/flag to **dot-named** files (`.drive-token.json`, `.drive-disconnected.flag`) which nodemon ignores by default — so the fix applies even to a dev server started before `nodemon.json` existed. The pre-move `storage/drive-token.json` is still read once, so an existing connection survives. The login page's Google availability check no longer reports "Google sign-in is not configured" when the request fails because the API is momentarily down — it retries after 2 s instead of sticking the banner.
- **Key files:** `backend/nodemon.json`, `backend/utils/driveService.js`, `backend/tests/nodemonIgnore.test.js`, `frontend/src/pages/LoginPage.jsx`, `frontend/tests/loginGoogleStatus.test.mjs`.
- **DB/breaking changes:** None (dev tooling only; `npm start` was never affected).

### 2026-12-07 — Filters: civil status on COS/JO + Employees; position level on Plantilla

- **Summary:** Added a Civil Status filter to the Contract of Service / Job Order page (frontend-only, data already available) — state, filtering, options, active chip, reset, toolbar dropdown + advanced panel group. Added a Position Level filter to the Plantilla Positions page. Added a Civil Status filter to the Employees page end-to-end: backend `employeeFilterClause` now supports `civilStatus` query param, and the frontend gained state, URL sync, filterKey, chips, reset, advanced panel group, and a toolbar dropdown (options: Single/Married/Widowed/Separated/Divorced). Backend inList uses `p.civil_status`.
- **Key files:** `backend/controllers/employeeController.js`, `frontend/src/pages/ContractofService.jsx`, `frontend/src/components/contracts/ContractofServiceToolbar.jsx`, `frontend/src/pages/PlantillaPositions.jsx`, `frontend/src/utils/plantillaPositions.js`, `frontend/src/pages/Employees.jsx`, `frontend/src/components/employees/EmployeeToolbar.jsx`.
- **DB/breaking changes:** None.

### 2026-12-07 — Frontend: CSP updated to allow PDF preview (blob/data frames)

- **Summary:** PDF preview iframes using `blob:` URLs were blocked by the Content-Security-Policy meta tag (`default-src 'self'` with no `frame-src`), so previews rendered blank. Added `frame-src`/`child-src`/`object-src`/`media-src`/`worker-src` allowing `'self' blob: data:` to `frontend/index.html` (and rebuilt `frontend/dist`). Fixes certificate/cos/export PDF previews. No backend change.
- **Key files:** `frontend/index.html`, `frontend/dist/index.html`.
- **DB/breaking changes:** None.

### 2026-12-07 — Desktop: Electron client mode (thin client to remote HRIS server)

- **Summary:** Added a "client mode" to the Electron desktop shell so a second desktop can run the same packaged app as a thin client that connects to the admin desktop's backend over a hotspot/LAN, instead of spawning its own backend/database. The admin app now broadcasts its URL over UDP (port 41234) and the client auto-discovers it within 8s (no hardcoded IP); `HRIS_SERVER_URL` env var overrides discovery. When in client mode the app skips backend spawn and the frontend uses the resolved URL as its API base. Exposed `desktopAPI.serverUrl` via preload (sync IPC) and made `frontend/src/api/apiBase.js` prefer it. Documented the mode in `PRODUCTION_PLAN.md`. Google OAuth is not reliable in client mode because the admin IP can vary per hotspot session; use email/password login.
- **Key files:** `desktop/main.js`, `desktop/preload.js`, `frontend/src/api/apiBase.js`, `docs/PRODUCTION_PLAN.md`.
- **DB/breaking changes:** None.

### 2026-12-07 — Roles & Permissions: dedicated Archive & Trash Bin categories
- `backend/utils/permissions.js`: moved `archive`/`restore`/`delete` out of the generic record page groups into dedicated "Archive & Trash Bin" (employees/contracts) and "Archive" (plantilla) page groups so archive/trash restore and purge permissions are discoverable instead of buried under Employee/Personnel/Position Records.
- `frontend/src/components/UserPermissionsDrawer.jsx`: module search now also matches page labels and action labels, making permission toggles easier to find.
- **DB changes:** none.

### 2026-12-06 — Plantilla Add form review step now shows all entered details
- `frontend/src/components/Addform.jsx`: the Review Registration step now displays the full set of personal fields the user entered (maiden name, civil status, date of birth, birthplace, eligibility, employment status, email, mobile, residential address) and the remaining plantilla assignment details (item year, code, area type, position level, P/P/A, operating unit) instead of only the previous subset.
### 2026-12-06 — Leave Particular Date Selection: single-column layout + ledger-month pinning
- `frontend/src/components/LeaveDateSelection.jsx`: calendar now opens pinned to the selected ledger row's period (already via `ledgerMonthYear`); previous/next month navigation disabled so it cannot leave that month.
- `frontend/src/styles/components/LeaveDateSelection.css` and `LeaveParticularSidebar.css`: body switched from two-column flex to a single column; calendar column and particulars section now full width; particular buttons laid out horizontally with wrapping.
- `backend/controllers/leaveController.js`: vacation-leave earned-credit validation message now says "must match the reference" instead of "Table III".
- **DB changes:** none.

### 2026-12-05 — ProfileHeader permission-gated actions: disabled instead of hidden + hover reasons
- `frontend/src/components/ProfileHeader.jsx`: the Suspension/Remove Suspension action is now shown disabled (grayed) rather than hidden when the account lacks `createSuspension`/`removeSuspension`, matching the other permission-gated actions. Permission-disabled buttons now display a hover message explaining the missing permission (via the shared suspension-wrap tooltip), consistent with the suspension-active and service-record-required messages.
- `frontend/src/styles/pages/EmployeeProfile.css`: grid placement added for the new suspension-wrap variants so layout is unchanged.
- **DB changes:** none.

### 2026-12-05 — Require application lock passcode for all admin actions
- Backend `adminRoutes.js`: all mutating endpoints (delete user, status change, permissions save/reset, role change) now run through `requirePasscodeForDestructiveAction`, so `req.body.passcode` is re-verified server-side against the admin's stored hash with the shared lockout.
- Frontend `adminApi.js`: passcode forwarded in the request body for the above endpoints.
- Admin UI: delete/status actions and permissions save/reset/role change now confirm through `SecurityPasscodeConfirmDialog` (passcode required) instead of a plain confirm dialog.
- **DB changes:** none.

### 2026-12-05 — Remove post-unlock "Continue as" dialog
- `frontend/src/components/SecurityPasscodeGate.jsx`: removed the admin-only "Continue as" choice (Administrator Page vs Dashboard) shown after unlocking the application lock; the gate now simply resumes the mounted page. Admin access to `/admin` is unchanged via routing/sidebar.
- **DB changes:** none.

### 2026-12-05 — Single concurrent session per account
- Added `current_session_id` column to `users` (`migrate_user_current_session.js`, applied to `hris` and `hris_test`) and session-tracking helpers in `backend/utils/sessionStore.js` (`hasActiveSession`, `setUserCurrentSession`, `clearUserCurrentSession`).
- `/api/auth/login` blocks a second login while an active session exists (HTTP 409 `ALREADY_LOGGED_IN`); the other device must sign out first. Same rule applies to the Google OAuth callback (redirects with `?google=already_logged_in`). No take-over/force path. Logout, password reset, password change, and admin user deletion/status changes keep `current_session_id` in sync and revoke sessions as before.
- Frontend `LoginPage` shows an “Already signed in elsewhere” notice (no action button); `authApi.login`/`startGoogleAuth` no longer accept a `force` flag.
- `rememberMeSession.test.js` updated for the single-session (forced legacy cleanup) flow.
- **Behavior change:** an account can no longer be used from two devices at once; the in-progress session on the other device is protected unless explicitly taken over.

### 2026-12-05 — Convert heuristic permission inference to explicit per-route guards
- `backend/routes/employeeRoutes.js` and `backend/routes/positionHistoryRoutes.js` no longer mount `enforceEmployeePermissions`/`enforcePlantillaPermissions` router-wide. Each route now declares its guard explicitly via `requirePermission(module, action)`, matching the permission the heuristic previously inferred (including body-dependent service-record POST, which still uses `enforceEmployeePermissions` mounted on that single route).
- `enforcePlantillaPermissions` removed from `backend/middleware/permissions.js`; `enforceEmployeePermissions` retained for the dynamic service-record case. `reports` leftover removed from `ROLE_LEVELS`.
- `permissionCoverage.test.js` strengthened: asserts no router-wide heuristic mount and that every route in the two converted routers carries a permission guard.
- `leaveLedgerDelete.test.js` route assertion updated to include the new guard.
- **Behavior changes:** none — effective access identical; enforcement is now declarative/auditable instead of path/method pattern-matched.

### 2026-12-05 — Permission coverage cleanup (remove dead toggles)
- Removed permission actions that were declared in `MODULES` and shown in `UserPermissionsDrawer` but never enforced anywhere on the backend: `employees.updateEmploymentStatus`; `employees.suspensionsAdd/Edit/Delete` (mutations already gated by `createSuspension`/`updateSuspension`/`deleteSuspension`); `contracts.renewContract`/`endContract` (folded into `contractDecision`); `system.archiveView/Restore`, `trashView/Purge` (archive/trash are gated by `employees.*`); and the entire `reports` module (dashboard stats gated by `employees.view`).
- `UserPermissionsDrawer` ACTION_LABELS cleaned up to match; the panel no longer offers toggles that do nothing.
- `activityLogRoutes`: `POST /activity-logs/preview` now requires `system.historyView` (was session-only).
- Added `backend/tests/permissionCoverage.test.js`: fails if any declared action is unused in backend source, or if a route file lacks `requireSession`. Guards against future dead toggles.
- **DB/behavior changes:** none — effective access unchanged; only lying UI toggles removed.

### 2026-12-05 — Harden permission defaults against missing/unknown roles
- `defaultPermissions(role)` in `backend/utils/permissions.js` now falls back to the `user` role levels (full access) instead of the nonexistent `staff` entry, which previously crashed (`Cannot read properties of undefined`) when a user record had no/unknown role. `mergePermissions`/`loadEffectivePermissions` are now safe for roleless accounts.
- `backend/tests/auditAttribution.test.js` account fixture gained `role: 'user'`.
- `backend/tests/helpers/fakePasscodeDb.js` now returns an empty override set for `user_permissions` SELECTs, so permission-gated routes (e.g. history purge) resolve to role defaults under test.
- **DB changes:** none.

### 2026-12-05 — User permissions stored as sparse overrides
- `PUT /admin/users/:id/permissions` now persists only rows whose `allowed` value differs from the role default (`backend/routes/adminRoutes.js`), instead of writing all ~80 module/action rows per user. Effective permissions are unchanged (defaults still applied by `mergePermissions`); the table now holds genuine restrictions/grants only.
- Added `backend/migrations/migrate_user_permissions_sparse.js` to purge redundant default-matching rows (allowed=1, since both roles default to full access). Run on `hris` (78 rows removed) and verified on `hris_test` (0 rows).
- Updated `docs/DATABASE_GUIDE.md` (user_permissions now described as sparse overrides).
- **DB changes:** data cleanup only (no schema change); effective permissions unchanged.

### 2026-12-05 — HR maintenance execution log retention + stale-run reconciliation
- Added `backend/utils/hrMaintenanceCleanupJob.js`: a daily scheduler that (a) marks `hr_maintenance_executions` rows stuck in `running` for more than 2 hours as `failed` (stale/interrupted runs no longer accumulate), and (b) prunes execution rows older than 90 days (details cascade via FK). Retention window and interval are env-configurable (`HR_MAINTENANCE_RETENTION_DAYS`, `HR_MAINTENANCE_CLEANUP_INTERVAL_MS`, `HR_MAINTENANCE_STALE_RUNNING_HOURS`).
- Wired the scheduler into `backend/server.js` (runs once on startup, then daily).
- No schema/DB changes; no business records affected (telemetry only). Manual passcode-gated purge of maintenance runs is left as an optional follow-up.

### 2026-12-05 — Suspension guard finalized: dateless/personal writes allowed; previous records granular
- Finalized the suspension restriction guard per policy: suspension now only blocks dated personnel writes inside the window; dateless/profile/personal/contact writes are always allowed.
- Backend `updateEmployee`/`updateContractEmployee` no longer call `rejectActiveSuspension`; personal and contact boxes in `EmployeeProfile.jsx` de-gated (save + edit).
- `addPreviousServiceRecord` now blocks only records whose date range overlaps the suspension window; records outside remain insertable.
- `updateServiceRecord` also blocks when the corrected end date falls inside the window.
- Leave ledger delete remains all-or-nothing; service-record add (new appointment) remains fully blocked.
- **DB changes:** none.

### 2026-12-05 — Suspension restrictions made granular (service records, leave ledger)
- Active suspension no longer freezes every write. `suspensionGuard` gained `getActiveSuspension`, `isDateInSuspension` and `isRangeInSuspension` so callers can test a specific record/period against the suspension window.
- Service records: `appendServiceRecord` (add) stays blocked while suspended; `updateServiceRecord`/`voidServiceRecord` now allow correcting records dated before the suspension start and block records on/after it (missing record under suspension is treated as blocked).
- Leave ledger: create/update are blocked only when an entry's period overlaps the suspension window; delete stays blocked while any suspension is active. Empty/invalid attempts during suspension are reported as suspension-restricted (409) rather than validation errors.
- Frontend: `ServiceRecordTable` and `LeaveLedgerTable` now enable Edit on rows dated before the suspension (and on leave entries outside the window) while keeping Add disabled; suspension start/end are forwarded from `EmployeeProfile`.
- Tests updated to the granular expectations (`suspensionSectionRestrictions`, `leaveInlineEdit`).
- **DB changes:** none.

### 2026-12-05 — Leave ledger VL/UT day persistence (leave)
- `employee_leave_ledger` gained two informational PARTICULARS day columns, `vl_days` and `ut_days` (DECIMAL(10,3) NULL), via `migrate_leave_ledger_vl_ut_days.js`; the frontend already sent `vlDays`/`utDays` but they were dropped, so Leave Record Details always showed "—".
- `leaveController.js`: `PARTICULARS_DAYS` now includes `vlDays`/`utDays`; `ledgerSelect`, the create INSERT, both edit UPDATEs and the audit old/new values carry them; `buildLedgerView` maps `vlDays`/`utDays`.
- Removed unused frontend API wrappers `getLeaveLedgerSummary` and `createEmployeeLeaveAccrual` from `frontend/src/api/leaveApi.js`.
- Rebalanced the ledger column widths (particulars 3% ×6 + 4% Others, actions 5%) to sum to 100; updated `tests/leaveInlineEditTarget.test.mjs` accordingly.
- **DB changes:** new columns `vl_days`, `ut_days` on `employee_leave_ledger` (additive, idempotent migration).

### 2026-12-04 — Roles & Permissions (auth) — fix
- `sanitizeUser` now passes through the computed `permissions` field, so `/auth/me` and `/login` actually deliver effective permissions to the frontend (previously dropped, so per-user permission gating never took effect).
- `AccountContext`/`normalizeAccount` now retain `permissions`.
- Admin accounts can now be demoted to `user` (except the last admin or yourself); previously all admin accounts were locked from any role change.
- `UserPermissionsDrawer` now allows restricting permissions for admin accounts too (toggles/save/reset enabled); admin defaults to full access but individual actions can be turned off. Role dropdown enabled for admins (demotion possible).
- Added a new `system` permission module (Archives, Trash Bin, History/Audit Logs) so those pages are restrictable; wired `historyView`/`historyPurge` enforcement to `/api/activity-logs` (purge still re-verifies passcode). Trash/archive remain gated by existing delete/archive/restore actions.
- Added a `settings` permission module (retirement, leave entitlements, leave accruals) and wired enforcement; wired certificate history endpoints to existing certificates permissions. Audited features vs. permissions: personal account/security routes intentionally left un-restricted.
- Fixed "view only" not actually viewing: a granted generic `view` now implies every `*View` action (backend `hasPermission` + frontend `usePermission`), so legacy "view only" rows and the view-only preset can load service records, leave ledger, certificates, etc. `accessLevelFromPermissions` classifies such accounts as `viewer`.
- Extended permission gating to write surfaces: ServiceRecord add, EmployeeProfile personal/contact edit, ContractServiceProfile COS info edit + contract record edit/delete, LeaveLedgerTable/LeaveRecordsTab, PositionHistoryDetail add previous holder, PlantillaPositionDetail section edit, Archive/Trash restore & purge actions, CertificateHistory delete. These actions are now disabled (grayed out, unclickable) rather than hidden, consistent with the existing ProfileHeader pattern.
- Key files: `backend/middleware/auth.js`, `backend/routes/adminRoutes.js`, `frontend/src/api/accountApi.js`, `frontend/src/components/UserPermissionsDrawer.jsx`.
## 2026-12-04 — Leave ledger column widths, full-month period and wrapping date chips

- **Module:** frontend `components/LeaveLedgerTable.jsx`, `components/LeaveDateRangePicker.jsx`, `utils/leaveCredit.js`, `utils/leaveParticulars.js`, `styles/components/LeaveRecords.css`, `tests/leaveInlineEdit.test.mjs`.
- **Summary:** Rebalanced the ledger's 16 columns (Period 11%, PARTICULARS 4.4% ×5, VL/SL 6% ×8, Date & Action 14%, actions 5% — still summing to 100) so the Date & Action column has room for its content while the final action column shrinks to just the save/cancel pair (`leave-actions` padding cut to 2px). The Period cell now renders **one consolidated full-month label** ("August 1 – 31, 2026") via the new `fullRangeLabel()` in `utils/leaveCredit.js`, replacing the separate month heading plus abbreviated range, and it wraps/centres instead of overflowing; the range-picker trigger uses the same label and wraps inside its cell. Date & Action chips no longer truncate with an ellipsis: each particular shows all of its selected dates (`formatIsoLabel`, full month) on its own wrapping line, and the shared remark wraps too (`overflow-wrap: anywhere`), so nothing is clipped. The now-unused `compactDateSummary()` helper and the `.leave-period-range` style were removed. No date-selection, calculation, payload or Save/Cancel behaviour changed. Follow-up: the separate "Earned x.xxx" readout under the Period trigger was removed at the user's request — the credit still shows in the picker popup's summary and still fills the earned columns; `.leave-range-readout` is gone. The **Leave Particular Date Selection** followed: it is now an anchored popover like the covered-period calendar instead of a full-screen modal — no dimming overlay, no backdrop blur (`backdrop-filter` removed), positioned beside the calendar-icon trigger with viewport clamping (below when there is room, above otherwise), closing on outside click or Escape, with the ledger still visible behind it; `LeaveLedgerTable` tracks the trigger element in `particularAnchor` and passes it as `anchorEl`. The popover was then scaled down: maximum width 1100px → **860px** (height ≤620px), calendar day cells 40px → **30px** with 4px grid gaps and 26px nav buttons, and the sidebar 33% → **29%** with smaller buttons, inputs, progress pills and 9–11px text, so the whole picker reads as a compact popup instead of a large dialog. Styling only — selection rules, validation and payload are untouched. When no leave particular has an entered amount (`calendarItems.length === 0`), there are no dates to pick, so the calendar column is not rendered at all and the popover shrinks to a 360px sidebar-only card; the footer still reports "No date-based leave amounts entered." The header no longer shows the "Employee #… · Month Year" subtitle, so the title row is just "Leave Particular Date Selection" with the close button. Read-only **Abs Und w/ Pay** cells now render blank instead of `0.000` when the stored value is zero (Vacation Leave and Sick Leave columns); the saved value and all balance math are unchanged. The summary band was reorganised into a two-column layout: the Vacation Leave and Sick Leave balance cards stack on the left while the Annual Leave Overview sits beside them on the right, so the ledger gets more vertical room (stacks to one column below 900px); the cards were also tightened (12px padding, 36px icon, 22px value). The **View Record** dialog (`LeaveRecordDetails.jsx`) now reflects the full content of the selected row — covered period, absence without pay, days present, Table III credit, attendance reference, particulars day counts, and the color-coded Date & Action dates and remarks — instead of only the period, particulars text and balances.
- **DB changes:** none.

## 2026-12-04 — Compact Period and Date & Action columns in the leave ledger

- **Module:** frontend `components/LeaveDateRangePicker.jsx`, `components/LeaveLedgerTable.jsx`, `utils/leaveParticulars.js`, `styles/components/LeaveRecords.css`, `styles/components/LeaveDateSelection.css`, `tests/leaveInlineEdit.test.mjs`, `tests/leaveDateSelection.test.mjs`.
- **Summary:** Redesigned the two awkward columns of the Leave Records table. **Period** now shows one compact, centered trigger: a `CalendarDays` icon with the short helper "Select period" (tooltip "Select covered period") that becomes the chosen period once picked, and the Earned readout only appears after a credit is computed — the separate inline clear button is gone because the popup already has Clear. **Date & Action** lost its text input and its text button entirely: an icon-only button (tooltip/aria-label "Select Leave Dates") opens the existing `LeaveDateSelection` modal, and the cell stays empty until dates or remarks exist. Saved selections now render as compact color-coded lines (one per particular: abbreviation + date, `+N` for further dates with the full list in the title) plus the shared remark, both in the editable and the read-only row. Column widths were rebalanced (Period 9%, PARTICULARS 4.4% each, VL/SL 6.5% each, Date & Action 10%, actions 7%) so the chips fit without overflowing. Obsolete code was removed: the leftover `PARTICULAR_LABELS`, `PARTICULAR_LEAVE_TYPE`, `particularAmount` and `ledgerMonthYear` helpers in `LeaveLedgerTable.jsx` (dead since the picker moved into its own modal) and the old `.leave-particular-dates-*` styles. New shared helpers in `utils/leaveParticulars.js`: `SHARED_REMARKS_KEY`, `particularDateGroups`, `sharedRemarkText` (falls back to legacy per-category remarks) and `compactDateSummary`.
- **Behaviour note:** the editable "Application for Leave / Remarks" input was removed as requested, so `draft.reference` is no longer typed inline; it is still carried unchanged in the payload and still displayed in read-only rows. Leave-date limits, Table III credit, days-present calculation, save/cancel and the modal are untouched.
- **DB changes:** none.

## 2026-12-04 — Compact leave date picker: button sidebar and one shared remarks box

- **Module:** frontend `components/LeaveDateSelection.jsx`, `LeaveCalendar.jsx`, `LeaveParticularSidebar.jsx`, `LeaveParticularItem.jsx`, `utils/leaveParticulars.js`, `styles/components/LeaveDateSelection.css`, `styles/components/LeaveCalendar.css`, `styles/components/LeaveParticularSidebar.css`.
- **Summary:** Tightened the shared-calendar modal to a 1100px maximum width with a ~66/33 calendar/sidebar split, fixed header and footer and 12px paddings, so the whole picker fits without page scrolling. Each sidebar category became one compact horizontal button (color dot, abbreviation, entered days, `n/total` progress pill and a colored border while active); the expanded cards, their date chips and their per-category remarks textareas were removed. One shared "Remarks (Optional)" textarea now sits below the buttons and is stored under the `general` key of the existing `particularRemarks` object, so previously saved per-category remarks survive and the API payload keeps its shape. Colors were aligned to the shared palette (FL/ML `#2563eb`, SL `#16a34a`, SPL `#9333ea`, WL `#d97706`, Others `#64748b`); selected calendar dates now use a light tinted fill with a strong border/text instead of a solid block, and the calendar legend names the active particular. Others keeps its free-text description and never consumes a calendar date. Date limits, duplicate-date refusal, ledger-month restriction and Save/Cancel are unchanged.
- **DB changes:** none — `particular_dates` JSON (`dates`, `remarks`) and `othersDays` are unchanged.

## 2026-12-04 — Redesign leave date picker as one shared calendar + particulars sidebar

- **Module:** frontend `components/LeaveDateSelection.jsx`, `LeaveCalendar.jsx`, `LeaveParticularSidebar.jsx`, `LeaveParticularItem.jsx`, `utils/leaveParticulars.js`, `styles/components/LeaveDateSelection.css`, `styles/components/LeaveCalendar.css`, `styles/components/LeaveParticularSidebar.css`.
- **Summary:** Replaced the duplicated per-category calendars inside the leave-date modal with ONE shared calendar (left) and ONE leave-particular sidebar (right). Only categories whose entered amount is greater than zero appear; each has a fixed color (FL/ML blue, SL green, SPL purple, WL orange, Others gray) used by its button, its dates on the calendar, its selected-date summary and its labels. Clicking a category makes it active; clicking a date assigns it to that category, dates keep their color when another category is active, and the same date cannot be assigned twice. The allowed count is the entered amount (half-days round up), with a "Selection limit reached" notice, removable dates, per-category remarks and a per-category progress count. Others no longer uses the calendar at all: it shows a free-text description field. The calendar stays on the ledger month (other months' dates are disabled), and excess selections block Save.
- **DB changes:** none — the existing `particular_dates` JSON payload (`{ [particularKey]: [isoDate] }`) and `particularRemarks` shape are unchanged.

## 2026-12-04 — Extract leave particular date selection into modal component

- **Module:** frontend `components/LeaveDateSelection.jsx`, `components/LeaveLedgerTable.jsx`, `styles/components/LeaveDateSelection.css`.
- **Summary:** Moved the inline per-particular calendar, leave category sections, selected-date chips and remarks out of the Date & Action table cell into a reusable `LeaveDateSelection` modal. The table cell now shows a compact "Select Leave Dates" button plus a "Leave Dates: N selected / View / Edit" summary (or "No leave dates selected."). The modal provides a properly sized calendar with month navigation restricted to the ledger month for selection, collapsible category sections, validation that selected counts match entered amounts, and Save/Cancel actions. Existing ledger calculations, payloads and backend contract are unchanged.
- **DB changes:** none.

## 2026-12-04 — Leave particular dates picker in Date & Action column

- **Module:** frontend `components/LeaveLedgerTable.jsx`, `styles/components/LeaveRecords.css`; backend `controllers/leaveController.js`, `utils/leaveLedger.js`, `migrations/migrate_leave_ledger_particular_dates.js`.
- **Summary:** Added a per-particular leave date selector inside the Date & Action column. For every particular with an amount greater than zero (FL/ML, SL, SPL, WL, Others), a collapsible section lets the user pick the exact dates within the ledger month/year, shows the fixed leave type, warns when the selected count does not match the entered amount, and provides an optional remarks input. Selected dates and remarks are persisted per ledger entry via a new `particular_dates` JSON column and restored on edit. The monthly covered-period range picker remains separate.
- **DB changes:** `employee_leave_ledger.particular_dates` JSON NULL (additive, idempotent migration).

## 2026-12-04 — Enforce Step 8 ceiling; verify contract trash routes (B-007)

- **Module:** backend — `controllers/employeeController.js` (step > 8 guard in `appendServiceRecord`), `middleware/validators.js` (`STEP_MAX` 127 → 8).
- **Summary:** The backend now rejects step increments above Step 8, matching the frontend's 8-step ladder (FAIL-001). Contract trash is confirmed to work through the shared `/employees/:id/trash` personnel endpoint; the audit's `/employees/contract/:id/trash` 404 is obsolete (FAIL-005).
- **Database changes:** none. **Breaking changes:** none (steps 9–127 now rejected; previously accepted by validators but not used by the UI).
- **Checks:** `node --check` on both touched files pass; `node docs/check-docs.mjs` pass.

## 2026-12-04 — Workspace hygiene (B-006)

- **Module:** repo — removed scratch artifacts.
- **Summary:** Deleted `frontend/tests/tmp_*` (and `tmp_cov`/`tmp_cov2`/`tmp_png`/`tmp_tpl` dirs), `frontend/src/App.jsx.bak` and root `lint-out.txt`. `backend/schema_tmp.js` and `backend/server.log` were already absent.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node docs/check-docs.mjs` pass.

## 2026-12-04 — Add backend npm test script (B-003)

- **Module:** backend — `package.json` (`test`, `test:db` scripts).
- **Summary:** Replaced the error-stub `test` script with `node --test "tests/**/*.test.js"`; added `test:db` that runs the same suite with `ENV_FILE=.env.test` for DB-backed tests.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` invokes `node --test` and runs the suite (DB tests may need `test:db`); `node docs/check-docs.mjs` pass.

## 2026-12-04 — Add idempotent migration for pending_email_changes (B-001)

- **Module:** backend — `migrations/migrate_pending_email_changes.js` (new); docs — `TASK_TRACKER.md`, `CURRENT_STATE.md`.
- **Summary:** Added the missing in-repo migration that creates `pending_email_changes` (id, user_id FK→users with CASCADE, new_email, token_hash UNIQUE, expires_at, created_at) so the login-email-change flow works on a fresh environment. Idempotent via `information_schema.TABLES` check; verified skip on both `hris` and `hris_test`.
- **Database changes:** additive, idempotent — creates the table only if absent. **Breaking changes:** none.
- **Checks:** `node migrations/migrate_pending_email_changes.js` (skip path) pass on `hris` and `hris_test`; `node docs/check-docs.mjs` pass.

## 2026-12-04 — Suffix handling, profile header, WebSocket, and Plantilla position editing

- **Module:** backend — `controllers/positionHistoryController.js` (fixed `updatePosition` destructuring 500, `suffixName` carried on manual holders), `routes/positionHistoryRoutes.js` (PUT now requires security passcode); frontend — `utils/personnelName.js` + `utils/nameFormat.js` + `utils/display.js` (`formatSuffix`/aliases: JR/jr.→JR., SR→SR., numeric/word→roman numerals), `pages/EmployeeProfile.jsx`, `pages/ContractServiceProfile.jsx`, `components/ProfileHeader.jsx`, `components/ContractServiceProfileHeader.jsx` (conditional amber suffix pill), `components/PersonalInfoForm.jsx` (existing suffix rendered, toggle disabled when present, Backspace clears whole token, "+ Add suffix (optional)" when empty), `pages/PlantillaPositionDetail.jsx` (per-section Edit/Save/Cancel in top-right header, passcode prompt before each save, removed global bottom bar/Edit button), `api/realtimeClient.js` (defer `close()` while CONNECTING to avoid StrictMode warning); tests — `tests/plantillaPositionDetail.test.mjs`.
- **Summary:** Suffix is consistently normalized/formatted and rendered in the profile header when present; Personal Information Step reflects the backend-derived current step; manual suffix toggling is disabled when a DB suffix exists. Plantilla Position Management save bug fixed and hardened with the same security passcode as deletes, with per-section (not global) editing. WebSocket no longer warns "closed before connection established" under StrictMode.
- **Database changes:** none. **Breaking changes:** none (PUT `/positions/:plantillaId` now requires `passcode` in the body).
- **Checks:** backend `node tests/positionHistoryManual.test.mjs` (pass), frontend `npm test` (760/760 pass), `npm run build` (pass).
## 2026-12-04 — Range-aware days-present filtering

- **Module:** backend — `utils/leaveAttendance.js`, `controllers/leaveController.js` (`loadAttendanceRows`); frontend — `utils/leaveAttendance.js`; tests — `backend/tests/leaveAttendance.test.js`, `frontend/tests/leaveAttendance.test.mjs`.
- **Summary:** A leave record now only counts toward the days present of a covered period when it actually overlaps that period. Rows that store a covered period (`period_start`/`period_end`) or a `date_taken` are filtered on overlap/date containment; legacy rows with no date information keep the previous month-level behaviour, so old data is never silently dropped. `loadAttendanceRows` now also selects `period_start`/`period_end`/`date_taken`. The inclusive calendar-day count already used the selected range (never a fixed 30), and Table III lookup remains an exact match (no nearest-value rounding). SL still receives the same computed credit as VL; no default 1.250 is reintroduced.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** backend `leaveAttendance` 10/10; frontend focused leave suites 59/59; ESLint clean; `npx vite build` succeeds.


## 2026-12-04 — Remove the default Sick Leave earned value

- **Module:** frontend — `components/LeaveLedgerTable.jsx` (`emptyNewDraft`, `applyRange`), `tests/leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE.md`, `CHANGELOG.md`.
- **Summary:** A new leave row no longer seeds Sick Leave Earned with a fixed 1.250 (`DEFAULT_SL_EARNED` removed; both VL and SL earned start blank). The covered-period picker is the single source of truth: it fills both earned cells with the same computed credit, updates both when the Start/End dates change, and clears both when the covered period becomes invalid or is cleared. The picker's VL-only Table III computation and the backend's VL-only assertion are unchanged; SL never receives a separate credit. Existing balances are untouched and the mirror payload is only sent when the sibling's stored earned actually differs, so a re-save cannot double-count.
- **Database changes:** none. **Breaking changes:** none. Existing rows keep their stored earned figures until edited.
- **Checks:** `node --test tests/leaveInlineEdit.test.mjs tests/tableIII.test.mjs tests/leaveLedgerCalc.test.mjs tests/leaveAttendance.test.mjs` 58/58; ESLint clean; `npx vite build` succeeds. Not opened in a browser.


## 2026-12-04 — Sick Leave earned follows the Vacation Leave earned

- **Module:** frontend — `components/LeaveLedgerTable.jsx`, `tests/leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE.md`.
- **Summary:** VL and SL earned are now tied together everywhere. While a row is being edited, both earned cells render the value about to be saved (`earnedMirror`), not just the active leave line. On save, a grouped row always sends the same earned to its sibling line whenever that figure is above zero — whether it came from the covered period or was typed — instead of only when a range had just been picked. New rows already filled both cells from one computed credit. `draft.rangeEarned` became dead state and was removed.
- **Database changes:** none. **Breaking changes:** none. Existing rows with mismatched VL/SL earned are corrected the next time that row is saved; a row that has no line for the other leave type still has nothing to mirror.
- **Checks:** `node --test tests/leaveInlineEdit.test.mjs tests/tableIII.test.mjs tests/leaveLedgerCalc.test.mjs tests/leaveAttendance.test.mjs` 58/58; ESLint clean; `npx vite build` succeeds. Not opened in a browser.


## 2026-12-04 — Covered period still computes when the attendance route is missing

- **Module:** frontend — `utils/leaveAttendance.js` (new), `components/LeaveDateRangePicker.jsx`, `components/LeaveLedgerTable.jsx`, `tests/leaveAttendance.test.mjs` (new), `tests/leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The app's `/api` was being served by a backend on another machine that predates `GET /employees/:id/leave-attendance`, so the picker received a 404 and Earned stayed `—`. The picker now treats a 404 as "endpoint not deployed", remembers it for that instance, and derives days present from the ledger rows the table already loaded (`utils/leaveAttendance.js`: inclusive calendar days minus numeric recorded absences for that month, voided rows already excluded by the view, capped at 30.00, exact Table III lookup, text LWOP reported as unverified). The Earned credit therefore fills and VL/SL are updated as before; the status line says it was calculated from the loaded records. The server-derived figure is still used whenever the endpoint exists, and the backend still re-derives on save.
- **Database changes:** none. **Breaking changes:** none. **Deployment note:** the backend that serves this frontend (192.168.1.88:5000 at the time of writing) must be updated and restarted before the range/days/credit columns are stored and the endpoint answers natively.
- **Checks:** `node --test tests/leaveInlineEdit.test.mjs tests/tableIII.test.mjs tests/leaveLedgerCalc.test.mjs tests/leaveAttendance.test.mjs` 58/58 (7 new fallback cases: 31-day cap, deductions, other-month rows, numeric vs text LWOP, off-step, invalid period); ESLint clean; `npx vite build` succeeds. Not opened in a browser, and the remote backend could not be inspected.


## 2026-12-04 — The covered-period credit is mirrored between VL and SL

- **Module:** frontend — `components/LeaveLedgerTable.jsx`, `tests/leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE.md`.
- **Summary:** A covered-period credit is the same for both leave types, so saving a grouped row now sends the sibling line (VL or SL) the same earned value instead of leaving it at 1.250. The mirror source is the figure just computed from the range, or — on a row that already stores a covered period — the credit it already holds, so reopening and saving an older grouped row brings SL in line with VL. A manually typed earned value clears the marker and is never mirrored, and a row with no covered period keeps its stored figures. `applyRange` records the computed value in `draft.rangeEarned`; `openSaveConfirm` adds the sibling payload only when its stored earned actually differs.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test tests/leaveInlineEdit.test.mjs tests/tableIII.test.mjs tests/leaveLedgerCalc.test.mjs` 50/50; ESLint clean; `npx vite build` succeeds. Existing grouped rows only pick up the mirrored value once they are saved again — historical rows are never rewritten in the background. Not opened in a browser; the DB-backed suite still needs MySQL.


## 2026-12-04 — Covered-period summary reduced to Start, End and Earned (VL and SL)

- **Module:** frontend — `components/LeaveDateRangePicker.jsx`, `components/LeaveLedgerTable.jsx`, `styles/components/LeaveRecords.css`, `tests/leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The popup summary is now three rows — Start Date, End Date, Earned — with the recalculate control beside the Earned value. The Days Present row, the Applicable Table III Credit row and the read-only days-present field are gone, as is the `DP … · credit` line on saved rows; the computed credit appears only as Earned (and in the ledger's own Earned column). The days-present calculation is untouched: the picker still derives it from `GET /employees/:id/leave-attendance` on every range change, still stores `period_start`/`period_end`/`days_present`/`table_iii_credit`, and still reports an unverifiable figure instead of assuming days. `applyRange` now writes the computed credit into every earned field the row owns: the edited line (VL or SL), and on a new row both `vlEarned` and `slEarned`. Each is a separate ledger row on its own leave account, so nothing is double-counted; SL no longer carries a 1.250 default — both earned cells start blank and receive the same computed credit (or stay blank until a valid covered period is selected), and the backend's VL-only Table III assertion is unchanged.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test tests/leaveInlineEdit.test.mjs tests/tableIII.test.mjs tests/leaveLedgerCalc.test.mjs` 49/49 (new test asserts the three-row summary, absence of the Days Present and Table III rows, that attendance retrieval still runs, and that both earned fields receive the credit); ESLint clean; `npx vite build` succeeds. Not opened in a browser, and the DB-backed ledger suite still needs MySQL.


## 2026-12-04 — Covered-period popup: clickable month/year header and a 12-month panel

- **Module:** frontend — `components/LeaveDateRangePicker.jsx`, `styles/components/LeaveRecords.css`, `tests/leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE.md`.
- **Summary:** The calendar's month/year header is now a button (hover surface, caret) that swaps the date grid for a month panel: year arrows plus all twelve months in a four-column grid, with the month currently in view highlighted in the accent colour. Picking a month returns straight to that month's calendar — no stepping through months — and only moves the view: the selected start/end dates are never cleared, so a range can still be picked across months and years. The picker opens on the calendar every time; the popup keeps its portalled, viewport-clamped position, and the summary, read-only days present, Clear and Done are unchanged.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test tests/leaveInlineEdit.test.mjs tests/tableIII.test.mjs tests/leaveLedgerCalc.test.mjs` 48/48 (new test covers the header button, the 12-month grid, year arrows and the month selection returning to the calendar); ESLint clean; `npx vite build` succeeds. Not opened in a browser, so the panel's spacing and the popup's height switch are visually unverified. The system has no dark theme (only the login/reset documentation mentions `data-theme`), so no dark overrides were added.


## 2026-12-04 — Removed the redundant month dropdown from the covered-period column

- **Module:** frontend — `components/LeaveLedgerTable.jsx`, `components/LeaveRecordsTab.jsx`, `tests/leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The Period column no longer shows the month/year `<select>`: the covered-period picker is the only control there, and the ledger month comes from the picked start date. Removed only what the dropdown owned — `MonthSelect`, `periodYears`, `monthYearOf`, `updateEditPeriod`/`updateNewPeriod`, the `periodYears` table prop, the `periodYears={years}` pass-through and the now-unused `MONTH_NAMES` import. `draft.period` is unchanged (derived from the range, or the saved row's stored period), so the payload, the period/range validation and the saved-row month display work exactly as before. Nothing else changed: date range, automatic days present, Table III credit, VL earned, save/confirm/cancel and the other columns are untouched.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** focused frontend leave suites `tests/leaveInlineEdit.test.mjs tests/tableIII.test.mjs tests/leaveLedgerCalc.test.mjs` 47/47 (the month-picker test was replaced by one asserting the dropdown, its helpers and its handlers are gone); changed-file ESLint clean; `npx vite build` succeeds. Not viewed in a browser.


## 2026-12-04 — Automatic days present and Table III credit in the covered-period picker

- **Module:** frontend — `components/LeaveDateRangePicker.jsx`, `components/LeaveLedgerTable.jsx`, `components/LeaveRecordsTab.jsx`, `components/LeaveYearSection.jsx`, `api/leaveApi.js`, `styles/components/LeaveRecords.css`, `tests/leaveInlineEdit.test.mjs`; backend — `utils/leaveAttendance.js` (new), `controllers/leaveController.js`, `routes/employeeRoutes.js`, `middleware/validators.js`, `tests/leaveAttendance.test.js` (new); docs — `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** Days present is now calculated instead of typed. Picking the start and end date makes the picker call `GET /employees/:id/leave-attendance`, which derives the figure server-side from the employee's recorded leave for that month — inclusive calendar days minus the numeric absences (paid and LWOP), voided rows excluded, capped at the 30.00 Table III maximum — and writes it into the draft, which re-runs the exact Table III lookup and refreshes Start Date, End Date, Days Present, Applicable Table III Credit and VL Earned together. The manual number box is gone: the field is read-only with a recalculate button, a loading line while the request runs, and an explicit "Cannot yet be verified" state (free-text LWOP, or a figure between Table III steps) instead of treating every calendar day as present. The backend re-derives the same figure on `POST`/`PUT` and rejects a disagreeing VL days present, so the preview and the saved credit cannot drift.
- **Database changes:** none — the existing `days_present`/`table_iii_credit`/`attendance_reference` columns are used; `attendance_reference` now records `Leave-ledger attendance calculation`. **Breaking changes:** none.
- **Checks:** backend `node --test tests/leaveAttendance.test.js tests/tableIII.test.js` 14/14; frontend focused `tests/leaveInlineEdit.test.mjs tests/tableIII.test.mjs tests/leaveLedgerCalc.test.mjs` 47/47; changed-file ESLint clean; `npx vite build` succeeds. The DB-backed `tests/leaveLedger.test.js` still needs MySQL, and the popup was not opened in a browser — the loading and unverified states are source-asserted only.


## 2026-12-04 — Leave credits from a covered-period range and Table III

- **Module:** frontend — `components/LeaveDateRangePicker.jsx` (new), `components/LeaveLedgerTable.jsx`, `utils/leaveCredit.js` (new), `utils/tableIII.js` (new), `styles/components/LeaveRecords.css`, `tests/tableIII.test.mjs` (new), `tests/leaveInlineEdit.test.mjs`; backend — `utils/leaveCredit.js` (new), `utils/tableIII.js` (new), `controllers/leaveController.js`, `utils/leaveLedger.js`, `middleware/validators.js`, `migrations/migrate_leave_ledger_period.js` (new), `tests/tableIII.test.js` (new); data — `shared/tableIII.json` (new); docs — `DATABASE_GUIDE.md`, `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The Period cell now carries the compact covered-period range picker (the single Date & Action date box moved there; Date & Action keeps only the application/remarks) (start + end, inclusive, range highlighted, clearable, end never before start). Once both dates and the confirmed days present are entered, Vacation Leave earned is filled automatically from the complete 61-entry Table III reference (exact lookup, no interpolation) when the employee has no VL credit left; while VL credits remain, the existing 1.250 monthly credit policy is preserved. Sick Leave keeps its own accrual policy and is never credited from Table III. The frontend preview and the backend validation read the same shared reference; the backend recomputes the credit, rejects non-half-day or out-of-range days, rejects overlapping credited periods, and stores the period, days present, Table III credit and attendance reference. The fixed 1.250 VL default on a new row is gone — a new row's VL credit comes from the picker.
- **Database changes:** additive, idempotent `migrate_leave_ledger_period.js` adds `period_start`/`period_end` (DATE NULL), `days_present` (DECIMAL(5,2) NULL), `table_iii_credit` (DECIMAL(10,3) NULL) and `attendance_reference` (VARCHAR(150) NULL) to `employee_leave_ledger`; existing rows keep NULL and every historical earned figure is untouched. **Run it before using the new fields** — `ledgerSelect` reads them. **Breaking changes:** none for existing callers (the new fields are optional).
- **Checks:** backend `node --test tests/tableIII.test.js` 5/5 (verifies all 61 entries against the official table); frontend `node --test tests/tableIII.test.mjs tests/leaveInlineEdit.test.mjs tests/leaveLedgerCalc.test.mjs` 46/46; `npx vite build` succeeds; changed-file ESLint clean. The DB-backed `tests/leaveLedger.test.js` needs MySQL and was not run, and the picker was not opened in a browser.

## 2026-12-04 — Rename the PARTICULARS VL/FL header to FL/ML

- **Module:** frontend — `components/LeaveLedgerTable.jsx`, `utils/leaveLedgerCalc.js`, `tests/leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** Display label only: the first PARTICULARS column reads FL/ML in both saved and new ledger rows. The `vlFlDays` key, `vl_fl_days` column, payload, balances and deduction logic are unchanged.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test tests/leaveInlineEdit.test.mjs tests/leaveLedgerCalc.test.mjs` 39/39 pass; `node docs/check-docs.mjs` pass.

## 2026-12-04 — Confirm leave-ledger edit reason in a save card

- **Module:** frontend — `components/LeaveLedgerTable.jsx`, `styles/components/LeaveRecords.css`, `tests/leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** Removed the inline Leave Line selector, reason textarea and informational row below an edited Leave Ledger entry; all inputs stay in the table row. The Save checkmark now opens a "Confirm Leave Ledger Changes" card that requires a trimmed reason of at least five characters before sending the captured edit payload, with Cancel returning to the still-open row and failed saves keeping the card for retry. Existing audit trail, balances, annual overview and success toast are unchanged.
- **Database changes:** none. **Breaking changes:** none (same API payload plus the reason already required by the backend).
- **Checks:** focused `node --test tests/leaveInlineEdit.test.mjs` (24/24 pass); `npm test` 758/761 pass with the same three pre-existing unrelated source-regex failures (contract history CSS, DatePicker spacing, security-passcode CRLF); `npx eslint` clean on both touched JS files; `npm run build` pass with the pre-existing chunk-size warning; `node docs/check-docs.mjs` pass.

## 2026-12-04 — Show only FL/ML, SPL and Wellness in the Annual Leave Overview

- **Module:** frontend — `components/LeaveSummaryCards.jsx`, `tests/annualLeaveOverview.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** Removed the Vacation Leave and Sick Leave rows from the Annual Leave Overview table on the Leave Records tab; the three remaining categories are FL/ML, SPL and Wellness, and the footer total now sums those visible rows. The VL/SL balance cards and the ledger API are unchanged.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** focused `node --test tests/annualLeaveOverview.test.mjs` (4/4 pass); `npm test` 757/760 pass with three pre-existing source-regex failures in unrelated suites (contract history CSS, DatePicker spacing, security-passcode CRLF); `npm run build` pass with the pre-existing chunk-size warning; `node docs/check-docs.mjs` pass; `npm run lint` has 86 pre-existing errors in untouched files.

## 2026-12-03 — Google Drive-style role and permission system

- **Module:** backend — `utils/permissions.js`, `middleware/permissions.js`, `routes/adminRoutes.js`, `migrations/migrate_user_roles.js`; frontend — `components/UserPermissionsDrawer.jsx`, `api/adminApi.js`, `styles/pages/AdminUsers.css`.
- **Summary:** Replaced granular-only toggles with Google Drive-style access levels (Viewer, Contributor, Editor, Full Control, Custom) per module, role defaults (Administrator, HR Officer, Staff, legacy User), individual overrides with Reset to Role Defaults, role change support, audit logging, and expanded module/action coverage (archive). Admin drawer now shows per-module access-level selectors with optional custom toggles and view-dependency rules.
- **Database changes:** `users.role` enum extended with `hr_officer` and `staff`. **Breaking changes:** none (defaults preserve existing access).
- **Checks:** backend syntax checks; frontend build pass.

## 2026-12-03 — Add granular user permissions system

- **Module:** backend/frontend — permission toggles, DB `user_permissions`, `last_login_at`, enforcement middleware.
- **Summary:** Added per-user module/action permission overrides with role defaults, admin UI toggle switches with staged save/cancel and dependency rules, backend persistence/enforcement on employee and plantilla routes, and `last_login_at` tracking.
- **Database changes:** new `user_permissions` table; `users.last_login_at` column. **Breaking changes:** none (defaults preserve existing access).
- **Checks:** backend syntax checks; `serviceRecordPasscodeGuard` test pass; frontend build pass.

## 2026-12-03 — Restyle Admin users page with app tokens and account stats

- **Module:** frontend — `pages/AdminUsersPage.jsx`, `styles/pages/AdminUsers.css`.
- **Summary:** Updated the admin page to use the app's theme tokens (transparent page background, themed header/card/table, sticky table header) and added an account summary row (total, active, inactive, admins) while keeping the search/filter/sort and status actions.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `cd frontend && npm run build` (pass, pre-existing chunk-size warning).

## 2026-12-03 — Replace IT support wording with administrator wording

- **Module:** backend — `middleware/auth.js`; frontend — `pages/LoginPage.jsx`, `pages/ResetPassword.jsx`, `pages/ContactItSupport.jsx`.
- **Summary:** Replaced user-facing "Contact IT support" / "IT support team" messages with administrator wording, since account management is handled by admins rather than a separate support team.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `cd backend && node -e "require('./middleware/auth'); console.log('ok')"`; `cd frontend && npm run build` (pass, pre-existing chunk-size warning).

## 2026-12-03 — Remove DOTR logo badge from login status notice

- **Module:** frontend — `components/AccountStatusNotice.jsx`.
- **Summary:** Removed the decorative DOTr logo badge from the login status notice so the message box relies on the semantic status icon instead.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `cd frontend && npm run build` (pass, pre-existing chunk-size warning); `node --test tests/loginPasswordFeedback.test.mjs` (8/8 pass).

## 2026-12-03 — Move login notice dismiss control to the top-right corner

- **Module:** frontend — `components/AccountStatusNotice.jsx`, `styles/components/AccountStatusNotice.css`.
- **Summary:** The dismiss (×) control now sits in the notice header at the top-right instead of the bottom action row, and the action row only renders when actions exist. Cleaned up the duplicate hover rule.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `cd frontend && npm run build` (pass, pre-existing chunk-size warning); `node --test tests/loginPasswordFeedback.test.mjs` (8/8 pass).

## 2026-12-03 — Unify login validation and Google fallback messages

- **Module:** frontend — `pages/LoginPage.jsx`.
- **Summary:** Replaced the plain Google-unavailable subtitle with the same `AccountStatusNotice` used for other login outcomes, and aligned the Google-unavailable callback, button-click fallback, and tooltip wording. Added an alert role to the backend-down notice. Field-level email/password validation behavior is unchanged.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `cd frontend && npm run build` (pass, pre-existing chunk-size warning); `node --test tests/loginPasswordFeedback.test.mjs` (8/8 pass).

## 2026-12-03 — Add search, filters, sorting and activate/deactivate to Admin users page

- **Module:** backend — `routes/adminRoutes.js`; frontend — `pages/AdminUsersPage.jsx`, `styles/pages/AdminUsers.css`, `api/adminApi.js`.
- **Summary:** Admin user management now supports client-side search, role/status filters, sorting, and activating/deactivating accounts. Deactivation revokes the user's sessions and requires confirmation; the last active admin cannot be deactivated. The table keeps its plain style and now shows filtered counts and per-row status actions.
- **Database changes:** none (uses existing `users.status`). **Breaking changes:** none.
- **Checks:** `cd frontend && npm run build` (pass, pre-existing chunk-size warning); `node -e "require('./routes/adminRoutes'); console.log('ok')"` (pass); targeted frontend ESLint has no errors in `AdminUsersPage.jsx`.
## 2026-12-03 — Recent Promotions year filter

- **Module:** backend — `controllers/employeeController.js` (validated `year` query window, `years` from promotion rows); frontend — `pages/Dashboard.jsx` (drop This Month, shared `FilterDropdown` year control replacing All Time), `api/employeeApi.js` (pass `year`), `styles/pages/Dashboard.css`; tests — `backend/tests/recentPromotionsYearFilter.test.js`, `frontend/tests/promotionPeriodFilter.test.mjs`; docs — `docs/BACKEND_GUIDE.md`, `docs/FRONTEND_GUIDE.md`, `docs/PROJECT_KNOWLEDGE.md`, `docs/CHANGELOG.md`.
- **Summary:** The Recent Promotions card no longer offers This Month. This Year still shows the real current year; the former All Time control is the shared `FilterDropdown` year picker (same dropdown UI as the retirement card), filled from the years that actually have promotions, so selecting one lists all promotions in that calendar year. The PDF period label and export-preview key follow the selection. The backend keeps `period=month` for older callers but the UI no longer uses it.
- **Database changes:** none. **Breaking changes:** none; existing `period=month|year|all` calls still work, and the response only gains `year`/`years`.
- **Checks:** focused frontend filter + dashboard report suites 54/54; backend year-window guard 2/2; full frontend 754/757 with 3 pre-existing unrelated failures (`contractHistoryLayout`, `datePickerSpacing`, `securityPasscodeProgressive`); `npm run build` passes; frontend ESLint clean on changed files. Browser click-through not done.

## 2026-12-03 — Leave ledger Others name + folded VL deduction

- **Module:** frontend — `components/LeaveLedgerTable.jsx` (Others cell now has a name box and a number box; the number folds into Vacation Leave Abs Und w/ Pay in both the inline editor and the new row, never into Sick Leave), `utils/leaveLedgerCalc.js` (`absenceWithPayOf` keeps a stored absence that already carries an added amount), `tests/leaveLedgerCalc.test.mjs` (new regression); docs — `docs/FRONTEND_GUIDE.md`, `docs/BACKEND_GUIDE.md`, `docs/PROJECT_KNOWLEDGE.md`, `docs/CHANGELOG.md`. No backend or schema change.
- **Summary:** The PARTICULARS Others cell takes a name (stored as `othersDays` text) plus an optional number. Typing the number adds it to the VL Abs Und w/ Pay total shown in the table; the balance subtracts that total as before, and Sick Leave stays untouched. On save the folded total is written to `vl_abs_with_pay`, so the server's `earned - absence_with_pay` computation and the client projection agree on reload. The number itself is not stored separately; reopening a saved row shows the folded total in the VL absence and a blank Others number box (agreed behavior).
- **Database changes:** none. **Breaking changes:** none; the API still receives text `othersDays` and numeric `vlAbsWithPay`.
- **Checks:** focused `leaveLedgerCalc` + `leaveInlineEdit` suites 38/38; `npm run build` passes (existing chunk warning); full frontend suite 751/754, with 3 pre-existing unrelated failures in `contractHistoryLayout`, `datePickerSpacing` and `securityPasscodeProgressive`.

## 2026-12-02 — Standardize account-password validation UI

- **Module:** frontend — `utils/passwordRules.js` (canonical, unchanged policy), `utils/passwordValidation.js` (new re-export + confirm helpers), `components/PasswordStrengthMeter.jsx` + `PasswordRequirements.jsx`/`PasswordStrengthIndicator.jsx` aliases + `styles/components/PasswordStrengthMeter.css` (new shared strength/checklist UI), `pages/Register.jsx`, `pages/ResetPassword.jsx`, `components/AccountSecurity.jsx` (migrated to shared meter), `pages/LoginPage.jsx` (password toggle button/a11y), `pages/ProfileSetting.jsx` (unlink-Google password visibility toggle); docs — `docs/FRONTEND_GUIDE.md`, `docs/CHANGELOG.md`; test — `frontend/tests/accountPasswordOtp.test.mjs` updated for shared component.
- **Summary:** Consolidated account-password creation/change/reset forms on the existing `passwordRules.js` policy (matches backend `PASSWORD_PATTERN`). Register/Reset/AccountSecurity now use a shared strength bar + requirement checklist component; Login/ProfileSetting password toggles standardized. Security Passcode kept separate (different credential/rules). Backend password enforcement already consistent; no auth/API/DB changes.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test frontend/tests/passwordRules.test.mjs frontend/tests/accountPasswordOtp.test.mjs frontend/tests/loginPasswordFeedback.test.mjs frontend/tests/securityPasscodeUnlockForm.test.mjs frontend/tests/pinAutoSubmit.test.mjs frontend/tests/securityPasscodeProgressive.test.mjs` (38 pass, 1 prior failure fixed by updating test expectation); `cd frontend && npm run build` (pass, pre-existing chunk-size warning).

## 2026-12-02 — Auto-link verified Google sign-in to existing email account

- **Module:** backend — `middleware/auth.js`; frontend — `pages/LoginPage.jsx`.
- **Summary:** Google sign-in now auto-links a verified Google account when its email matches an existing active HRIS user that has no Google link (or the same Google sub). If the user already has a different Google account linked, sign-in returns `google_account_conflict` with a clear message instead of the old generic `account_exists` prompt. ER_DUP_ENTRY race fallback also attempts the same safe email-link path.
- **Database changes:** none. **Breaking changes:** Google sign-in no longer returns `account_exists` for the normal "email exists, Google not linked" case; it links and signs in.
- **Checks:** `node --check backend/middleware/auth.js`; `cd frontend && npm run build` (pre-existing chunk-size warning). Not run: live Google OAuth end-to-end flow (requires Google credentials/redirect env).

## 2026-12-02 — Redesign Security Passcode lock/recovery screens

- **Module:** frontend — `components/SecurityPasscodeScreen.jsx`, `styles/components/SecurityPasscode.css`; tests — `tests/securityPasscodeProgressive.test.mjs`.
- **Summary:** Split the lock screen into separate unlock and recovery views (recovery shown only via "Forgot application lock passcode?"). Recovery is two-step: confirm account password, then choose 6-digit PIN or Alphanumeric and set/confirm the new application-lock passcode with a strength bar and compact short-label requirement checklist; wrong account password on final submit returns to step 1. First-time setup also allows choosing PIN or Alphanumeric and uses the same strength bar/checklist validation. Default view is a compact unlock card with account identity, passcode input, unlock action, inline error/lockout/remaining-attempt feedback, and forgot-passcode link. Labels clarified to distinguish Application Lock Passcode from Account Password. Preserved existing passcode verification, reset, attempt counting, lockout, session, and API behavior.
- **Database changes:** none.
- **Checks:** `node --test frontend/tests/securityPasscodeUnlockForm.test.mjs frontend/tests/pinAutoSubmit.test.mjs frontend/tests/securityPasscodeProgressive.test.mjs` (20/20 pass); `cd frontend && npm run build` passes (pre-existing chunk-size warning). Not run: manual browser/Electron lock-screen visual and recovery-flow smoke test.

## 2026-12-02 — Add minimal Administrator user-management page

- **Module:** backend — `routes/adminRoutes.js`, `app.js`; frontend — `pages/AdminUsersPage.jsx`, `styles/pages/AdminUsers.css`, `api/adminApi.js`, `routes/adminroute.jsx`, `routes/index.jsx`, `routes/publicroute.jsx`, `routes/protectedroute.jsx`, `pages/LoginPage.jsx`.
- **Summary:** Added a simple admin-only `/admin` page (no sidebar) for viewing system users and permanently deleting user accounts. Backend adds guarded `GET /api/admin/users` and `DELETE /api/admin/users/:id` (admin session required, cannot delete self, revokes sessions before delete). User list includes role/status, password/no-password, and linked auth providers (e.g. Google). Login/Public routing defaults admins to `/admin`; admins can access normal routes and, after Application Lock unlock in the normal app, choose Administrator Page or Dashboard.
- **Database changes:** none (uses existing `users.role` enum).
- **Checks:** `node --check backend/routes/adminRoutes.js backend/app.js`; `cd frontend && npm run build` passes (pre-existing chunk-size warning). Not run: browser click-through/admin flow smoke test.

## 2026-12-02 — Preserve native cursor outline in Electron on Windows

- **Module:** desktop — `desktop/main.js`.
- **Summary:** Added a Windows-only `disable-direct-composition` Chromium switch before app startup. This works around an Electron/Windows GPU compositing issue where the mouse cursor can lose its dark outline and appear white, blending into light UI surfaces.
- **Database changes:** none.
- **Checks:** Not run (no automated desktop test); manual Electron verification needed on Windows.

## 2026-12-02 — Remove unused System Configuration "Coming Soon" Settings pages

- **Module:** frontend — `pages/SettingsPage.jsx`, `routes/index.jsx`; test — `tests/settingsNavigation.test.mjs`.
- **Summary:** Removed the System Configuration sidebar group and its four unused Coming Soon entries (General System Settings, Regional & Date Settings, Application Configuration, Maintenance Options), their routes, and the old `/settings/system` redirect now points to `/settings/display`. `SettingsComingSoon.jsx` and coming-soon styles were kept because Privacy and other settings still use them. No shared/backend code deleted.
- **Database changes:** none.
- **Checks:** `node --test tests/settingsNavigation.test.mjs` 4/4 pass; `npm run build` passes (pre-existing chunk-size warning).

## 2026-12-02 — Personal Information name fields use conditional optional controls

- **Module:** frontend — `components/PersonalInfoForm.jsx`, `components/Addform.jsx`, `components/ContractServiceAddForm.jsx`, `pages/EmployeeProfile.jsx`, `pages/ContractServiceProfile.jsx`, `utils/personnelName.js`, `styles/components/PersonalInfoForm.css`; tests — `tests/personalInfoMaidenName.test.mjs`.
- **Summary:** The Full Name section no longer shows Suffix as a permanent input. Suffix and Maiden Name are expandable optional controls below Last/First/Middle Name. Suffix auto-expands when an existing value is present; collapsing it preserves the value in form state. Maiden Name is available only when Sex is Female and Civil Status is Married; changing Sex/Civil Status hides the control/inputs without clearing stored values. Existing maiden values auto-expand when the visibility conditions are met. Applied consistently to Plantilla Add, Contract of Service/Job Order Add, and the shared PersonalInfoForm used by Employee and Contract profile edit forms; profile view Maiden Name rows follow the same Female+Married visibility.
- **Database changes:** none.
- **Checks:** `node --test frontend/tests/personalInfoMaidenName.test.mjs frontend/tests/personalInfoSaveHover.test.mjs frontend/tests/serviceRecordPersonalInfo.test.mjs` 31/31 pass. Not run: full frontend suite, browser click-through.

## 2026-12-02 — Annual Leave Overview always shows FL/ML 5, SPL 3 and Wellness 5

- **Module:** backend — `utils/leaveEntitlements.js`, `controllers/leaveController.js` (no code change there; the overview it calls was fixed), tests; docs.
- **Cause:** `leave_type_entitlements` was created with `annual_days = 0` for FL/ML, SPL and Wellness, and the seeding migration (`migrate_leave_entitlements_defaults.js`) was never applied to `hris`, so the overview faithfully rendered **0.000 / 0.000 / 0.000** — the code was wired correctly, the data said zero.
- **Summary:** a stored `0` is now read as *not configured yet*: `loadEntitlements` reports the office standard allotment (`DEFAULT_ANNUAL_DAYS` — FL/ML 5, SPL 3, Wellness 5) and any value above 0 from Settings still wins. `annualLeaveOverview` builds those three categories from a fixed `TRACKED_CATEGORIES` list, so all five rows (VL, SL, FL/ML, SPL, Wellness) render in that order even when an entitlements row is missing; additional categories configured in Settings are appended after them.
- **Key files:** `backend/utils/leaveEntitlements.js`, `backend/tests/leaveEntitlements.test.js`, `backend/tests/leaveLedger.test.js`.
- **Database changes:** none — the migration remains the way to persist the figures; the fallback only affects what is displayed and validated before that.
- **Breaking changes:** the entitlements API now also returns `configured` (false while the stored value is 0) and `total` is the effective allowance, not the raw stored number.
- **Checks:** backend `tests/leaveLedger.test.js` 22/22 on a scratch MySQL schema (new test sets all three entitlements to 0 and asserts the overview still returns VL, SL, FL/ML 5, SPL 3, WL 5), `tests/leaveEntitlements.test.js` 5/5, frontend leave suites 40/40, ESLint clean, `docs/check-docs.mjs` OK. No browser check.

## 2026-12-02 — Date & Action is a plain typed date box

- **Module:** frontend — leave ledger.
- **Summary:** the **Date & Action** date is now a plain text input instead of a native date picker, so the cell is one clean box with no calendar chrome. It accepts `YYYY-MM-DD` or `MM/DD/YYYY` (`MM-DD-YYYY` too), rejects impossible calendar days, is normalized to `YYYY-MM-DD` on save, and an empty box still saves nothing rather than today's date.
- **Key files:** `frontend/src/components/LeaveLedgerTable.jsx` (`typedDate`, both date inputs), `frontend/tests/leaveInlineEdit.test.mjs`.
- **Database changes:** none.
- **Breaking changes:** none — the API still receives `YYYY-MM-DD` or `null`.
- **Checks:** frontend leave suites pass, including new assertions that no date picker remains, that both rows use the text box, and that blank stays blank; changed-file ESLint clean. No browser check.

## 2026-12-02 — PARTICULARS "Others" accepts alphanumeric remarks

- **Module:** backend + frontend — leave ledger PARTICULARS cell.
- **Summary:** the **Others** cell is now a free-text field (numbers, letters or both, e.g. `N/A`, `Field work`, `1 day`), shown exactly as typed and blank when empty. It is never parsed as a day count and is not consumed by any entitlement, so no balance or overview figure changes. VL/FL, SL, SPL and WL stay numeric.
- **Key files:** `backend/migrations/migrate_leave_ledger_others_text.js` (new), `backend/controllers/leaveController.js` (`optionalRemarks`, `PARTICULARS_DAYS` text flag), `backend/utils/leaveLedger.js`, `backend/middleware/validators.js`, `frontend/src/components/LeaveLedgerTable.jsx`, `backend/tests/leaveLedger.test.js`, `frontend/tests/leaveInlineEdit.test.mjs`.
- **Database changes:** `employee_leave_ledger.others_days` → `VARCHAR(120) NULL` (legacy numbers converted to text, none rewritten). Idempotent; verified on a scratch schema, **not applied to `hris`**.
- **Breaking changes:** `othersDays` is returned as text or `null` instead of a number; numeric values are still accepted and stored as text.
- **Checks:** backend `tests/leaveLedger.test.js` 21/21 on the scratch MySQL schema (text remark round-trip, balances unchanged except the posted credit) and both affected columns verified as `varchar(120)`/nullable; frontend leave suites 38/38; changed-file ESLint clean. No browser check.

## 2026-12-02 — Annual Leave Overview covers all five leave categories

- **Module:** backend + frontend — leave overview (`annualLeaveOverview`, `LeaveSummaryCards`).
- **Summary:** the overview now lists **VL, SL, FL/ML, SPL and Wellness** in that order. VL/SL totals are the credits posted for the reporting year, used is that year's `absence_with_pay` (FL/ML already inside the VL figure), and remaining is the **ledger's own year balance** passed from the controller (`view.summary`) instead of a second calculation. FL/ML/SPL/WL keep coming from `leave_type_entitlements`. `totalRemaining` now sums VL + SL + SPL + WL and deliberately excludes FL/ML, whose usage is already counted in VL. The year in the header follows the selected reporting year and every figure is refetched on a year change; voided rows stay excluded.
- **Key files:** `backend/utils/leaveEntitlements.js` (`LEDGER_CATEGORIES`, `ledgerYearTotals`, updated `annualLeaveOverview` signature), `backend/controllers/leaveController.js`, `backend/tests/leaveEntitlements.test.js`, `backend/tests/leaveLedger.test.js`.
- **Database changes:** none.
- **Breaking changes:** `annualOverview.categories` now has five entries (VL/SL first) — consumers that assumed only the three configured categories must key by `code`. `totalRemaining` no longer includes FL/ML's remainder.
- **Checks:** backend `tests/leaveLedger.test.js` 20/20 against the scratch MySQL schema (VL 15 total / 3 used / 12 remaining, SL 15/0/15, FL/ML 5, SPL 3, WL 5, `totalRemaining` 35); `tests/leaveEntitlements.test.js` 4/4; frontend leave suites 24/24; changed-file ESLint clean; `docs/check-docs.mjs` OK. No browser check.

## 2026-12-02 — Leave ledger: independent balances, free-text absences, month/year period

- **Module:** backend + frontend — leave ledger, leave entitlements, migrations, leave tests.
- **Summary:** Vacation and Sick Leave stay fully independent and can no longer go negative: `POST`/`PUT /employees/:id/leave-ledger` read the account balance under the row lock (the edited line is left out of the sum) and reject a deduction that exceeds it with `Insufficient <Leave Type> balance. Available credits: N.NNN days.` Wellness Leave and SPL are validated against their `leave_type_entitlements` allowance for the reporting year; FL/ML days keep deducting Vacation Leave through the entry's VL absence. ABS UND W/O PAY became free text (`VARCHAR(120) NULL`): numbers, letters or both are stored exactly as typed, blank stays NULL, and the value is never part of the balance formula. A new monthly row defaults both earned cells to 1.25 (saved rows keep their stored earned values). The Date & Action date and remarks are typed by the user — nothing is auto-filled with today's date — and the reporting period comes from a month+year picker generated from the loaded years plus the current one. An entry can now be filed by period alone. Voided rows also leave the annual used-day totals and the team leave summary.
- **Key files:** `backend/controllers/leaveController.js`, `backend/utils/leaveLedger.js`, `backend/utils/leaveEntitlements.js`, `backend/middleware/validators.js`, `backend/migrations/migrate_leave_ledger_absence_text.js`, `backend/migrations/migrate_leave_entitlements_defaults.js`, `backend/migrations/migrate_leave_ledger.js`, `frontend/src/components/LeaveLedgerTable.jsx`, `frontend/src/components/LeaveRecordsTab.jsx`, `frontend/src/components/LeaveRecordDetails.jsx`, `frontend/src/components/LeaveChangeHistory.jsx`, `frontend/src/styles/components/LeaveRecords.css`, `backend/tests/leaveLedger.test.js`, `frontend/tests/leaveInlineEdit.test.mjs`.
- **Database changes:** `employee_leave_ledger.absence_without_pay` → `VARCHAR(120) NULL` (legacy values converted to their text form, none rewritten) with `chk_leave_ledger_nonnegative` re-created for `absence_with_pay` only; FL/ML 5, SPL 3 and Wellness 5 seeded where the allowance was still 0. Both migrations are idempotent and were verified on a scratch schema — they have **not** been applied to `hris`.
- **Breaking changes:** `absenceWithoutPay` no longer has to be numeric (a number is still accepted and stored as text); ledger rows return it as text or `null`, and `effectiveDate` is `null` when no date was entered. Callers that send only `effectiveDate` keep the previous period-derivation behaviour.
- **Checks:** backend `tests/leaveLedger.test.js` 19/19 against a scratch MySQL 8 schema built from the real migrations (balance rejection, text remarks, blank date, WL/SPL caps, edit audit, delete); frontend leave suites 38/38; both migrations verified on a scratch database (column type, preserved legacy values, NULL blank, CHECK, seeded defaults, no overwrite of a configured value); changed-file ESLint clean. The full frontend suite still has one pre-existing unrelated `securityPasscodeProgressive` CRLF-regex failure.

## 2026-12-02 — Block Employee Profile writes during active suspension

- **Module:** backend + frontend — suspension guard, Personal Information, Service Record, Leave Ledger and focused regression tests.
- **Summary:** active suspension now disables Personal/Contact edit and save, Service Record add/correct/void/separation removal, and manual Leave Ledger add/edit/delete. Tabs and read-only leave views remain available; open write flows close when suspension becomes active. Backend returns 409 for protected writes. Suspension-owned mirror writes, system accrual, Export and the active Remove Suspension workflow remain available.
- **Key files:** `backend/controllers/employeeController.js`, `backend/controllers/leaveController.js`, `backend/utils/suspensionGuard.js`, `frontend/src/pages/EmployeeProfile.jsx`, `frontend/src/pages/ServiceRecord.jsx`, `frontend/src/components/ServiceRecordTable.jsx`, `frontend/src/components/LeaveRecordsTab.jsx`, `frontend/src/components/LeaveLedgerTable.jsx`, `frontend/src/components/LeaveYearSection.jsx`.
- **Database changes:** none.
- **Breaking changes:** none.
- **Checks:** backend guard tests 12/12; focused frontend write-control tests 31/31; full frontend tests 742/745 (three unrelated failures: contract-history layout, DatePicker spacing, and passcode context); changed-file ESLint passes; production build and docs consistency check pass. DB-backed `serviceRecordSuspensionGuard.test.js` not run (test database unavailable); no browser click-through.

## 2026-12-02 — Restrict Employee Profile actions during active suspension

- **Module:** backend + frontend — suspension guard, Employee Profile action controls, lifecycle tests and related guides.
- **Summary:** active status is determined from real suspension records and Philippine business dates. Generate Certificate, Promote, Step Increment, Archive and Delete are disabled in the profile; Export remains available and an active Remove Suspension action stays enabled. Backend independently rejects promotion/step writes, certificate persistence, archive and soft-delete with 409. Historical service-record entry remains unchanged; realtime refresh and date-boundary updates restore actions automatically.
- **Database changes:** none.
- **Breaking changes:** none.
- **Checks:** backend guard tests 6/6; focused frontend tests 15/15; full frontend tests 737/740 with unrelated failures in contract-history layout, DatePicker spacing, and passcode context; changed-file ESLint passes; production build passes with the existing large-chunk warning. No browser click-through.

## 2026-12-02 — Show birthday sidebar entries on one line

- **Module:** frontend — `BirthdayCalendar.jsx`, `BirthdayCalendar.css`, and `birthdaySidebarLayout.test.mjs`; frontend guide and knowledge log. Presentation-only; no database or API change.
- **Cause:** birthday sidebar entries stacked each name above its date, selected-day entries showed the employee position instead of the birthday date, and the date column stayed beside the name because its grid wrapper did not fill the row.
- **Summary:** all sidebar lists show the name in the first column and the existing Month day format at the right edge in the second, including Birthday Today and selected-day results. Existing colors, borders, typography, and date handling are preserved.
- **Database changes:** none.
- **Breaking changes:** none.
- **Checks:** focused sidebar tests 2/2; full frontend tests 734/737 (three unrelated failures: contract-history layout, DatePicker spacing, passcode context); targeted ESLint passes; production build passes with the existing large-chunk warning.

## 2026-12-02 — Expand birthday calendar rows to fill desktop card

- **Module:** frontend — `BirthdayCalendar.css`, `Dashboard.css`, and `birthdayCalendarAlignment.test.mjs`; frontend guide and knowledge log. No behavior, data or API change.
- **Cause:** the dashboard birthday calendar left unused vertical space, making date cells appear too small after their weekday alignment was corrected.
- **Summary:** the date grid now takes the remaining height in the fixed desktop dashboard and distributes it evenly across five- or six-week months. Date cells fill those rows; the height clamp and natural sizing remain in place outside the fixed-height desktop layout. Colors, borders, typography, and date behavior are unchanged.
- **Database changes:** none.
- **Breaking changes:** none.
- **Checks:** focused calendar regression passes; full frontend tests 732/735 (three unrelated failures: contract-history layout, DatePicker spacing, passcode context); production build passes with a large-chunk warning; full lint reports 72 errors and 7 warnings in files outside this change.

## 2026-12-02 — Align birthday dates under weekday labels

- **Module:** frontend — `BirthdayCalendar.css` and `birthdayCalendarAlignment.test.mjs`; frontend guide and knowledge log. No behavior, data or API change.
- **Cause:** aspect-ratio-constrained day cells were narrower than their grid tracks and aligned to the left, while weekday labels were centered across each track.
- **Summary:** centered each day cell within its existing seven-column track. Cell dimensions, calendar styling, and date behavior stay unchanged.
- **Checks:** focused alignment test passes. Full suite, build, and docs check were not run after execution permission was denied.

## 2026-12-02 — Dashboard export: Birthday Celebrants sidebar, no default period

- **Module:** frontend — `utils/dashboardReport.js` (section label, remove upcoming heading), `components/ExportPreviewModal.jsx` (month picker), `pages/Dashboard.jsx` (auto-select current month); tests — `dashboardReport.test.mjs`, `exportBirthdayMonth.test.mjs`.
- **Cause:** export sidebar needed clearer label and simpler birthday month selection.
- **Summary:** renamed export section label to `Birthday Celebrants`; removed `Dashboard period (default)` month option; export auto-selects current month on open (user can still pick any month or All). Removed `Upcoming Birthday` band heading from default birthday export. Dashboard card/tab labels unchanged.
- **Database changes:** none.
- **Breaking changes:** none.
- **Checks:** focused dashboard export tests pass (57/57 incl. birthday filter); `npx eslint` clean on touched files.

## 2026-12-02 — Dashboard PDF: remove redundant birthday subheading and reporting period

- **Module:** frontend — `utils/dashboardReport.js` (title/birthday table template); tests — `tests/dashboardReport.test.mjs`.
- **Cause:** HR Dashboard export showed redundant date labels: month-year note above each birthday table and "Reporting period" in the report header.
- **Summary:** removed birthday table `note` (month-year subheading) so tables begin directly at column headers, and removed `Reporting period` from the dashboard title note (header now shows `Generated: ...` only). Birthday records/dates, section headings, filters/sorting, letterhead and table styling unchanged.
- **Database changes:** none.
- **Breaking changes:** none.
- **Checks:** `node --test tests/dashboardReport.test.mjs` pass (51/51); full frontend `npm test` 715 pass / 2 pre-existing unrelated failures (`datePickerSpacing`, `securityPasscodeProgressive`); `npx eslint` clean on touched files.

## 2026-12-02 — Dashboard PDF: reorder Upcoming Birthdays columns

- **Module:** frontend — `utils/dashboardReport.js` (birthday table layout); tests — `tests/dashboardReport.test.mjs`.
- **Cause:** Upcoming Birthdays PDF exported columns as Employee, Place of Assignment, Date, but the requested report order is Date first.
- **Summary:** dashboard PDF Upcoming Birthdays sections now print columns as `Date | Employee Name | Place of Assignment` (weights 20/34/46) with matching row order; date format and missing POA fallback unchanged. Dashboard UI, filtering/sorting, and other exports untouched.
- **Database changes:** none.
- **Breaking changes:** none.
- **Checks:** `node --test tests/dashboardReport.test.mjs tests/exportBirthdayMonth.test.mjs` pass (54/54); full frontend `npm test` 715 pass / 2 pre-existing unrelated failures (`datePickerSpacing`, `securityPasscodeProgressive`); `npx eslint` clean on touched files.

## 2026-12-02 — Service Record: hide suspension mirror as soon as history row carries the link

- **Module:** frontend — `pages/ServiceRecord.jsx` (appointment/mirror classification), `components/ServiceRecordTable.jsx` (unchanged layout); tests — `tests/serviceRecordSuspensionRow.test.mjs`.
- **Cause:** the Service Records tab filtered the fetched ledger down to appointment rows via `suspensionRecordIds`, a Set built only from the separately fetched `GET /employees/:id/suspensions` history. Until that supplementary fetch resolved, the set was empty, so a suspension mirror row (which already carries `suspension_id` from the service-history JOIN) passed the filter and rendered through the regular appointment row branch; once the suspension history landed, the mirror was filtered out and re-inserted as the full-width suspension row — the visible flicker.
- **Summary:** classification now also reads the row's own `suspension_id` (`Boolean(Number(record?.suspension_id))`), so a mirrored service record is never treated as a regular appointment before the suspension information arrives; the Original Appointment exception and the suspension-history merge are unchanged. The approved suspension row (one full-width `colSpan={8}` band, aligned row number, single compact line, light-red tint for Active, white action cell, three-dot menu) is preserved as-is.
- **Database changes:** none.
- **Breaking changes:** none.
- **Checks:** frontend `npm test` related suites pass including new regression test (`tests/serviceRecordSuspensionRow.test.mjs`); full frontend suite 714 pass / 2 pre-existing unrelated failures (datePickerSpacing, securityPasscodeProgressive); `npx eslint` clean on changed region (2 pre-existing errors elsewhere in `ServiceRecord.jsx` untouched).

## 2026-12-02 — Service Record: duration as its own suspension row section

- **Module:** frontend — `components/ServiceRecordTable.jsx` (suspension line JSX), `styles/components/ServiceRecordTable.css` (grid tracks), tests — `tests/serviceRecordSuspensionRow.test.mjs`.
- **Cause:** the suspension duration rendered nested inside the suspension-period cell, reading as one attached field.
- **Summary:** the one-line suspension band now uses four independent grid sections — label, period, duration, remarks — so the duration has its own dedicated space, centered via the grid, with consistent gap spacing; full-width merged row, tint, row number, action cell and two-line layout unchanged. Duration calculation untouched.
- **Database changes:** none.
- **Breaking changes:** none.
- **Checks:** focused suspension suites pass (40/40 across the four suspension suites); full frontend suite 717 tests, 715 pass / 2 pre-existing unrelated failures.

## 2026-12-02 — Service Record: suspension duration computed in months and days

- **Module:** frontend — `utils/suspensionStatus.js` (`formatSuspensionDuration`), `components/ServiceRecordTable.jsx` (display only), tests — `tests/suspensionStatus.test.mjs`, `tests/serviceRecordSuspensionRow.test.mjs`.
- **Cause:** the suspension row displayed the inclusive day count verbatim (`"69 days"`).
- **Summary:** `formatSuspensionDuration` now computes complete calendar months from start to end plus remaining elapsed days (e.g. Dec 2, 2026 → Jan 2, 2027 = `"1 month"`; Dec 2, 2026 → Jan 5, 2027 = `"1 month and 3 days"`) instead of the day count; spans under one month keep the plain day wording. No backend, DB or status-logic change; the inclusive day count itself is unchanged.
- **Database changes:** none.
- **Breaking changes:** none.
- **Checks:** focused suspension suites pass (39/39); full frontend suite re-verified after the row-title change (714 pass / 2 pre-existing unrelated failures).
## 2026-12-02 — Suspension lifecycle reads the persisted status only

- **Module:** backend — `controllers/employeeController.js`, `utils/suspensionEndNotificationJob.js`; frontend — `utils/suspensionStatus.js`, `components/Suspension.jsx`, `pages/EmployeeProfile.jsx`; tests — `suspensionCompletion.test.js`, `suspensionSync.test.js`, `suspensionStatus.test.mjs`, `suspensionManagement.test.mjs`; docs — `BACKEND_GUIDE.md`, `DATABASE_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** `personnel_suspension.status` is now the only lifecycle value the app reads or writes. The suspension list and row queries no longer select `removal_action`, the hourly completion sweep no longer writes it, and manual removal writes only `status` (LIFTED/SERVED) plus `removed_at`/`removed_on`. The shared helper labels a removed row **Lifted** only from `status = 'LIFTED'`, otherwise **Served**. The column is left in place for historical rows.
- **Also in this change:** the COS/plantilla contract-history row menu is portal-anchored to its trigger (it follows scroll/resize and closes when the trigger leaves view), the employees advanced-filters search uses the shared SearchBar styling, and the toolbar placeholder uses plain ellipses.
- **Database changes:** none — no schema change; `removal_action` is retained but retired.
- **Checks:** `ENV_FILE=.env.test node tests/suspensionSync.test.js` 15/15; `node --test tests/suspensionStatus.test.mjs tests/suspensionManagement.test.mjs` 21/21. **Known failure:** `ENV_FILE=.env.test node tests/suspensionCompletion.test.js` fails at “completion keeps the same single linked service-record entry” (0 !== 1) because `getServiceRecordHistory` stops exposing `suspension_id` once the sweep sets `removed_at` (its join filters `removed_at IS NULL`); that assertion and the sweep are unchanged from the parent commit, so it is pre-existing. Not re-verified in a browser.

## 2026-12-02 — Leave ledger rows can be deleted (voided, with a required reason)

- **Module:** backend — `controllers/leaveController.js` (`deleteLeaveLedgerEntry`, `voided_at IS NULL` in every balance read, history reads `old_values` for a deletion), `routes/employeeRoutes.js`; migration — `migrations/migrate_leave_ledger_void.js`; test — `tests/leaveLedgerDelete.test.js`. Frontend — `api/leaveApi.js`, `components/LeaveLedgerTable.jsx`, `LeaveRecordsTab.jsx`, `LeaveYearSection.jsx`; test — `leaveInlineEdit.test.mjs`. Docs — `DATABASE_GUIDE.md`, `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** a row's ⋯ menu now has **Delete Entry**, opening a `ConfirmDialog` that requires a reason (5–255 chars) and states the row is removed from the ledger and the balances. The whole entry is deleted, including both lines of a grouped VL+SL row; the tab calls `DELETE /employees/:id/leave-ledger/:entryId`, shows a toast and reloads. The server follows the project's no-hard-delete rule: the lines are **voided** (`voided_at`/`voided_by`/`void_reason`) and each gets an audit row with `action = 'deleted'` holding the removed values, so the ledger view, the summary cards and the VL/SL balances drop the entry while its history survives.
- **Database changes:** additive, idempotent — `employee_leave_ledger.voided_at` (DATETIME NULL), `voided_by` (VARCHAR(150) NULL), `void_reason` (VARCHAR(255) NULL). Migration run on local `hris` and `hris_test`.
- **Checks:** `node tests/leaveLedgerDelete.test.js` 5/5; `ENV_FILE=.env.test node tests/leaveLedger.test.js` 15/15 (DB-backed: reason required, 404 for another employee's entry, both lines voided, balances drop, audit rows keep the values, history still resolves); `node --test tests/leaveInlineEdit.test.mjs` 17/17; full frontend suite 730/732 (the two failures are the pre-existing `contractHistoryLayout` and `datePickerSpacing` cases); ESLint clean on the changed frontend files; `npm run build` succeeds; `node docs/check-docs.mjs` passes. The void path was exercised in a **rolled-back** transaction against the real VL+SL group (2 lines voided → the ledger keeps only the remaining row and the VL/SL balances go −1.000/−1.000 → 0.000/0.000) — no real ledger row was deleted. Not clicked through in a browser.

## 2026-12-02 — Leave ledger Period shows the month word, not "YYYY-MM"

- **Module:** frontend — `utils/date.js` (`formatMonthName`, `MONTH_NAMES`), `components/LeaveLedgerTable.jsx`; tests — `date.test.mjs`, `leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** a saved row printed `effectiveDate.slice(0, 7)` (`2026-11`) and the inline editors used a native month input, which always renders a year too and was clipped in the narrow Period column.
- **Summary:** saved rows now show the month name only (e.g. `November`) via `formatMonthName()`; the edit and new rows pick from a twelve-month `<select>` (aria-label "Period") that rebuilds `YYYY-MM` from the row's own year, so `draft.period`, `effectiveDate` and the save payload are unchanged. The year is still supplied by the year filter / historical-year section header.
- **Database changes:** none.
- **Checks:** `node --test tests/date.test.mjs tests/leaveInlineEdit.test.mjs tests/leaveLedgerCalc.test.mjs` 32/32; ESLint clean on the changed files; `npm run build` succeeds; full suite 728/730 with the two pre-existing unrelated failures. No browser click-through of the new picker.

## 2026-12-02 — Leave ledger computes VL/SL balances live from PARTICULARS

- **Module:** frontend — `utils/leaveLedgerCalc.js` (new), `components/LeaveLedgerTable.jsx`, `tests/leaveLedgerCalc.test.mjs` (new), `tests/leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE.md`, `DATABASE_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** the five PARTICULARS columns were informational only, so typing a VL/FL or SL day count left the matching **Abs Und w/ Pay** cell and every balance stale until the row was saved.
- **Summary:** added a frontend-only projection (`projectLedger`) that treats VL/FL as the Vacation Leave absence and SL as the Sick Leave one (a filled count *replaces* the matching absence instead of adding to it, so saved rows holding both never double-count) and re-derives each row as `previous balance + earned − absence` for VL and SL separately. The starting balance is recovered from the first saved row's server balance, so prior-year carry-over survives; the open edit draft is merged onto its record before projecting, so editing an earlier row shifts every later balance immediately, and cancelling restores the saved values. New rows follow the same mapping and project from the balance the table currently shows. A count deducts only a leave type the entry actually holds (the five day counts are shared by the whole entry, so an SL count on a Vacation-Leave-only row is ignored instead of creating a phantom Sick Leave deduction), and `earned` is never adjusted. Each row is the plain `previous + earned − absence` (rounded to three decimals), so a deficit is shown and carried into the next row; the two summary cards follow the same live projection instead of lagging behind the last save. Both inline editors now share `amountError()`: an empty amount means zero, so opening a row whose stored "Absence without pay" is 0 no longer blocks Save with "Absence without pay must be a valid number.", while filled non-numeric or negative values are still rejected; integers and decimals both pass. The Date & Action column now has one remarks input ("Application for Leave / Remarks", placeholder `Enter leave application remarks...`); the `YYYY-MM-DD` input was removed and the period drives the saved date. Editing a grouped row saves the other line's `absenceWithPay` as well when its PARTICULARS count changed, so the stored balance agrees with the preview after reload. No backend, DB, or API change.
- **Database changes:** none.
- **Checks:** `node --test tests/leaveLedgerCalc.test.mjs tests/leaveInlineEdit.test.mjs` 29/29; ESLint clean on the changed files; `npm run build` succeeds. Verified in headless Chrome against a temporary Vite harness that mounts the real `LeaveLedgerTable` + `LeaveSummaryCards` (21/21 checks, harness removed afterwards): typing VL/FL = 1 and SL = 1 fills each ABS Und w/ Pay cell, VL and SL balances rebuild per keystroke, both summary cards follow the live figures, the Vacation-Leave-only row's SL count no longer deducts (SL stays `0.000`) while a grouped row with no credits on either line shows the real `−1.000` balances, saving a row whose stored Absence without pay is 0 raises no validation error, and a grouped row saves **both** lines (VL and SL payloads, each absence = 1, absence without pay = 0). The grouped save compares against the untouched record — comparing against the projected row (which already carries the mapped absence) silently skipped the second line. Not run: the authenticated app end-to-end (no login was used).

## 2026-12-02 — Drop redundant `personnel.maiden_name`; derive it from the three split parts

- **Module:** backend — `migrations/migrate_personnel_drop_maiden_name.js` (new), `controllers/employeeController.js`, `middleware/validators.js`; frontend — `pages/EmployeeProfile.jsx`, `pages/ContractServiceProfile.jsx`, `components/PersonalInfoForm.jsx`; tests — `personalInfoMaidenName.test.mjs`; docs — `DATABASE_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** `personnel.maiden_name` duplicated `maiden_last_name`/`maiden_first_name`/`maiden_middle_name`; every write concatenated the parts into it, so it was a second source of truth with drift risk.
- **Summary:** Removed the stored `maiden_name` column and stopped writing/validating it. The employee GET queries now return `CONCAT_WS(maiden_first_name, maiden_middle_name, maiden_last_name) AS maiden_name`, so the profile maiden row and PDF/XLSX exports keep the same field unchanged. The migration aborts and lists personnel ids if any row holds a `maiden_name` the split parts cannot reproduce.
- **Database changes:** drops `personnel.maiden_name` (`migrate_personnel_drop_maiden_name.js`, idempotent, orphan-guarded). **Run on `hris_test` only; `hris` not migrated without explicit authorization** (destructive `DROP COLUMN`). **Breaking changes:** any external consumer reading/writing `personnel.maiden_name` directly must use the three parts / derived alias.
- **Checks:** frontend `npm test` 704/704; backend `contractProfileSave`/`updateEmployeeTransaction` pass under `ENV_FILE=.env.test`; migration ran on `hris_test`. Unverified: migration not applied to `hris`; no browser click-through.

## 2026-12-02 — Optional name suffix + Female-driven maiden name in every personnel form

- **Module:** backend — `migrations/migrate_personnel_suffix_name.js` (new), `controllers/employeeController.js`, `middleware/validators.js`, the other name-query controllers/jobs (recordState, positionHistory, organizationalUnit, activityLog, birthday/contract/retirement/suspension notification jobs, `utils/plantillaGuard.js`); frontend — `utils/personnelName.js` (new), `utils/display.js`, `utils/nameFormat.js`, `utils/validation.js`, `utils/contractValidation.js`, `components/Addform.jsx`, `components/ContractServiceAddForm.jsx`, `components/PersonalInfoForm.jsx`, `pages/EmployeeProfile.jsx`, `pages/ContractServiceProfile.jsx`; tests — `employeeNameSort.test.mjs`, `personalInfoMaidenName.test.mjs`; docs — `DATABASE_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** Suffix had no column, so HR typed "Jr." into Last Name and displays/EXCELS printed it twice; the maiden-name section only appeared for Married females in the creation forms, and the COS/JO form dropped entered maiden names on create.
- **Summary:** Added an optional Suffix field (plain text, max 50, uppercased like other names) directly after Last/First/Middle in the Plantilla, COS/JO and both profile edit forms, stored in its own column and included once in every complete-name display/export (deduped when a legacy surname already ends with it). The maiden-name section is now offered for any `Female`, collapsed behind `+ Add maiden name (optional)`, with `Married` adding only a subtle hint; hidden values are preserved and changing Sex away from Female does not delete them. The COS/JO create now sends the entered maiden names. Backend validators, create/update/audit, the contract partial-update whitelist and all employee name `CONCAT_WS` queries were updated together.
- **Database changes:** `personnel.suffix_name VARCHAR(50) NULL AFTER last_name` (idempotent `migrate_personnel_suffix_name.js`, run against `hris` and `hris_test`). **Breaking changes:** none — existing rows stay untouched and legacy suffixes inside `last_name` keep rendering.
- **Checks:** frontend `npm test` 704/704 (new suffix dedupe cases); `npx vite build` OK; backend `node --check` clean on touched files; backend suite 60/61 — the only failure is the pre-existing date-dependent `serviceRecordReconciliation` fixture (moved to 2026-12-01, now in the past; see PROJECT_KNOWLEDGE §4), while `contractProfileSave`, `updateEmployeeTransaction`, `contractCreateAddress`, `historicalRecord`, `pagination`, `trashListState`, `purgeTrashSelected`, `plantillaRegistrationTypes`, `positionMatching`, `tinStorage`, `organizationalUnits`, `contractRenewal`, `contractSeparation`, `leaveLedger` and `leaveEntitlements` pass under `ENV_FILE=.env.test`; migration verified in `information_schema`. Unverified: no browser click-through of the new fields or the profile suffix row.

## 2026-12-02 — Space date roller arrows from options

- **Module:** frontend — `DatePicker.css` and `datePickerSpacing.test.mjs`; frontend guide and knowledge log. No behavior, data or API change.
- **Summary:** added mirrored 8px internal padding to the top and bottom arrow controls, spacing their icons from the options without changing control dimensions. Month, Day and Year columns remain aligned at 148px; the selected date, popup dimensions, colors and typography stay unchanged.
- **Checks:** focused DatePicker spacing test and targeted lint pass; build and docs check pass. Full frontend suite: 707/708, with the existing `securityPasscodeProgressive.test.mjs` context assertion failure. Full lint reports 72 errors and 7 warnings across frontend files.

## 2026-12-01 — Add date roller spacing without enlarging the picker

- **Module:** frontend — `DatePicker.css` and `datePickerSpacing.test.mjs`; frontend guide and knowledge log. No behavior, data or API change.
- **Summary:** added equal 2px vertical gaps between roller options and retained equal 7px horizontal insets. Original option/highlight heights, popup width and roller column height stay unchanged.
- **Checks:** DatePicker spacing and fit tests pass; targeted ESLint, production build and docs check pass.

## 2026-12-01 — Center Service Record suspension sections evenly

- **Module:** frontend — `ServiceRecordTable.css` and suspension row test; frontend guide and knowledge log. No backend, schema or data change.
- **Summary:** the suspension label, period and remarks each occupy an equal-width centered section with equal gaps. Narrow screens stack the sections and keep them centered; long remarks remain ellipsised.
- **Checks:** focused suspension row/status tests 24/24; targeted ESLint, production build and docs check pass. Full frontend tests retain one unrelated failure in `securityPasscodeProgressive.test.mjs` (`the context stores and exposes the attempt state`).

## 2026-12-01 — Keep the red suspension tint only for active rows

- **Module:** frontend — `ServiceRecordTable.jsx`, its CSS and row test; frontend guide and knowledge log. No backend, schema or data change.
- **Summary:** the existing status helper adds an active-row modifier. Active suspensions retain the light-red information-band, hover tint and red horizontal rules; Pending, Served and Lifted rows use the normal table surface and borders. Layout and actions stay unchanged.
- **Checks:** focused suspension row/status tests 24/24; targeted ESLint and production build pass. Full frontend tests retain one unrelated failure in `securityPasscodeProgressive.test.mjs` (`the context stores and exposes the attempt state`).

## 2026-12-01 — Suspension row is one line: period, duration and remarks

- **Module:** frontend — `components/ServiceRecordTable.jsx`, `pages/ServiceRecord.jsx`, `styles/components/ServiceRecordTable.css`; tests and docs. No backend, schema or data change.
- **Cause:** the row repeated information across two lines and three extra labels — the word `Suspension` (redundant with the `SUSPENSION RECORD` label), the `SERVED`/`ACTIVE` status pill and a `Completed:` / `Lifted:` date — which made each entry taller than an appointment row and duplicated the Suspension tab's status.
- **Summary:** the merged band now holds a single line: icon + `SUSPENSION RECORD`, the period (`from – to`) with its inclusive duration, then `Remarks:`. The type word, the status pill and the closing date are gone. `.service-suspension-line` became a three-track grid (label, period + duration, remarks), long notes are ellipsised (`text-overflow`) so the row always stays one line, and at ≤640px the three tracks stack instead of scrolling. The three-section structure (row number, tinted band, white action cell with the same three-dots menu) is unchanged.
- **Summary (plumbing):** the row no longer reads a status, so `ServiceRecordTable` dropped the `suspensionStatusByRecordId` prop and its status imports, and `pages/ServiceRecord.jsx` no longer builds the `service_record_id → status` map it existed to feed. The Suspension tab keeps the pill and the shared `utils/suspensionStatus.js` derivation untouched.
- **Checks:** `serviceRecordSuspensionRow` 11/11, `suspensionStatus` + `suspensionManagement` green (32/32 focused); full `npm test` 705/706 (the pre-existing `securityPasscodeProgressive` CRLF-regex failure); `npm run build` OK. No browser visual check.

## 2026-12-01 — Suspension row split into number, information band and action sections

- **Module:** frontend — `components/ServiceRecordTable.jsx`, `styles/components/ServiceRecordTable.css`; test `tests/serviceRecordSuspensionRow.test.mjs`. No backend, schema or data change.
- **Cause:** the suspension row was one merged `colSpan={10}` cell whose light-red background covered the whole row, including the row number and the three-dots menu, so it read as a tinted panel rather than a Service Record row.
- **Summary:** the row now has three aligned sections. First column: the row number in its own cell (`.service-suspension-select`), on the table's normal surface and positioned exactly like the appointment rows' numbers. Middle: the same merged cell as before but spanning 8 of the 10 columns, carrying the light-red band with both information lines (label, period + duration, type, status pill; `Remarks:` and `Completed:` / `Lifted:`). Last column: `service-record-actions service-suspension-actions` on the plain surface, holding only the same hover-revealed three-dots button and its unchanged dropdown. The tint and the red top/bottom rules moved from `tr.service-suspension-row` to `td.service-suspension-cell`, so the background never reaches the number or the action cell; `.service-suspension-end` became `.service-suspension-status`. Layout still uses one shared grid template for both lines, never gains horizontal scroll, and create/edit/remove, status syncing and the menu's actions are untouched.
- **Checks:** `serviceRecordSuspensionRow` 13/13, focused suspension suites 34/34; full `npm test` 707/708 (the pre-existing `securityPasscodeProgressive` CRLF-regex failure); ESLint clean on the component and test; `npm run build` OK. No browser visual check.

## 2026-12-01 — Add Suspension failure fixed: the lifecycle columns were missing from the live schema

- **Module:** backend — `controllers/employeeController.js` (suspension error messages), `migrations/migrate_suspension_status.js` applied to `hris`; frontend — `components/SuspensionForm.jsx`, `pages/EmployeeProfile.jsx`; tests and docs.
- **Cause:** the Add Suspension modal failed with "Could not complete the employee request. Please try again." because `createSuspension` inserts `status` (and the removal route writes `status`/`removed_on`), but the additive `migrate_suspension_status.js` had never been applied to the live `hris` schema. The INSERT died with `ER_BAD_FIELD_ERROR: Unknown column 'status' in 'field list'`; `GET /suspensions` failed the same way, which is also why the Suspension Records tab and the Service Record suspension rows were empty. Payload, dates, employee id, routes, validators and the session guard were all correct.
- **Summary:** applied the additive migration to `hris` (two nullable columns, backfill of the 3 already-removed rows; rerun changes nothing). Verified every suspension SQL path executes — create INSERT, mirror service-record INSERT/adopt, the API response SELECT, the sweep UPDATE and the list SELECT — inside a transaction that was rolled back, so no test data was written. The suspension endpoints now answer with suspension-specific 500 text instead of the employee-list wording, `SuspensionForm` maps `err.fields` onto the exact input (`suspension_start`/`suspension_end`/`remarks`) instead of one banner, and the create request now sends the modal's `idempotencyKey` (previously dropped, which made the backend's duplicate protection inert).
- **Database:** `hris.personnel_suspension` gained `status` ENUM('ACTIVE','SERVED','LIFTED') and `removed_on` DATE; the 3 history rows were backfilled to SERVED with their removal dates. No row deleted or rewritten.
- **Checks:** focused suspension suites 33/33; ESLint on the two frontend files clean; `npm run build` OK; `node --check` on the controller. Not run: a live browser submit, which would append an audit row to the production DB.

## 2026-12-01 — Suspension rows in the Service Record read like table rows

- **Module:** frontend — `components/ServiceRecordTable.jsx`, `styles/components/ServiceRecordTable.css`; tests and docs. No backend, schema or data change.
- **Cause:** the merged suspension cell stacked uppercase field labels above their values, so each suspension rendered as a tall, left-aligned pink panel instead of a Service Record entry.
- **Summary:** the cell now holds exactly two compact lines built from one shared grid track template. Line 1 — icon + `SUSPENSION RECORD`, period (+ duration), type, status pill and the three-dots menu at the right edge; line 2 — `Remarks:` and, when closed, `Completed:` / `Lifted:` with the recorded date. The merged cell is vertically centred with 4px/12px padding and the table's own 13px font, keeping the existing light-red background and red top rule; below 640px the type is dropped and the period wraps under the label so the row never forces horizontal scroll. Suspension create/edit/remove, status syncing and the action menu are untouched.
- **Checks:** focused suspension suites 33/33 (`serviceRecordSuspensionRow`, `suspensionStatus`, `suspensionManagement`, toolbar uppercase); ESLint clean on the component; `npm run build` OK. No browser visual check.

## 2026-12-01 — Suspensions complete automatically and stay in the Service Record

- **Module:** backend — `migrations/migrate_suspension_status.js`, `controllers/employeeController.js`, `middleware/validators.js`, `utils/suspensionEndNotificationJob.js`; frontend — `components/ServiceRecordTable.jsx`, `utils/suspensionStatus.js`, `pages/EmployeeProfile.jsx`, `api/employeeApi.js`, `styles/components/ServiceRecordTable.css`; tests and docs.
- **Cause:** the suspension end date only produced a notification — no status was persisted — and the Service Record scattered each suspension across the appointment columns and filtered out removed ones, so a finished suspension was never recorded and could vanish from the employee's history.
- **Summary:** `personnel_suspension.status` (ACTIVE/SERVED/LIFTED) plus `removed_on` now store the lifecycle. The existing hourly suspension-end sweep completes fully elapsed terms (Philippine date, end date inclusive) idempotently before its notification dedup, and the removal route stores SERVED/LIFTED with the actual removal date. Every suspension renders as ONE full-width `colSpan` row (period + duration, type, status pill, closing date, remarks) and Served/Lifted rows are no longer filtered out of the ledger.
- **Database:** additive migration adds two nullable columns and backfills already-removed rows from `removal_action`/`removed_at`; no record is deleted or rewritten. **Must be applied before starting the backend**, because the suspension queries now select `status`/`removed_on`.
- **Checks:** focused frontend suspension suites 28/28; touched-file ESLint clean; `node --check` on every changed backend file. Full `npm test` still has the one pre-existing passcode CRLF-regex failure. DB-backed `backend/tests/suspensionCompletion.test.js` was added but not run (no `.env.test` in this environment). No browser visual check.
## 2026-12-02 — Plantilla Employees: Plantilla Item Number routes to Position Title History

- **Module:** frontend — `src/pages/Employees.jsx`, `src/styles/pages/Employees.css`; test — `tests/employeePlantillaHistoryLink.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** HR had to open each employee's profile or search the Position History list to reach one plantilla item's history.
- **Summary:** The Plantilla Item Number cell on the Plantilla Employees table (`columns` entry `plantilla_item_no`) now renders a link-styled button (`employee-plantilla-link`) that routes to `/position-history/:plantillaId` for that employee's plantilla assignment (the plantilla PK the employee row already carries). The click stops propagation so it does not also open the employee profile; rows without a plantilla assignment (`plantilla_id` null) keep the plain item label. Styling mirrors the `.employee-name-link` hover/focus treatment but keeps normal weight and no underline at rest. No backend change.
- **API/database changes:** none.
- **Checks:** frontend `npm test` 703/703 (new `employeePlantillaHistoryLink` 2/2); `npx vite build` OK; `npx eslint` clean on touched files (2 pre-existing `react-hooks/set-state-in-effect` errors in untouched effects); `node docs/check-docs.mjs` OK. Unverified: no browser click-through.

## 2026-12-02 — COS Manage Contract date fields use the shared DatePicker

- **Module:** frontend — `src/components/ManageContractModal.jsx`, `src/styles/components/ManageContractModal.css`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** The COS Manage Contract (contract decision) form drew its three date fields from native `<input type="date">` and layered a manual `CalendarDays` icon — the native input already renders its own calendar icon, so two icons showed; the fields also bypassed the shared `DatePicker` used by the rest of the forms.
- **Summary:** The three date fields (New Contract Start Date, New Contract End Date, Effective End Date) now render the shared `DatePicker` (own calendar icon via the component; native input and manual icon removed). Values flow through the existing `YYYY-MM-DD` state unchanged; the existing change handlers already read the `{ target: { name, value } }` event shape the picker emits; errors keep the existing inline message plus the picker's error state; required marks come from the picker's `required` prop. The modal's date fields are scoped to the shared picker's compact 34px/12px surface (documented pattern) instead of the removed native-input styles. No API, validation or submission logic changed.
- **API/database changes:** none.
- **Checks:** frontend `npm test` 703/703; `npx vite build` OK; `npx eslint` clean on touched files; `node docs/check-docs.mjs` OK. Unverified: no browser check of the picker inside the modal.

## 2026-12-02 — Account profile: cached first paint + reload on socket reconnect

- **Module:** frontend — `src/api/accountApi.js`, `src/context/AccountContext.jsx`; test `tests/accountProfileCache.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** after a network change the profile (name/role/Google photo) could sit on initials/placeholders until `/auth/me` resolved; the account fetch had no timeout and was not part of the realtime refresh bus.
- **Summary:** `AccountProvider` seeds from the last successfully loaded account (`readCachedAccount`, localStorage `hris_account_profile`, already cleared on logout/401), shows it immediately, and re-fetches in the background. `/auth/me` now uses `fetchWithTimeout` (20 s) so a hung socket cannot block the profile forever, and a failed/empty load is retried every 5 s until a real account arrives. The profile is registered on `RefreshContext` as `account`, so the existing WebSocket reconnect (`RealtimeProvider.onReconnect` re-runs every loader) and the `online` listener refresh it without a profile-specific socket event.
- **API/database changes:** none.
- **Checks:** `npm test` 701/701 (new `accountProfileCache` 4/4), `npm run build` OK. Unverified: no browser run on a real network switch; the Google-hosted avatar image itself can still be slow on the new network.

## 2026-12-01 — Remove committed merge conflict markers

- **Module:** frontend — `src/components/ExportPreviewModal.jsx`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`. No application logic changed.
- **Cause:** merge commit `9973c89` was created while three files still held conflict markers. `git status` was clean, but Vite failed with `[PARSE_ERROR] Encountered diff marker` on the JSX import.
- **Summary:** kept the passcode-dialog side of both JSX conflicts (the account-password block referenced handlers and state that no longer exist). Kept every entry from both sides of the documentation conflicts; the CHANGELOG now follows its merge policy (newest date first) and the Handoff is ordered newest first. No export behavior, template or employee data changed.
- **Checks:** `npm run build` OK; `node docs/check-docs.mjs` OK; frontend `npm test` 696/697 (only the pre-existing passcode CRLF-regex failure); no markers remain in the repository. Unverified: no browser click-through.

## 2026-11-30 - Documentation consistency audit and fact corrections

- **Module:** docs + `.opencode/commands/test.md`. No application code changed.
- **Summary:** verified active documentation against current source and test runs; corrected stale themes/test counts/failures, Electron and passcode-bypass claims, pagination, position-history matching, refresh-bus behavior, route/API paths, CSS import model, scheduler counts, and database-guide drift. Duplicated rules were removed and historical/obsolete plans were flagged rather than executed. Live `information_schema` facts remain marked `[unverified]`.
- **Checks:** `node docs/check-docs.mjs` after the edits; frontend `npm test` 628/628. Unverified: live DB schema/row counts/triggers and browser behavior.

## 2026-11-30 - Manual previous holders as standalone plantilla-tied records

- **Module:** backend - migrations/migrate_position_history_manual.js, controllers/positionHistoryController.js, middleware/validators.js; frontend - components/position-history/PositionHolderFormModal.jsx, pages/PositionHistoryDetail.jsx, utils/positionHistory.js, utils/positionHistoryAdapter.js, styles/pages/PositionHistoryDetail.css; tests/docs updated.
- **Cause:** Manual previous-holder form used one full-name field and accepted editable position context, risking poorly structured historical records not clearly tied to the selected plantilla item.
- **Summary:** Manual holders are standalone historical records (no employee/service-record link). Form now captures First/Middle/Last/Suffix, appointment period, dates, remarks; plantilla position/item/office are read-only and snapshotted server-side from the selected plantilla_id. Added idempotent migration for structured name columns.
- **API/database changes:** position_history_manual adds nullable first_name, middle_name, last_name, suffix_name; manual-holder POST/PUT now require split names and start date; position-context fields are server-snapshotted.
- **Checks:** node --check backend/controllers/positionHistoryController.js; frontend focused/manual-holder tests pass; full frontend npm test 628/628. Migration not run here.


## 2026-11-30 - Position History uses explicit plantilla links; old holders are manual

- **Module:** backend - controllers/positionHistoryController.js; frontend - pages/PositionHistory.jsx, components/position-history/PositionHistoryOverview.jsx, styles/pages/PositionHistoryDetail.css; docs - BACKEND_GUIDE.md, FRONTEND_GUIDE.md, PROJECT_KNOWLEDGE.md, CHANGELOG.md.
- **Cause:** Legacy service records often lack a plantilla-item link and old title/station inference produced inaccurate "previous holders". Client confirmed old holders should be recorded manually via Add Previous Position Holder.
- **Summary:** Automatic history now counts only service records explicitly linked to the plantilla item (service_record.plantilla_id); title/station/potential/conflicting inference removed. Manual position_history_manual rows remain previous-only holders and count in history/search. Detail overview shows "Current Holder" (name or Vacant). Position History list count shows recorded previous holders only.
- **API/database changes:** none.
- **Checks:** node --check backend/controllers/positionHistoryController.js; frontend positionHistoryManual 16/16, positionManagement 11/11, plantillaPositionDetail 6/6; full frontend npm test 628/628. Browser not checked.

## 2026-11-29 - Position Management rows open the editor directly

- **Module:** frontend - `pages/PlantillaPositions.jsx`, `styles/pages/PlantillaPositions.css`, `tests/positionManagement.test.mjs`; docs - `FRONTEND_GUIDE.md`, `CHANGELOG.md`.
- **Cause:** Position Management still showed a View/Edit Actions column, so editing a record needed an extra target and the row itself was not the primary action.
- **Summary:** Removed the Actions column and made each plantilla row clickable; the row and its position-title button open `/positions/detail/:plantillaId` in view mode. Editing stays on the detail page's existing "Edit position" button. No filters, sort, save path or history drawer changed.
- **API/database changes:** none.
- **Checks:** focused `positionManagement` + `plantillaPositionDetail` 17/17; full frontend `npm test`, `npm run build`, `node docs/check-docs.mjs` and `git diff --check` results in the final report. No browser click-through.

## 2026-11-29 - Reusable floating bar for position edit actions

- **Module:** frontend - `components/FloatingActionBar.jsx`, `pages/PlantillaPositionDetail.jsx`, `styles/pages/PlantillaPositionDetail.css`, `tests/plantillaPositionDetail.test.mjs`; docs - `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CHANGELOG.md`.
- **Cause:** Cancel/Save Changes sat at the end of the long Plantilla Position edit page, so users had to scroll to reach them. The existing `BulkActionBar` already had the right portal/visual treatment but is selection-specific (count, Clear, `actions[]`), so it could not be reused as-is.
- **Summary:** Added `FloatingActionBar`, a small portal wrapper that renders caller-supplied `children` in the existing `BulkActionBar.css` bottom bar (`open`, `label`). `PlantillaPositionDetail` now puts its unchanged Cancel/Save Changes buttons in that bar while editing, with `.ppd-page--editing` bottom padding so the bar does not cover the last section. No save handler, validation, route or blocker change.
- **API/database changes:** none.
- **Checks:** focused `plantillaPositionDetail` 6/6; full frontend `npm test`, `npm run build`, `node docs/check-docs.mjs` and `git diff --check` results in the final report. No browser click-through.

## 2026-11-29 - Password/PIN inputs own a form (console warning fix)

- **Module:** frontend - `components/PinInput.jsx`, `styles/components/SecurityPasscode.css`, `components/SecurityPasscodeScreen.jsx`, `components/ConfirmDialog.jsx`, `components/ArchiveConfirmDialog.jsx`, `components/SecurityPasscodeConfirmDialog.jsx`, `components/TrashCleanupDialog.jsx`, `components/HistoryCleanupDialog.jsx`, `components/ExportPreviewModal.jsx`, `pages/LoginPage.jsx`, `tests/securityPasscodeUnlockForm.test.mjs`, `tests/pinAutoSubmit.test.mjs`; docs - `PROJECT_KNOWLEDGE.md`, `CHANGELOG.md`.
- **Cause:** Both warnings come from Chrome's password-manager DOM analysis. `[DOM] Password field is not contained in a form` fires once per password input without a form owner (the six PIN boxes, the login password field, the identity prompts and password fields in portal dialogs). After those inputs were wrapped, the same analyser logged `[DOM] Multiple forms should be contained in their own form elements` for the unlock form: its heuristic treats more than three password fields (or three alternating text/password groups) in one `<form>` as several forms, and six PIN boxes exceeded it. It was never a nested-form error, despite the wording.
- **Summary:** `PinInput` now renders its six boxes as `type="text"` with `inputMode="numeric"` and masks them with `.pin-box--masked { -webkit-text-security: disc; }`; the eye toggle and brief per-digit flash still reveal digits. The unlock screen owns a real `<form onSubmit={handleSubmit}>` with a submit button, closing before the "Forgot Passcode?" recovery form. The login password field, `ConfirmDialog` children (certificate-history password delete), the identity blocks of `ArchiveConfirmDialog`, `SecurityPasscodeConfirmDialog`, `TrashCleanupDialog`, `HistoryCleanupDialog` and `ExportPreviewModal`'s password field are wrapped in `<form onSubmit={(e) => e.preventDefault()}>`, so Enter still reaches each dialog's existing key handler. No behavior, API, DB or validation change.
- **API/database changes:** none.
- **Checks:** full frontend `npm test` 626/626, `npm run build` OK (pre-existing chunk-size warning), touched-file lint clean except the pre-existing `react-hooks/set-state-in-effect` errors in `SecurityPasscodeScreen.jsx` and `LoginPage.jsx`. No browser run.

## 2026-11-29 — Settings descriptive copy removed; bolded labels stand alone

- **Module:** frontend — `pages/SettingsPage.jsx`, `pages/BackupRecoveryPage.jsx`, `pages/SettingsAbout.jsx`, `pages/SettingsSecurity.jsx`, `pages/SettingsLeaveEntitlements.jsx`, `pages/SettingsRetirement.jsx`, `components/AccountSecurity.jsx`, `components/ChangePasscodeModal.jsx`; docs — `CHANGELOG.md`.
- **Cause:** Settings screens were text-heavy; bolded labels/headings were enough without long descriptive subtitles, helper text and repetitive explanations.
- **Summary:** Removed redundant static descriptive copy under bolded settings titles (Settings, Backup & Restore, About, Security, Application Protection, Leave Entitlements, Retirement Auto-Archiving). Security settings was further decluttered: removed explanatory/helper text under Login Credentials, Login Email, Account Password, Security Passcode, Manual Lock, Automatic Inactivity Lock, inactivity timeout options and the save row; kept essential labels, current values, status indicators, controls, action buttons, and important security warnings (e.g. password change signs out other devices). Trimmed verbose copy in the change-password/change-passcode flows. Made `/settings` default to Appearance & Preferences (`display`) instead of Backup & Restore, and organized the settings nav into groups (General, Security & Privacy, Data Management, HR Configuration). No functionality, API, DB or backend change.
- **API/database changes:** none.

## 2026-11-29 — Plantilla Position Details becomes a full page

- **Module:** frontend — new `pages/PlantillaPositionDetail.jsx`, `styles/pages/PlantillaPositionDetail.css`, `tests/plantillaPositionDetail.test.mjs`; changed `pages/PlantillaPositions.jsx`, `routes/index.jsx`, `tests/positionManagement.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CHANGELOG.md`.
- **Cause:** The Positions list opened a cramped modal editor for both View and Edit, with mixed floating-label fields and no dedicated place to read a position.
- **Summary:** Added `/positions/detail/:plantillaId` (`?edit=1` opens the form). View mode shows the existing 11 plantilla fields as text in Basic Information, Organizational Assignment and Position Classification cards; edit mode uses plain text inputs plus searchable `ComboField` dropdowns for the eight FK fields, reusing `getPositionForEdit`, `updatePosition`, `validatePositionEdit` and `buildPositionEditPayload`. Header carries Back to Positions (restoring the list URL/filters) and a prominent Edit action; Save Changes/Cancel sit below the form. `useBlocker` and `beforeunload` warn about unsaved edits. The legacy Position History drawers are unchanged.
- **API/database changes:** none — same session-gated endpoints, same `plantilla_information` columns, no new tables or records.
- **Checks:** focused position-detail/management suites pass; full frontend `npm test` 625/625, build OK (pre-existing chunk-size warning), touched-file lint clean, docs check and `git diff --check` in the final pass.

## 2026-11-29 — Settings categories and route-driven navigation

- **Module:** frontend — `pages/SettingsPage.jsx`, `routes/index.jsx`, `styles/pages/Settings.css`; new `tests/settingsNavigation.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CHANGELOG.md`.
- **Cause:** The Settings rail grouped features by convenience (e.g. Retirement under HR while System Settings mixed planned global options), and the selected item never changed: the layout is a static-route parent, so `useParams()` had no category and always fell back to `display`.
- **Summary:** Reorganized into five logical groups — General, Account & Security, Data Management, HR Configuration (Leave Entitlements, Retirement & Archiving) and System Configuration (four planned pages). Replaced the split `system` preview route with four explicit coming-soon routes matching the new items (old `/settings/system` redirects to General System Settings); no existing page was moved and no duplicate created. Active state now comes from `useMatch("/settings/:category")` so refresh, direct URLs and back/forward highlight exactly one item. Added group separators and a responsive grid rail at ≤768px; blue active styling unchanged. System activity remains on `/history` (System tab) because it is not a Settings feature today.
- **API/database changes:** none.
- **Checks:** focused settings/leave/passcode suites passed; full frontend `npm test`, build, lint, docs check and `git diff --check` in the final verification pass.

## 2026-11-29 — Reserved backup storage folder

- **Module:** backend — new `storage/backups/README.md` and `backend/.gitignore` exception; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** Backup & Restore had no designated place for backup artifacts; the page is still mock UI, so no backup files existed anywhere.
- **Summary:** Added `backend/storage/backups/` alongside `certificates/` and `exports/` with a short README; `.gitignore` changed from `storage/` to `storage/*` with a README-only exception so the folder exists on a fresh clone while backup files stay ignored, like certificates and exports. Nothing writes there yet; generated backups belong there (outside the web root, downloads only via authenticated endpoints). No API, UI or DB change.
- **API/database changes:** none.
- **Checks:** folder and README verified on disk; no tests or build needed because no application code changed.

## 2026-11-29 — Restore confirmations use the configured Application Lock

- **Module:** frontend — `components/ArchiveConfirmDialog.jsx`, `styles/components/ArchiveConfirmDialog.css`, `pages/Archive.jsx`, `pages/TrashBin.jsx`; new `tests/restoreIdentityDialog.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `SECURITY_RULES.md`.
- **Cause:** Restore confirmations in Archive and Trash Bin (single and bulk) still asked the user to type `restore`, while destructive confirmations had moved to the account's configured Application Lock — the same account got two different confirmation styles.
- **Summary:** `ArchiveConfirmDialog` gained an opt-in `requireIdentity` mode. The four restore dialogs render `PinInput` (6-digit PIN) or `SecurityPasscodeField` (alphanumeric) from `passcodeType`, verify via the shared `verifyPasscode` call before invoking the restore handler, and reuse the same lockout/error feedback as the delete dialogs. Restore titles, body text and the green theme are unchanged; archive/trash/move confirmations still use their typed word. No restore request payload or endpoint guard changed — restore endpoints remain session-gated.
- **API/database changes:** none.
- **Checks:** focused restore/identity suites 9/9, full frontend `npm test` 616/616, `npm run build` OK (pre-existing CSS minify and chunk-size warnings), touched-file lint clean. No browser click-through with a PIN-configured account.

## 2026-11-29 — Destructive confirmations follow the configured Application Lock

- **Module:** frontend — `components/SecurityPasscodeConfirmDialog.jsx`, `components/HistoryCleanupDialog.jsx`, `components/TrashCleanupDialog.jsx`; new `tests/destructiveAuthDialogs.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `SECURITY_RULES.md`.
- **Cause:** Permanent-delete confirmations (Trash Bin single/bulk purge and cleanup, History cleanup) always rendered the alphanumeric `SecurityPasscodeField`, even for accounts configured with a 6-digit PIN. Service Record, COS/JO and Suspension prompts already switched on `passcodeType`, so the same account got two different confirmation UIs for destructive actions.
- **Summary:** The three permanent-delete dialogs now read `passcodeType` from `SecurityPasscodeContext` and render `PinInput` for PIN accounts or `SecurityPasscodeField` for alphanumeric accounts; labels and inline errors say "6-digit PIN" or "Security Passcode" accordingly. The `WARNING: This is a destructive operation. Data cannot be recovered.` banner, the confirm word, preview counts, lockout handling and submit locks are unchanged. Server behavior is untouched: `requirePasscodeForDestructiveAction` compares the submitted value against the same stored bcrypt hash for either type, and the dialog's `/verify` call remains immediate feedback only. Certificate deletions still use the account password and were deliberately left alone.
- **API/database changes:** none.
- **Checks:** focused destructive/auth/suspension suites 12/12, full frontend `npm test` 613/613, `npm run build` OK (pre-existing CSS minify and chunk-size warnings), touched-file lint clean. No browser click-through with a PIN-configured account.

## 2026-11-28 — One shared SearchBar and right-anchored filter toolbars

- **Module:** frontend — new `components/SearchBar.jsx` and `styles/components/SearchBar.css`; updated `components/EmployeeToolbar.jsx`, `components/ContractofServiceToolbar.jsx`, `components/CertificateHistory.jsx`, `components/ExportPreviewModal.jsx`, `components/RetirementMonitoringCard.jsx`, `components/organizational-unit/OrganizationalUnitSidebar.jsx`, `components/organizational-unit/PlantillaItemsTable.jsx`, `pages/Archive.jsx`, `pages/TrashBin.jsx`, `pages/Dashboard.jsx`, `pages/History.jsx`, `pages/PositionHistory.jsx`, `pages/PlantillaPositions.jsx`, `styles/pages/History.css`; new `tests/searchBar.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** Each page had its own search wrapper, width, icon placement and clear button (some had no icon), so the same filter control looked inconsistent across the app; in the shared flex toolbars the search could also grow and push the Filters/Sort controls sideways.
- **Summary:** One 40px / 420px-max pill with a leading magnifier and trailing clear button now owns the markup and CSS for every typed list/toolbar search. Pages keep their own state, filtering, debounce, placeholder and `ariaLabel`; the four uppercase toolbars opt into `.search-bar--uppercase`. Toolbars with adjacent controls add `.search-filter-row`: search occupies the left column and everything from the second child onward is pinned right, so filter buttons stay put. The rule relaxes when toolbars wrap at ≤1100px and the search fills the row at ≤700px. Searchable combos and password/date/PIN inputs are deliberately out of scope. No filtering, API, route or DB behavior changed.
- **API/database changes:** none.
- **Checks:** focused search/layout/certificate/org-unit/position suites 27/27, full frontend `npm test` 611/611, `npm run build` OK (pre-existing CSS minify and chunk-size warnings), `git diff --check` clean apart from pre-existing CRLF warnings. Touched-file lint shows only pre-existing errors/warnings in `ContractofServiceToolbar.jsx`, `EmployeeToolbar.jsx`, `RetirementMonitoringCard.jsx` and `PositionHistory.jsx`. No browser click-through.

## 2026-11-28 — Removed self-explanatory header subtitles from Positions

- **Module:** frontend — `pages/PositionManagement.jsx`, `pages/PositionHistory.jsx`, `pages/PlantillaPositions.jsx`, `pages/PositionHistoryDetail.jsx`, `styles/pages/PositionHistory.css`, revised `tests/positionManagement.test.mjs` and `tests/positionHistoryManual.test.mjs`; docs — `PROJECT_KNOWLEDGE.md`.
- **Cause:** The shell, both tab pages and the detail page repeated what the visible controls and columns already say (e.g. "Recorded position history and official plantilla position records."). A follow-up found `PositionHistory.jsx` still had a default "Registry of plantilla positions, their occupants, and recorded holders." subtitle, which rendered in the embedded tab even after the shell stopped passing one.
- **Summary:** Removed the shell subtitle, the Position Management page subtitle and the detail-page header subtitle; removed the `subtitle` prop, default copy, render path and unused CSS from `pages/PositionHistory.jsx`. No route, API, DB or behavior changed. Guards pin that no subtitle markup or default copy returns.
- **API/database changes:** none.
- **Checks:** focused position suites 26/26, full frontend suite 618/618, touched JS lint clean, docs check OK, build OK (pre-existing CSS minify/chunk warnings). No browser click-through.

## 2026-11-28 — Notification Center tab bar pill + category filter

- **Module:** frontend — `styles/components/NotificationItem.css`, `styles/pages/NotificationCenter.css`, `pages/NotificationCenterPage.jsx`, `utils/notificationCenter.js`, `tests/notificationCenter.test.mjs`; docs — `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** The Notification Center tab bar rendered as a full-width underlined strip, visually longer than the compact pill tabs used by the Archive/Trash Bin pages.
- **Summary:** `.notification-tabs` now uses the same pill container as `.archive-tabs` (`width: fit-content`, 4px padding, 12px radius); tabs use the archive tab shape (9px radius, content-sized, active with shadow). At ≤700px the tabs go full-width/equal-split like Archive. Added a Category dropdown (`NOTIFICATION_CATEGORY_OPTIONS` in `utils/notificationCenter.js`) to the existing filter row, filtering the visible list by notification event `type` (Birthday, Retirement, Optional Retirement, Archive, Contract Expiration, Contract Ended, Suspension Ended); `filterNotifications` takes an optional `category`, `emptyStateCopy` takes the category. No API, DB or backend change.
- **API/database changes:** none.
- **Checks:** focused notification suites 6/6 (incl. new category-filter test); full frontend suite 618/618 pass; eslint clean on touched files.

## 2026-11-28 — Automatic Data Refresh removed; WebSocket realtime is the refresh path

- **Module:** frontend — `contexts/RefreshContext.jsx`, `context/ThemeContext.jsx`, `utils/refreshPreferences.js`, `components/DisplaySettings.jsx`, `styles/components/DisplaySettings.css`, `components/Navbar.jsx`, `styles/components/Navbar.css`, deleted `tests/displaySettingsAutoRefresh.test.mjs`, `tests/navbarManualRefresh.test.mjs`, `components/AutoRefreshIndicator.jsx`, `styles/components/AutoRefreshIndicator.css`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Cause:** The authenticated WebSocket hub (`realtimeClient` + `RealtimeProvider`, post-commit mutation hints → targeted `RefreshContext` refreshes, reconnect re-fetch) already covers push-driven sync, so the separate Automatic Data Refresh polling feature was redundant.
- **Summary:** Removed the automatic refresh feature: the `RefreshContext` polling scheduler (interval timer, hidden-tab skip, in-flight guard, next-refresh tracking), the Settings → Appearance & Preferences "Automatic Data Refresh" card (toggle, interval dropdown, status lines), the auto-refresh preference plumbing (`autoRefreshEnabled`, `refreshIntervalMs`, `REFRESH_INTERVAL_OPTIONS` in user preferences), and the navbar refresh button (`AutoRefreshIndicator` + wiring + CSS). The WebSocket realtime push is now the only refresh path; the manual refresh bus (`refresh`/`refreshAll`/`isRefreshing`/`lastSyncedAt`) remains for the WebSocket provider and future callers. Stored preferences may keep stale `autoRefresh*` keys until trimmed by the (now theme-only) normalizer on the next preferences save. No backend change.
- **API/database changes:** none. No new endpoint or schema change; user preferences JSON may retain legacy auto-refresh keys until overwritten.

## 2026-11-28 — Sidebar is Positions; editable tab is Position Management

- **Module:** frontend — `components/Sidebar.jsx`, `pages/PositionManagement.jsx`, `pages/PlantillaPositions.jsx`, `pages/PositionHistoryDetail.jsx`, `components/position-history/PositionDetailsDrawer.jsx`, `styles/components/PositionManagement.css`, revised `tests/positionManagement.test.mjs`; docs — `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `CURRENT_STATE.md`, `TASK_TRACKER.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** "Plantilla Management" named both the sidebar entry and the editable tab, which was redundant; the user wants the sidebar to say Positions and the editing tab to say Position Management.
- **Summary:** Sidebar and shell title are now "Positions"; the tab, its page heading and the details drawer note say "Position Management"; the detail page back button says "Back to Positions". Position History stays first/default and unchanged. No route, API, DB or behavior change.
- **API/database changes:** none.
- **Checks:** focused position suites 29/29; full frontend suite and docs check follow. Pre-existing `Sidebar.jsx` lint errors were not touched.

## 2026-11-28 — Removed the invented "Assigned" employment status

- **Module:** backend — `controllers/positionHistoryController.js`; frontend — `utils/positionHistoryAdapter.js`, `components/position-history/PositionDetailsDrawer.jsx`; tests — `backend/tests/positionManualHolders.test.js`, `frontend/tests/positionManagement.test.mjs`; docs — `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** `GET /positions/history/:plantillaId` fabricated `assignmentStatus: 'Assigned'` / `'Unassigned'` when no real status was available, and the adapter fed that into the "Employment Status" field, showing a label that does not exist in `employment_statuses`.
- **Summary:** `assignmentStatus` now uses the real `history.currentHolder.employmentStatus` or `null`; the adapter prefers `position.currentEmployee.employmentStatus` (from `employment_statuses`) and falls back to "Not recorded"; the drawer shows "Not recorded" for an empty assignment status. No endpoint, table or label data was added.
- **API/database changes:** response field `assignmentStatus` can now be `null` instead of a synthetic string; no schema change.
- **Checks:** backend position suites 9/9, focused frontend suites 26/26, live detail controller still 200 with real "Permanent" status, docs check OK. No browser click-through.

## 2026-11-28 — Position detail restored to the committed profile + table layout

- **Module:** frontend — `pages/PositionHistoryDetail.jsx`, `styles/pages/PositionHistoryDetail.css`, `tests/positionHistoryManual.test.mjs`.
- **Cause:** Converting the detail page from the committed mock fixture to real API data also added a backend-notes block and renamed the "Previous Holder(s)" summary pill to "Manually Recorded", so the page no longer matched the committed layout the user expected.
- **Summary:** Removed the notes block and its CSS and restored the original pill label/count (`summary.previous`, singular/plural). Kept the real `GET /positions/history/:plantillaId` loader, loading/error states, profile overview, holder table, exports and real manual-holder writes. A source-level guard in `positionHistoryManual.test.mjs` pins the committed layout while still requiring the API-backed data path.
- **API/database changes:** none.
- **Checks:** focused position suites 26/26, frontend `npm test` 617/617, touched JS lint clean. No browser click-through or build rerun.

## 2026-11-28 — Applied the missing manual-holder table migration

- **Module:** database — applied existing `backend/migrations/migrate_position_history_manual.js` to `hris` and `hris_test`; docs — `DATABASE_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Cause:** `GET /positions/history/:plantillaId` always 500'd with "Could not load this position history" because `loadManualHolders()` queries `position_history_manual`, but the migration that creates it had never been run on the live schema (source-level tests only asserted that the migration file existed).
- **Summary:** Ran the idempotent migration on both schemas; it created the table in each and reports "already exists" on a second run. No existing table or row was altered. The dedicated profile + holder-table page now loads: direct controller reproduction against `hris` returned 200 with holders for plantilla 1. The row click itself was not the cause.
- **API/database changes:** new table `position_history_manual` (manual previous holders only, FK → `plantilla_information`, soft-delete `deleted_at`); no endpoint or code change.
- **Checks:** controller-level reproduction 200 / 1 holder; migration idempotency re-run OK; frontend and backend position suites unchanged. No browser click-through.

## 2026-11-28 — Position History row click restored to the position profile page

- **Module:** frontend — `pages/PositionHistory.jsx`, `tests/positionManagement.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** The earlier two-tab work rewired the history row's click/keyboard handler to the read-only details drawer, so clicking a position no longer opened its dedicated profile + holder table; only the History row-action button still did.
- **Summary:** Row click and Enter/Space now call `openFullHistory(position)` again and navigate to `/position-history/:plantillaId`, which renders `PositionHistoryOverview` (position profile) and `PositionHistoryTable` (holder table) from `GET /positions/history/:plantillaId`. The Eye button still opens the drawer as an extra; no data, columns, filters or endpoints changed. Guarded by a source-level regression assertion in `positionManagement.test.mjs`.
- **API/database changes:** none.
- **Checks:** focused position suites pass; full frontend suite and docs check pass. No browser click-through.

## 2026-11-28 — Plantilla Management separates history from plantilla-only editing

- **Module:** frontend — `pages/PositionManagement.jsx`, new `pages/PlantillaPositions.jsx`, new `utils/plantillaPositions.js`, new `styles/pages/PlantillaPositions.css`, `components/position-history/PositionEditDrawer.jsx`, `styles/components/PositionEditDrawer.css`, `components/position-history/PositionDetailsDrawer.jsx`, `components/Sidebar.jsx`, revised `tests/positionManagement.test.mjs`; docs — `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `TASK_TRACKER.md`.
- **Cause:** Module naming and tab order no longer matched the work: Position History is a dedicated record of past holders, while direct edits concern only the official plantilla row. Reusing the history table for both mixed occupancy/historical columns into the plantilla workflow.
- **Summary:** Renamed the module to Plantilla Management. `/positions` now has exactly two tabs: Position History (first/default, with `pages/PositionHistory.jsx` left unchanged) and Plantilla Positions. The new plantilla-only page reuses `GET /positions/history` with no employee/occupancy filters, filters/sorts on plantilla fields only, shows item number, title, grade, operating unit and position level, and opens the prepopulated drawer for details/direct edits. Current employee, previous holders, occupancy, status and history links are gone from that page/editor. No request/approval workflow exists or is shown.
- **API/database changes:** none — no table, column, endpoint or workflow was added; the existing `GET /positions/history`, `GET /positions/:plantillaId/edit` and `PUT /positions/:plantillaId` contracts and the existing detail/manual-holder endpoints are unchanged.
- **Checks:** focused position suites 28/28; full suite, build and docs checks were not rerun for this change yet.

## 2026-11-28 — Position Management reduced to Positions and Position History

- **Module:** frontend — `pages/PositionManagement.jsx`, `components/position-history/PositionDetailsDrawer.jsx`, `styles/components/PositionManagement.css`, revised `tests/positionManagement.test.mjs`; docs — `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `TASK_TRACKER.md`.
- **Cause:** Position Registry was the same live listing as Positions, and Modification Requests had no backend contract, so both tabs were dead weight. The details drawer also carried a Modifications tab that could only report its own absence.
- **Summary:** `/positions` now has exactly two sections: Positions (default, with direct editing) and Position History (read-only). Registry information stays in the shared listing's item number, title, salary grade, operating unit, current employee and status columns. The unused EmptyState panel, its icons/imports and `.pm-unavailable` CSS were removed; the details drawer now shows Overview, Assignment and History only. Legacy `/position-history` URLs, the history API, the edit API and manual-holder workflows are untouched.
- **API/database changes:** none — no table, column, endpoint or workflow was added.
- **Checks:** frontend position suites 27/27, full `npm test` 615/615, `npm run build` OK (pre-existing CSS minify/chunk warnings), docs check and `git diff --check` clean apart from pre-existing CRLF warnings; the two touched JSX files lint clean. No backend, API or database change was made, so backend suites were not rerun.

## 2026-11-28 — Positions section edits existing plantilla records directly

- **Module:** backend — `routes/positionHistoryRoutes.js`, `controllers/positionHistoryController.js`, `middleware/validators.js`, `tests/positionEdit.test.js`; frontend — `pages/PositionManagement.jsx`, `pages/PositionHistory.jsx`, `components/position-history/PositionEditDrawer.jsx`, `components/position-history/PositionDetailsDrawer.jsx`, `api/positionHistoryApi.js`, `utils/positionEdit.js`, `styles/components/PositionEditDrawer.css`, `tests/positionEdit.test.mjs`, revised `tests/positionManagement.test.mjs`; docs — `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `TASK_TRACKER.md`.
- **Cause:** Positions and Position Registry were the same read-only list, and the only writes in the module concerned manually entered previous holders. Users needed to edit an existing plantilla item's own fields without creating a second catalog, duplicating records, or inventing an approval queue.
- **Summary:** `/positions` now has distinct Positions, Position Registry, Modification Requests and Position History sections over the same live listing. Only Positions adds a Pencil action opening a prepopulated drawer: it fetches the real row plus lookup options, validates every field locally, saves through the real backend, reports success/failure with keyed toasts and refreshes the list. The drawer also shows the current occupant, vacancy and a full-history link. Registry and History stay observational; holder data still comes only from `GET /positions/history/:plantillaId` and manual-holder endpoints are unchanged. Modification requests and assignment stay explicitly unavailable because those contracts still do not exist.
- **API/database changes:** additive session-gated `GET /api/positions/:plantillaId/edit` → `{ position, options }` and `PUT /api/positions/:plantillaId` → `{ message, position }`. The PUT is a whitelisted partial UPDATE of 11 existing `plantilla_information` columns; no new table/column, record, employee, service record, holder or history write. Validation mirrors the schema (item ≤30, year 1901–2155, grade 1–127, valid FK ids), the existing `unique_plantilla_item` tuple is checked before write (409 on collision), and the change is attributed in `system_log` through the session actor. No role middleware was added.
- **Checks:** backend `positionEdit` + `positionManualHolders` 8/8 and syntax checks OK; frontend position suites 27/27, full `npm test` 615/615, `npm run build` OK (pre-existing CSS minify/chunk warnings), docs check and `git diff --check` clean. New frontend files lint clean; `PositionHistory.jsx` retains its two pre-existing `set-state-in-effect` errors. No browser click-through or live PUT was run against production data.

## 2026-11-28 — Position Management wraps the existing history module with real API data

- **Module:** frontend — `src/pages/PositionManagement.jsx`, `src/pages/PositionHistory.jsx`, `src/pages/PositionHistoryDetail.jsx`, `src/components/position-history/*`, `src/utils/positionHistoryAdapter.js`, `src/utils/positionHistory.js`, `src/routes/index.jsx`, `src/components/Sidebar.jsx`, `src/styles/components/PositionManagement.css`, `src/styles/components/PositionDetailsDrawer.css`; tests — `frontend/tests/positionManagement.test.mjs`, revised `positionHistoryManual.test.mjs`; docs — `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `TASK_TRACKER.md`.
- **Cause:** Position Title History exposed real plantilla/holder data, but the redesigned detail view was still mock-only and there was no module-level navigation for registry, requests and history; the requested workflow had to be built without inventing contracts.
- **Summary:** `/positions` is the sidebar entry and a `?section=` shell for Registry, Modification Requests and Position History. Registry/History reuse the live listing (URL-preserved search/filters/sort, API record count, sortable columns and row actions). View Details opens a desktop side drawer / mobile full-screen dialog with Overview, Assignment, History and Modifications tabs; View Position History keeps the dedicated page. Both detail views read `GET /positions/history/:plantillaId`; `positionHistoryAdapter.js` maps the API fields onto the existing tables/forms. Only manual previous holders are created/edited/deleted through the three existing `manual-holders` endpoints; detected/system holders stay read-only. No Edit Position or Manage Employee Assignment action is exposed: there is no position-edit request, approval/RBAC or dedicated assignment API, so those sections/tabs show explicit unavailable/read-only states instead of simulating writes. Legacy `/position-history` and `/position-history/:plantillaId` URLs still work. `data/positionHistoryDetail.js` is now a test fixture only.
- **API/database changes:** none; no backend field renames or schema writes.
- **Checks:** targeted position suites 23/23, frontend `npm test` 611/611, `npm run build` OK, docs check OK, `git diff --check` clean. New/changed position files lint clean except the pre-existing `set-state-in-effect` errors in `PositionHistory.jsx`. No browser click-through or live API smoke test.
- **Blocked follow-up:** F-003 needs an agreed request/status/approval + assignment contract and authorization before the unsupported workflows can be implemented.

## 2026-11-28 — Login validation now shows one field error instead of competing alerts

- **Module:** frontend — `src/pages/LoginPage.jsx`, `src/styles/pages/login.css`; test — `frontend/tests/loginPasswordFeedback.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Cause:** an incorrect password produced three messages for the same failure — a top-of-card "Sign-in failed" popup, a red input border, and a second inline banner — plus a generic combined message for empty fields.
- **Summary:** a 401 now produces exactly one inline error under the password field: a 400 ms ±6 px shake, a border transition to the danger token, and a 200 ms fade-in of an `AlertCircle` icon plus message. No validation popup and no top banner for wrong credentials. Empty/malformed fields get field-specific messages through the same inline helper; server/network failures go to the app-wide toast (`showError` with a `login` key), account restrictions to one dedicated `AccountStatusNotice`, and the existing `?backend=down` banner stays for a failed session check. Editing a field clears its own error; the password is never cleared. A `useRef` guard blocks double submits before `busy` commits, and `prefers-reduced-motion` disables the animation. The earlier `className` hook added to `AccountStatusNotice` was reverted — the shared component is unchanged.
- **API/database changes:** none.
- **Checks:** targeted `loginPasswordFeedback.test.mjs` 8/8, frontend `npm test` 603/603, `npm run build` OK, docs check OK. One pre-existing ESLint error remains in `LoginPage.jsx` (`setGoogleStatus` in effect); the unused `Link` import was removed and no new lint findings were added. No browser click-through.

## 2026-11-27 — Suspended Service Record row omits an empty reason and centres its badge

- **Module:** frontend — `src/components/ServiceRecordTable.jsx`, `styles/components/ServiceRecordTable.css`; test — `frontend/tests/serviceRecordSuspensionRow.test.mjs`.
- **Cause:** the dedicated Suspended row always rendered a "Not Specified" reason beside the badge, which misaligned the label when the suspension had no remarks; the badge also hugged the left edge of the Date / Cause cell.
- **Summary:** the reason span is rendered only when a cause exists; an undetailed suspension now shows just the SUSPENDED badge, centred by `justify-content: center` on the cause-content wrapper. Other Service Record columns keep their existing Not Specified placeholders.
- **API/database changes:** none.
- **Checks:** targeted `serviceRecordSuspensionRow.test.mjs` 7/7, ESLint clean. No browser visual check.

## 2026-11-27 — Suspension remove wording clarified without a new icon

- **Module:** frontend — `src/components/Suspension.jsx`, `styles/components/Suspension.css`; test — `frontend/tests/suspensionManagement.test.mjs`; docs — `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** a live suspension's soft-remove used a trash icon with a vague "Remove suspension" label. A short-lived Archive icon was reverted: soft-removed rows stay in the same table (`removed_at` is set), so nothing is archived and there is no archive destination to imply.
- **Summary:** both rows keep the `Trash2` icon; the live-row tooltip, aria-label, confirmation prompt and success toast say "Remove from active suspensions (kept in history)", while an already-removed row says "Delete suspension history". Behavior is unchanged: the first soft-removes, the second permanently deletes.
- **API/database changes:** none.
- **Checks:** targeted `suspensionManagement.test.mjs` + `suspensionStatus.test.mjs` 16/16, ESLint clean. No browser hover check.

## 2026-11-27 — Suspension end states are recorded and renamed

- **Module:** backend — `migrations/migrate_suspension_removal_action.js`, `controllers/employeeController.js`, `middleware/validators.js`; frontend — `api/employeeApi.js`, `pages/EmployeeProfile.jsx`, `utils/suspensionStatus.js`, `components/Suspension.jsx`, `styles/components/Suspension.css`; tests — `backend/tests/suspensionSync.test.js`, `frontend/tests/suspensionStatus.test.mjs`, `frontend/tests/suspensionManagement.test.mjs`; docs — `BACKEND_GUIDE.md`, `DATABASE_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Cause:** the Remove form's Completed Suspension / Early Lifting choice was dropped before the API call and survived only in the audit reason, so a soft-removed row could only be labelled "Removed".
- **Summary:** soft-remove now accepts a validated `action` and stores it in `personnel_suspension.removal_action`; the shared derivation shows Active / Pending / Served / Lifted (plus No Record) in both the Suspension tab and Service Record. Legacy rows without an action show Served; no date-based guessing or audit-text backfill.
- **API/database changes:** additive nullable `removal_action` ENUM column; `POST .../remove` gained an optional action field, `GET .../suspensions` returns it. No endpoint removed; old callers still work.
- **Checks:** migration applied to `hris` and `hris_test` (both 40 tables / 2 triggers, column matches); `ENV_FILE=.env.test node tests/suspensionSync.test.js` 15/15; frontend `npm test` 595/595; ESLint clean on touched frontend files; `node docs/check-docs.mjs` OK. No browser click-through. Quick-remove paths that do not collect an action still show Served.

## 2026-11-25 — Unlock screen no longer nests a form

- **Module:** frontend — `src/components/SecurityPasscodeScreen.jsx`; test — `frontend/tests/securityPasscodeUnlockForm.test.mjs`; docs — `docs/PROJECT_KNOWLEDGE.md`.
- **Cause:** Chrome reported `[DOM] Multiple forms should be contained in their own form elements` with `<form class="security-passcode-unlock-form">` as the nested form. That markup was not part of the suspension edits (the file had no diff) — the lock screen's own inner form can be treated as nested when a stale HMR tree or another surrounding form is present.
- **Summary:** the unlock input group is now a plain `<div class="security-passcode-unlock-form">` with a `type="button"` Unlock button and an Enter-key handler that calls the same `handleSubmit`. PIN auto-complete, lockout/error rendering, recovery form and setup form are unchanged. No account-loading or auth behavior was altered.
- **API/database changes:** none.
- **Checks:** focused passcode suites 18/18, frontend `npm test` 594/594, `npm run build` OK, `node docs/check-docs.mjs` OK. ESLint on `SecurityPasscodeScreen.jsx` still reports the one pre-existing `set-state-in-effect` warning in `AccountIdentity` (line 171), untouched by this change. Unverified: no browser confirmation that the Chrome issue is gone; `docs/FRONTEND_GUIDE.md` remains conflicted and was intentionally untouched.

## 2026-11-25 — Suspension identity prompt follows the configured lock type

- **Module:** frontend — `src/components/Suspension.jsx`; test — `frontend/tests/suspensionManagement.test.mjs`; docs — `docs/SECURITY_RULES.md`, `docs/PROJECT_KNOWLEDGE.md`.
- **Cause:** the Suspension tab's remove/delete confirmation still rendered the old alphanumeric-only `SecurityPasscodeField`, so a user whose Application Lock was a 6-digit PIN was asked for a "Security Passcode" instead of their PIN.
- **Summary:** Suspension now reuses `useServiceRecordAuth` + `ServiceRecordAuthDialog`, the same modal already used by Service Record actions. It reads `passcodeType` from `SecurityPasscodeContext` and renders `PinInput` when the configured lock is `pin`, otherwise the alphanumeric field. The in-dialog error state and inline passcode field were removed; backend failures now surface through the shared toast. The delete button is disabled while the identity prompt is open, and cancelling leaves the record untouched. Both live soft-remove and permanent history delete go through this prompt.
- **API/database changes:** none. The suspension write endpoints stay session-gated exactly as before; the modal's `/security-passcode/verify` call remains immediate feedback, not a replacement server guard.
- **Checks:** focused frontend suspension suites 22/22, frontend `npm test` 592/592, `npm run build` succeeds, `npx eslint` on `Suspension.jsx` and the focused test clean, `node docs/check-docs.mjs` OK. Unverified: no browser click-through with an actual PIN-configured account; `docs/FRONTEND_GUIDE.md` remains conflicted and was intentionally untouched.

## 2026-11-25 — Suspension history can be managed from the Suspension tab

- **Module:** frontend — `src/components/Suspension.jsx`, `src/components/SuspensionForm.jsx`, `src/components/ServiceRecordTable.jsx`, `src/pages/EmployeeProfile.jsx`, `src/api/employeeApi.js`, `src/styles/components/Suspension.css`; backend — `routes/employeeRoutes.js`, `controllers/employeeController.js`; tests — `frontend/tests/suspensionManagement.test.mjs`, `serviceRecordSuspensionRow.test.mjs`, `backend/tests/suspensionSync.test.js`; docs — `docs/BACKEND_GUIDE.md`, `docs/PROJECT_KNOWLEDGE.md`.
- **Cause:** a removed suspension still produced a locked `SUSPENDED` row in Service Record, while the Suspension tab only listed history — no Edit at all, and no way to delete a Removed row — so the event could not be managed or cleaned up from either screen.
- **Summary:** Service Record now excludes soft-removed suspensions (they stay in Suspension History only), matching the backend's removal of the mirror row. Every Suspension-history row owned by that module has a Delete action: live rows use the existing soft-remove, Removed rows use permanent history deletion. Edit is offered only while a suspension is active — completed or Removed rows are immutable. The form prefills the selected row and updates that exact `suspension_id`; the passcode is a confirmation gate and is no longer written into the audit reason. Historical/archived profiles get read-only rows. This supersedes the earlier "soft-removed suspensions keep a dated Service Record row" behaviour.
- **API/database changes:** adds `DELETE /api/employees/:id/suspensions/:suspensionId`, restricted server-side to rows with `removed_at IS NOT NULL`; live rows still get 404 so the soft-remove flow cannot be bypassed. No schema change.
- **Checks:** `backend/tests/suspensionSync.test.js` 15/15 (new live-delete-404 / history-delete case); focused frontend suspension suites 21/21; frontend `npm test` 591/591; `npm run build` succeeds; `npx eslint` on touched source files clean. `node docs/check-docs.mjs` OK. Unverified: no browser click-through of the new row actions, edit form or passcode dialog; `docs/FRONTEND_GUIDE.md` remains conflicted and was intentionally untouched.

## 2026-11-25 — Dedicated Suspension rows in Service Record

- **Module:** frontend — `src/pages/ServiceRecord.jsx`, `src/components/ServiceRecordTable.jsx`, `src/utils/suspensionStatus.js`, `src/styles/components/ServiceRecordTable.css`; tests — `frontend/tests/serviceRecordSuspensionRow.test.mjs`, `suspensionStatus.test.mjs`; docs — `docs/PROJECT_KNOWLEDGE.md`.
- **Cause:** suspension entries were rendered as ordinary appointment rows with a status pill, so a suspension could look like part of an employment row and an ongoing/soft-removed suspension had no Service Record row at all.
- **Summary:** the page now keeps the full `GET /suspensions` history and hides only the linked, non-Original-Appointment mirror rows from the appointment list. `ServiceRecordTable` emits one dedicated `service-suspension-row` per suspension and merges it into the appointment stream by From date, so a service record added after the suspension appears below it; soft-removed suspensions keep their dated place and undated rows go last. From/To and duration stay in their own columns, while the red `SUSPENDED` badge sits inside Date / Cause beside the user's reason (or `Not Specified`); Status, Designation, Salary and Station stay blank so the badge never repurposes the appointment Status column. The row has its own three-dot menu that only opens the existing "Go to Suspension Records" dialog for that specific suspension; Separation and all appointment edit/view/delete paths are unchanged. Duration uses the mirror's `leave_without_pay` when present and otherwise the same inclusive `"<n> day(s)"` calculation the backend writes, so a one-month suspension reads `30 days`.
- **API/database changes:** none — reads the existing suspension endpoint only; no service-record, suspension or separation row is written or deleted.
- **Checks:** focused suspension suites 16/16 (including badge placement and date-ordered interleaving); frontend `npm test` 586/586; `npm run build` succeeds; `npx eslint` on the three touched source files reports only the two pre-existing `setState`-in-effect warnings in `ServiceRecord.jsx`. `node docs/check-docs.mjs` OK. Unverified: no browser click-through of the dedicated rows, action popup or narrow-width table; `docs/FRONTEND_GUIDE.md` was conflicted and intentionally left untouched.

## 2026-11-25 — Block Service Record creation during suspension

- **Module:** backend — `controllers/employeeController.js`, `tests/serviceRecordSuspensionGuard.test.js`; docs — `docs/BACKEND_GUIDE.md`, `docs/PROJECT_KNOWLEDGE.md`.
- **Cause:** nothing stopped a manual promotion, step increment or historical entry from being appended while an employee was under suspension; only suspension-owned mirror rows were protected from direct edit/delete.
- **Summary:** `rejectSuspendedWrite()` now runs at the top of `appendServiceRecord()` and `addPreviousServiceRecord()` and returns 409 before any transaction. It reuses the same "currently suspended" expression as the Employees `suspension` filter: effective status name contains "suspend" or a non-removed `personnel_suspension` row covers today. Upcoming/completed suspensions and the suspension sync's mirror writes are unaffected; corrections, voids and contract records untouched. Existing frontend error displays show the 409 message, so no UI change was needed.
- **API change:** two creation endpoints gain a 409 conflict response with `{ error }`; no new fields, route or schema change.
- **Checks:** `ENV_FILE=.env.test node tests/serviceRecordSuspensionGuard.test.js` 6/6 (allowed, dated suspension, removed, status-name, ended, mirror still works); regression `appendServiceRecord` 9/9, `suspensionSync` 14/14, `serviceRecordReconciliation` 9/9, `serviceRecordCorrections` 7/7. No browser click-through.

## 2026-11-25 — Leave ledger schema migrations applied

- **Module:** database — `migrations/migrate_leave_entitlements.js` and `migrations/migrate_leave_ledger_particulars.js`; docs — `docs/PROJECT_KNOWLEDGE.md`.
- **Cause:** Leave Records showed "Couldn't load the leave ledger" because `getEmployeeLeaveLedger()` reads `leave_type_entitlements` and the PARTICULARS columns on `employee_leave_ledger`; neither existed in the local `hris` schema. The API and frontend code were already present.
- **Summary:** ran the two existing idempotent migrations on `hris` and on the disposable `hris_test` schema. `leave_type_entitlements` now has FL/ML, SPL and Wellness Leave seeded at 0; `employee_leave_ledger` has `vl_fl_days`, `sl_days`, `spl_days`, `wl_days` and `others_days`. No application code changed.
- **Database changes:** additive only — `CREATE TABLE IF NOT EXISTS`, guarded `ADD COLUMN`, and three config rows at 0. No personnel, service-record, leave, user or audit rows were written. Entitlements still need real values entered under Settings → Leave Entitlements.
- **Checks:** read-only probes confirmed the three entitlement rows and five columns in both schemas; `annualLeaveOverview()` returns the three categories with zero totals; `ENV_FILE=.env.test node tests/leaveLedger.test.js` 13/13, `ENV_FILE=.env.test node tests/leaveEntitlements.test.js` 2/2, frontend `annualLeaveOverview`/`leaveInlineEdit` suites 18/18. No browser click-through; other databases (e.g. Aiven) were not migrated.

## 2026-11-25 — Promote station now comes from the plantilla

- **Module:** frontend — `src/components/Promote.jsx`, `src/pages/EmployeeProfile.jsx`, new `tests/promotePlantillaPlace.test.mjs`; comments in `backend/controllers/employeeController.js`; docs — `docs/PROJECT_KNOWLEDGE.md`.
- **Cause:** relabelling the editable "Office/Entity Division" field to "Station / Place of Assignment" collided with the Promote form's read-only "Place of Assignment" field, which is fixed on the selected plantilla item. Two fields with the same meaning would have been shown together.
- **Summary:** removed the editable field entirely — its state, handler, submit validation, payload key, focus anchor and reset effect — and stopped forwarding `officeEntityDivision` from `EmployeeProfile.jsx`. `appendServiceRecord()` still accepts `stationName` / legacy `officeEntityDivision` from other callers and tests; with no value supplied it uses the selected plantilla's `place_assignment.place_name`, the same fixed place shown read-only in the form. No API, schema or DB change.
- **Checks:** `node --test tests/promotePlantillaPlace.test.mjs`, `node --test tests/plantillaRegistrationTypes.test.mjs`, `node docs/check-docs.mjs`. No browser click-through of a live promotion.

## 2026-11-25 — Service Record XLSX uses service-record-template.xlsx

- **Module:** frontend — `src/utils/exportServiceRecordXLSX.js`, `tests/serviceRecordPersonalInfo.test.mjs`, `tests/profileXLSX.test.mjs`, `tests/exportPreview.test.mjs`, `tests/xlsxPreview.test.mjs`, `tests/employeeListExport.test.mjs`.
- **Summary:** switched the Service Record workbook template to `public/templates/service-record-template.xlsx` and remapped its cell layout: names stay at row 11/12, maiden name `G11` above the `G12`/`G13` note, birth values row 14 with labels row 15, record rows 24–25 (header 23), and certification `B32`/`E32`/`E33`. Name labels are now read from the label cells (the new template does not store placeholders in the value cells). Row shifting and preview constants follow the new note row. PDF export and all other templates are unchanged.
- **Checks:** focused Service Record/XLSX suites 67/67; full `npm test` 637/638 (only the pre-existing passcode CRLF-regex failure); touched files lint clean; `npm run build` OK.
- **DB/breaking changes:** none.

## 2026-11-25 — Service Record PDF preview rebuilds with loaded history

- **Module:** frontend — `src/pages/EmployeeProfile.jsx`, `tests/serviceRecordExportSidebar.test.mjs`, `tests/serviceRecordTableLayout.test.mjs`.
- **Cause:** `EmployeeProfile` never passed `previewKey` to `ExportPreviewModal`. The history fetch runs in parallel with the profile load, so the preview was generated once with an empty record list before the rows arrived. `ExportPreviewModal` rebuilds only on `format`, `previewKey`, `alwaysShowPdf` or `detailsValues` — none changed when `serviceRecords` resolved — so the preview kept an empty table while the download used the fresh rows.
- **Summary:** reuse `previewSignature` from `utils/employeeSelection` to key the modal on the loaded service records. The PDF/XLSX preview now rebuilds when rows load or change, matching the download. Table geometry verified for one, several, sparse and wrapped records: row text prints, column borders stop at the last row, and certification sits below it. No template or table-rendering code changed.
- **Checks:** new layout suite 3/3; sidebar suite 4/4; focused Service Record suites 51/51; full `npm test` 635/636 (only the pre-existing passcode CRLF-regex failure); touched files lint clean; `npm run build` OK.
- **DB/breaking changes:** none.

## 2026-11-25 — Service Record editor, maiden alignment and passcode save

- **Module:** frontend — `src/pages/EmployeeProfile.jsx`, `src/components/ExportPreviewModal.jsx`, `src/utils/serviceRecordForm.js`, `tests/serviceRecordPersonalInfo.test.mjs`, `tests/serviceRecordExportSidebar.test.mjs`.
- **Cause:** the Service Record editor seeded Place of Birth as an empty string and kept stale details after a Personal Information save; the PDF maiden value sat on the birth row instead of beside Middle Name; Save Changes still asked for the account password.
- **Summary:** editor personal fields (names, DOB, birthplace) are now rebuilt from the saved employee record on load and after a personal save, while certification edits survive. `createServiceRecordDetails` seeds birthplace from `birthplace`. The PDF maiden value moved to the name-field baseline (y 803), right of Middle Name. Save Changes now uses the shared `ServiceRecordAuthDialog` (`verifyPasscode`, PIN-aware) and the sidebar instruction names the HRIS Security Passcode. PDF preview and download still pass the same details.
- **Checks:** new sidebar suite 3/3; Service Record suites 48/48 focused; full `npm test` 631/632 (only the pre-existing passcode CRLF-regex failure); touched files lint clean; `npm run build` OK.
- **DB/breaking changes:** none. Service history, template, signatures and employee records untouched.

## 2026-11-25 — Service Record exports include saved Maiden Name and Birthplace

- **Module:** frontend — `src/utils/serviceRecordForm.js`, `src/utils/exportServiceRecordXLSX.js`, `src/utils/employeeExport.js`, `tests/serviceRecordPersonalInfo.test.mjs`.
- **Summary:** both Service Record exports now read the employee record directly. An eligible maiden name (female + Married/Widowed/Separated/Divorced + non-blank) prints in the blank rule right above the "(If married woman...)" note in the PDF and in cell `G10` of the XLSX; the note itself is kept intact. The saved `birthplace` fills Place of Birth in both formats when details do not carry a manual value, with long PDF values shrunk to fit. The eligibility helper is shared with the profile exports instead of duplicated.
- **Checks:** new PDF/XLSX suites 21/21; focused suites 70/70; full `npm test` 627/628 (only the pre-existing passcode CRLF-regex failure); touched files lint clean; `npm run build` OK.
- **DB/breaking changes:** none. Service histories, certification block, other profile exports and saved employee data are unchanged.

## 2026-11-25 — Profile exports gate Maiden Name on sex and civil status

- **Module:** frontend — `src/utils/employeeExport.js`, `tests/maidenNameExport.test.mjs`, `tests/profileAllDataPDF.test.mjs`, `tests/profileXLSX.test.mjs`.
- **Cause:** the shared profile field catalog omitted Maiden Name only when its value was empty, so a stored name printed for men and for every civil status.
- **Summary:** `maidenNameForExport` now reads the employee record passed to each export, trims the value and returns it only for female employees whose civil status is Married, Widowed, Separated or Divorced. Sex and status are trimmed and lowercased before comparison; both key spellings (`civil_status_code` / `civil_status`) are accepted. PDF drops the whole row via the existing `pdfOnlyWhenSet` filter; XLSX keeps the column but writes a blank cell. No employee data is changed and no re-entry is needed — each export re-evaluates the freshest saved record.
- **Checks:** 12 table-driven PDF/XLSX cases plus placement and re-evaluation tests (`maidenNameExport.test.mjs` 26/26); focused suites 41/41; full `npm test` 606/607 (only the pre-existing passcode CRLF-regex failure); touched files lint clean; `npm run build` OK.
- **DB/breaking changes:** none.

## 2026-11-25 — Restore Service Record PDF preview on the profile

- **Module:** frontend — `src/pages/EmployeeProfile.jsx`, `tests/profileAllDataPDF.test.mjs`.
- **Cause:** the profile keeps `serviceRecords` as `null` until its fetch resolves, and the Service Record PDF preview passed that directly to the builder, which threw `records is not iterable` and left the modal on an error/spinner.
- **Summary:** only the preview branch now normalizes the not-yet-loaded list with `serviceRecords || []`. The final download handler, `buildServiceRecordPDF` and the generated document are unchanged.
- **Checks:** source assertion added; `profileAllDataPDF.test.mjs` 5/5; full suite 580/581 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Annual Salary moved after Step in profile exports

- **Module:** frontend — `src/utils/employeeExport.js`, `tests/profileAllDataPDF.test.mjs`, `tests/profileXLSX.test.mjs`.
- **Summary:** Plantilla Information order is now Plantilla Item Number → Position Title → Salary Grade → Step → Annual Salary → Area… in both PDF and XLSX.
- **Checks:** both order tests updated; focused suites 15/15; full suite 580/581 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Retain Annual Salary in profile exports

- **Module:** frontend — `src/utils/employeeExport.js`, `tests/profileAllDataPDF.test.mjs`, `tests/profileXLSX.test.mjs`.
- **Summary:** restored `Annual Salary` to the Plantilla Information section, immediately after Salary Grade, in the shared `PROFILE_SECTIONS` catalog so PDF and XLSX both print it again.
- **Checks:** both order tests updated; focused suites 15/15; full suite 580/581 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Profile exports follow the profile's four-section order

- **Module:** frontend — `src/utils/employeeExport.js`, `tests/profileAllDataPDF.test.mjs`, `tests/profileXLSX.test.mjs`.
- **Summary:** replaced the flat profile field list with `PROFILE_SECTIONS` (Personal → Plantilla → Appointment → Contact) in the exact requested field order. PDF renders one section block each; XLSX writes a section row plus its label/value rows from the same catalog. Employment Type, Designation and Last Promotion Designation were removed from both formats. XLSX retains split Last/First/Middle Name columns; PDF keeps consolidated Full Name and conditional Maiden Name.
- **Checks:** order/removal tests for both formats; focused suites 15/15; full suite 580/581 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Fix Service Record PDF preview before history loads

- **Module:** frontend — `src/utils/serviceRecordForm.js`, `tests/profileAllDataPDF.test.mjs`.
- **Cause:** `EmployeeProfile` keeps `serviceRecords` as `null` until its fetch resolves. The Service Record PDF preview passed that straight through; `paginateRows(null)` threw `records is not iterable`, so the modal showed "Could not load the export preview."
- **Summary:** `buildServiceRecordPDF` now normalizes a missing record list to `[]` before pagination, rendering the blank official form instead of throwing. The download path and document output are unchanged.
- **Checks:** regression test added; `profileAllDataPDF.test.mjs` 4/4; full suite 578/579 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Profile exports include maiden name and birthplace

- **Module:** frontend — `src/utils/employeeExport.js`, `tests/profileAllDataPDF.test.mjs`, `tests/profileXLSX.test.mjs`.
- **Summary:** the shared profile field catalog gained `maiden_name` and `birthplace`. The PDF drops separate Last/First/Middle Name rows and prints Maiden Name directly below Full Name only when the record has one; the XLSX keeps all three split name columns and adds Maiden Name and Birthplace. The service-record form's own name fields are untouched. Empty maiden names are omitted from the PDF rather than printed blank.
- **Checks:** PDF and XLSX field assertions added; focused suites 32/32; full suite 577/578 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Full Employee Data PDF retitled

- **Module:** frontend — `src/utils/employeeExport.js`, `tests/employeeListExport.test.mjs`.
- **Summary:** the merged Full Employee Data PDF now carries title and subject `Plantilla Employee Data`, matching the Data Only export. Page content, document order, file name and the XLSX export are unchanged.
- **Checks:** PDF metadata assertion added to the existing Full Employee Data test; `employeeListExport.test.mjs` 17/17; full suite 575/576 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Employee Data Only PDF retitled

- **Module:** frontend — `src/utils/employeeExport.js`, `tests/employeeListExport.test.mjs`.
- **Summary:** the Employee Data Only PDF metadata title and subject are now `Plantilla Employee Data` instead of `Employee Roster`. File name, table heading and data are unchanged.
- **Checks:** PDF metadata assertion added; `employeeListExport.test.mjs` 17/17; full suite 575/576 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Employee Data Only uppercases Operating Unit, Sex and Status

- **Module:** frontend — `src/utils/employeeExport.js`, `src/utils/exportEmployeeDataOnlyXLSX.js`, `tests/employeeListExport.test.mjs`.
- **Summary:** the three values are normalized to uppercase in both outputs: the PDF uses `upper: true` on those `CORE_FIELDS`, and the XLSX writer uppercases the same three columns. The Status column gained one weight point (Place of Assignment lost one) so uppercase `PERMANENT` fits on one line in the compact PDF. Employee Name, Plantilla Item No., Position Title and Place of Assignment are unchanged.
- **Checks:** PDF and XLSX cell assertions added; `employeeListExport.test.mjs` 16/16; full suite 574/575 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Employee Data Only PDF cells are top-aligned

- **Module:** frontend — `src/utils/exportTemplatePDF.js`, `src/utils/employeeExport.js`, `tests/employeeListExport.test.mjs`.
- **Cause:** non-grid cells positioned each line using its own line count, so a single-line value sat on the bottom baseline of a row whose tallest cell wrapped to two lines.
- **Summary:** `block.topAlignCells` makes header and cell baselines use the row's maximum line count, so every column starts at the same top line. Employee Data Only opts in; other tables, grid cells, row heights, widths, borders and wrapping are unchanged.
- **Checks:** PDF-geometry test compares the y baselines of wrapped and single-line values; `employeeListExport.test.mjs` 14/14; full suite 572/573 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Employee Data Only PDF cell text is centered

- **Module:** frontend — `src/utils/exportTemplatePDF.js`, `src/utils/employeeExport.js`, `tests/employeeListExport.test.mjs`.
- **Summary:** tables can set `centerCells` to centre text in non-grid cells without switching to the grid style. The Employee Data Only roster opts in, so headers and employee values are centred in their columns; zebra fill, rules and page layout are unchanged.
- **Checks:** source/wiring test added; `employeeListExport.test.mjs` 13/13; full suite 571/572 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Employee Data Only puts the name before the plantilla item

- **Module:** frontend — `src/utils/employeeExport.js`, `src/utils/exportEmployeeDataOnlyXLSX.js`, `tests/employeeListExport.test.mjs`.
- **Summary:** reordered the eight existing Employee Data Only columns to No., Employee Name, Plantilla Item Number, Position Title, Operating Unit, Place of Assignment, Sex, Status. Both the PDF roster and the fixed-width XLSX follow it: the workbook relabels its template header row at build time and writes values in the same order, keeping the template's widths, styles, freeze pane and filter. No fields added or removed.
- **Checks:** two new tests parse the generated PDF text and XLSX header/data cells; related suites 20/20; full suite 570/571 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Fix Organizational Overview stuck on loading in StrictMode

- **Module:** frontend — `src/components/organizational-unit/OrganizationalUnitDashboard.jsx`, `tests/organizationalUnitSummary.test.mjs`.
- **Cause:** the `mountedRef` guard introduced with the central refresh registration was set to `false` by StrictMode's simulated unmount and never re-armed; the replayed load then bailed out before setting `units`, leaving the card on "Loading organizational units...".
- **Summary:** the loader effect now sets `mountedRef.current = true` on every run before calling `loadUnits()`, so the StrictMode replay completes normally. Selection, search and filters are untouched.
- **Checks:** new regression test in `organizationalUnitSummary.test.mjs`; focused suite 9/9; full suite 568/569 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Configurable automatic data refresh and navbar manual refresh

- **Module:** frontend — `src/utils/refreshPreferences.js`, `src/context/ThemeContext.jsx`, `src/hooks/useAutoRefreshPreferences.js`, `src/contexts/RefreshContext.jsx`, `src/components/Navbar.jsx`, `src/components/AutoRefreshIndicator.jsx`, `src/components/DisplaySettings.jsx`, `src/pages/Dashboard.jsx`, `src/pages/Employees.jsx`, `src/components/organizational-unit/OrganizationalUnitDashboard.jsx`, plus five new tests.
- **Cause:** two independent polls (`useAutoRefresh` 30 s and `RefreshContext` 60 s) could double-fetch, the navbar icon was a passive status span, and there was no user control or visibility into synchronization.
- **Summary:** `RefreshContext` is now the single configurable scheduler (30/45/60/120/300 s, default 60 s), reading preferences from `ThemeContext`, which owns the whole `users.preferences` object. Automatic ticks skip hidden tabs, focused form fields and overlapping runs; disabling them stops the timer but leaves the navbar button usable. The navbar icon is an accessible button with spin, success/error toasts and a busy guard. Settings → Appearance & Preferences gained the Automatic Data Refresh card with toggle, interval dropdown and status/last-sync/next-sync lines. Duplicate per-page polls were removed; organizational units and vacant plantilla items joined the registry.
- **Checks:** new tests: refreshPreferences 7/7, refreshContext 5/5, navbarManualRefresh 3/3, displaySettingsAutoRefresh 3/3, refreshCoverage 3/3; ESLint clean on all newly touched files except two pre-existing `set-state-in-effect` errors in `Navbar.jsx` and `Employees.jsx`; `npm run build` OK. Full suite and doc check recorded in the ledger. No commit made.

## 2026-11-25 — Vacant stat card uses the global danger palette

- **Module:** frontend — `src/styles/components/OrganizationalUnitDashboard.css`, `tests/organizationalUnitSummary.test.mjs`.
- **Summary:** `.ou-stat--vacant` now uses `--danger-bg` for its light-red fill, a `--danger-color`-derived translucent border and `--danger-color` for the icon, matching `global.css` tokens instead of the module's amber palette. The module's `--ou-danger*` tokens remain as fallbacks.
- **Checks:** CSS-source test added; `organizationalUnitSummary.test.mjs` 8/8; ESLint clean; `npm run build` OK.

## 2026-11-25 — Dashboard analytics donut percentages use the same formatter

- **Module:** frontend — `src/pages/Dashboard.jsx`, `tests/dashboardReport.test.mjs`.
- **Summary:** the Employee Status, Plantilla Population by Sex and COS/JO Population donut tooltips, plus their breakdown legend values, now use shared `formatPercent()` instead of `.toFixed(1)`. No calculations changed; `50%` prints whole while `5.3%` keeps its decimal.
- **Checks:** source assertion added; `dashboardReport.test.mjs` 51/51; full suite 544/545 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Percentages drop only a trailing .0

- **Module:** frontend — `src/utils/organizationalUnits.js`, `src/components/organizational-unit/PositionLevelDistribution.jsx`, `src/utils/exportTemplatePDF.js`, `tests/organizationalUnitSummary.test.mjs`, `tests/dashboardReport.test.mjs`.
- **Summary:** added shared `formatPercent()` — rounds to one decimal, then prints a bare integer when the fraction is zero. `formatRate` and `formatDistributionPercent` delegate to it, and the donut's in-slice labels, tooltip, legend and PDF doughnut legend all use the same formatter. `50.0%` → `50%`; `5.3%` stays `5.3%`. Calculations and chart data are unchanged.
- **Checks:** `organizationalUnitSummary.test.mjs` covers 50/30/10/5.3/4.7 and backwards-compatible `formatRate`; `dashboardReport.test.mjs` 50/50; full suite 543/544 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Donut shows occupied levels plus one combined Vacant segment

- **Module:** frontend — `src/utils/organizationalUnits.js`, `src/components/organizational-unit/PositionLevelDistribution.jsx`, `src/utils/dashboardReport.js`, `tests/organizationalUnitSummary.test.mjs`, `tests/dashboardReport.test.mjs`.
- **Cause:** the donut used each level's Total column, so vacant items were implicitly inside the occupied segments; the user-facing Vacant indicator was only a legend note in the PDF, not a real segment.
- **Summary:** added `positionLevelDistribution(summary)` as the single transformation for both the Dashboard donut and the PDF. It returns Occupied counts for Key / Technical / Support to Technical / Administrative plus one `Vacant` row in red `#DC2626`, each percentage over `summary.recordCount`. The ring now has five segments summing to 150 with `150 TOTAL` in the centre; tooltip, legend values/percentages and in-slice labels all use the same denominator. Switching units recomputes automatically because both consumers read the selected unit's summary.
- **Checks:** new example (8 + 45 + 7 + 75 + 15 = 150, 5.33 / 30 / 4.67 / 50 / 10%) asserted in `organizationalUnitSummary.test.mjs`; `dashboardReport.test.mjs` 50/50; full suite 543/544 (only the pre-existing passcode CRLF failure); ESLint clean; `npm run build` OK.

## 2026-11-25 — Distribution ring uses occupied counts, centre keeps full total

- **Module:** frontend — `src/utils/exportTemplatePDF.js`, `src/utils/dashboardReport.js`, `tests/dashboardReport.test.mjs`.
- **Summary:** the doughnut now renders each level's Occupied count (percentages over the occupied total) while its centre displays `block.totalValue`, the unit's total Plantilla items — 150 for ALL. The red Vacant legend entry remains separate, with its value summed from level vacancies and its percentage over that same full total. The breakdown table and stats card keep using the same vacancy total.
- **Checks:** `dashboardReport.test.mjs` 50/50 (150-centre case verified); focused suites 62/62; ESLint clean; `npm run build` OK.

## 2026-11-25 — Vacant indicator added to Distribution by Position Level

- **Module:** frontend — `src/utils/exportTemplatePDF.js`, `src/utils/dashboardReport.js`, `tests/dashboardReport.test.mjs`.
- **Cause:** the distribution legend showed only occupied position levels, so the vacancy total was easy to miss even though the breakdown table carried it.
- **Summary:** doughnut blocks can now carry `legendExtra` rows that print in the legend without joining the ring or changing its percentages. The Organizational Overview adds a red (`#dc2626`) `Vacant` row whose value is summed from each level's vacant count — the same number used in the stats card and the breakdown TOTAL row. It follows the selected unit, including ALL. No position level was added to the chart.
- **Checks:** `dashboardReport.test.mjs` 49/49 (PDF legend text `2 (40.0%)` verified); focused suites 61/61; ESLint clean; `npm run build` OK.

## 2026-11-25 — Number column added to summary COS and JO lists

- **Module:** frontend — `src/utils/dashboardReport.js`, `tests/dashboardReport.test.mjs`.
- **Summary:** the Contract of Service and Job Order tables under Employee Summary Statistics now start with a `#` column at 4% width, followed by Employee (40%) and Position (56%). Rows are numbered with `uniqueRows`, so a duplicated contract record still gets one number. The separate COS/JO detail tables under Employee Analytics were left unchanged.
- **Checks:** `dashboardReport.test.mjs` 48/48; ESLint clean; `npm run build` OK.

## 2026-11-25 — Plantilla table: Position Title 20%, Place of Assignment 22%

- **Module:** frontend — `src/utils/dashboardReport.js`, `tests/dashboardReport.test.mjs`.
- **Summary:** column weights are now `[4,18,18,20,7,22,11]`; Position Title rose from 16% to 20% and Place of Assignment dropped from 26% to 22%, keeping the total at 100%. Font size, wrapping and full page width are unchanged.
- **Checks:** `dashboardReport.test.mjs` 47/47; ESLint clean; `npm run build` OK.

## 2026-11-25 — Plantilla Employee List table back to full page width

- **Module:** frontend — `src/utils/dashboardReport.js`, `tests/dashboardReport.test.mjs`.
- **Summary:** removed the temporary 90% `widthScale`; the table again spans the full content width. The new column weights `[4,18,18,16,7,26,11]`, 7pt cell font and word wrapping are unchanged.
- **Checks:** `dashboardReport.test.mjs` 47/47; ESLint clean; `npm run build` OK.

## 2026-11-25 — Plantilla table gives more room to Position Title and Place of Assignment

- **Module:** frontend — `src/utils/exportTemplatePDF.js`, `src/utils/dashboardReport.js`, `tests/dashboardReport.test.mjs`.
- **Cause:** Employment Status had more width than its short values needed, while Place of Assignment was char-splitting long unit names.
- **Summary:** the table is centered at 90% of the page content width again (`widthScale: 0.9`), with weights `[4,18,18,16,7,26,11]`: Status narrowed to 11%, Position Title raised to 16%, Place of Assignment raised to 26%. The Status header is now simply `Status`, which fits the narrow column; all status values still print whole (`Unspecified` included). Column ordering was verified against the rendered text — a transposed weight array had been splitting words.
- **Checks:** `dashboardReport.test.mjs` 47/47; ESLint clean; `npm run build` OK.

## 2026-11-25 — Plantilla Employee List table back to full width

- **Module:** frontend — `src/utils/exportTemplatePDF.js`, `src/utils/dashboardReport.js`, `tests/dashboardReport.test.mjs`.
- **Summary:** reverted the temporary 90%-width setting; the table again spans the full page content width. The per-block `widthScale` support was removed as unused. Column weights, 7pt cell font, wrapping and pagination are unchanged.
- **Checks:** `dashboardReport.test.mjs` 47/47; ESLint clean; `npm run build` OK.

## 2026-11-25 — Plantilla Employee List table narrowed to 90% width

- **Module:** frontend — `src/utils/exportTemplatePDF.js`, `src/utils/dashboardReport.js`, `tests/dashboardReport.test.mjs`.
- **Summary:** `drawTable` now honours a per-block `widthScale`, centring the table inside the page content area while keeping the same internal column proportions. The Plantilla Employee List sets `widthScale: 0.9`; every other table stays at full width. Font size, padding, alignment and pagination are unchanged.
- **Checks:** `dashboardReport.test.mjs` 47/47; focused suites 59/59; ESLint clean; `npm run build` OK.

## 2026-11-25 — Slightly smaller text in the Plantilla Employee List table

- **Module:** frontend — `src/utils/exportTemplatePDF.js`, `src/utils/dashboardReport.js`, `tests/dashboardReport.test.mjs`.
- **Summary:** tables can now set `cellSize` to override only their own cell/header font (line height scales with it); report density elsewhere is untouched. The Plantilla Employee List sets `cellSize: 7` instead of the report default 7.5. Padding, alignment, pagination and field data are unchanged.
- **Checks:** `dashboardReport.test.mjs` 47/47; focused suites 62/62; ESLint clean; `npm run build` OK.

## 2026-11-25 — PDF cell wrapping prefers word and item separators

- **Module:** frontend — `src/utils/exportTemplatePDF.js`, `src/utils/dashboardReport.js`, `tests/dashboardReport.test.mjs`, `tests/exportBirthdayMonth.test.mjs`.
- **Cause:** `wrapText` split any overlong token character by character, so plantilla item numbers like `OSEC-DOTrB-123-456-2024` and separator-led names broke mid-word.
- **Summary:** word wrapping now treats `-`, `/` and `_` as break opportunities, keeping each separator attached to the preceding piece (`OSEC-`, `DOTrB-`, …), and only falls back to character splitting for a single token wider than any column. The Plantilla table weights became `[4,19,19,15,7,12,24]` so Employee Name, Position Title, Item No. and Place of Assignment keep readable widths; font, padding, vertical centering and page margins are unchanged. Also refreshed a stale source assertion in `exportBirthdayMonth.test.mjs` left behind by the earlier Organizational Overview picker change.
- **Checks:** `dashboardReport.test.mjs` 47/47; full suite 539/540 (the one failure is the pre-existing passcode CRLF-regex mismatch); ESLint clean; `npm run build` OK.

## 2026-11-25 — Wider Place of Assignment column in the Plantilla list

- **Module:** frontend — `src/utils/dashboardReport.js`, `tests/dashboardReport.test.mjs`.
- **Summary:** the Plantilla Employee List column weights changed from `[5,22,21,17,7,14,14]` to `[4,19,20,15,7,12,23]`, giving Place of Assignment 23% of the page width so long organizational unit names wrap between words instead of splitting. Other columns were reduced proportionally; the grid renderer already centers cell text vertically with consistent padding. No field or data change.
- **Checks:** `dashboardReport.test.mjs` 47/47 (new long-place-name wrapping test); ESLint clean; `npm run build` OK.

## 2026-11-25 — Plantilla table headers wrap at word boundaries

- **Module:** frontend — `src/utils/dashboardReport.js`, `tests/dashboardReport.test.mjs`.
- **Cause:** the `Employment Status` column was only 10% wide, so `wrapText` char-split `Employment` into `Employmen` + `t` in the PDF header.
- **Summary:** widened that column to 14% (taking width from roomier columns) so every header word fits on its own line; PDF table wrapping itself was already correct. Added a regression test that checks all Plantilla header words print whole.
- **Checks:** `dashboardReport.test.mjs` 46/46; ESLint clean; `npm run build` OK.

## 2026-11-25 — Plantilla Employee List export no longer stops at 100 employees

- **Module:** frontend — `src/api/employeeApi.js`, `src/pages/Dashboard.jsx`, `tests/employeeExportRoster.test.mjs`, `tests/dashboardReport.test.mjs`.
- **Cause:** the report shared `officialEmployees` with the employee directory, whose `getAllEmployees()` call defaults to the first 100 rows, and cached export details across dialog opens. A truncated or stale array could therefore be printed as the whole roster.
- **Summary:** added `getAllOfficialEmployeesForExport()` to the API client: it requests 200-row pages and advances by the rows actually received until the server's `total` is reached. The report now reads a dedicated `exportOfficialEmployees` state that only this loader writes, and every Export PDF open re-fetches it. The directory keeps its own first-page state. Also fixed an extensionless `logger` import so the API module can be unit-tested under Node.
- **Checks:** new `employeeExportRoster.test.mjs` proves 135 officials are collected from two 100-row responses; focused suites 57/57; ESLint clean on touched files; `npm run build` OK. Unverified: no browser export against the live 135-row roster.

## 2026-11-25 — Plantilla Employee List uses a row number instead of employee ID

- **Module:** frontend — `src/utils/dashboardReport.js`, `tests/dashboardReport.test.mjs`.
- **Summary:** the export table's first column is now `#` with a 1-based count instead of the employee number; all other columns and the full-roster fetch are unchanged.
- **Checks:** `dashboardReport.test.mjs` 45/45; ESLint clean on touched files; `npm run build` OK.

## 2026-11-25 — Plantilla Employee List replaces the category-name list in the export

- **Module:** frontend — `src/utils/dashboardReport.js`, `src/pages/Dashboard.jsx`, `tests/dashboardReport.test.mjs`.
- **Cause:** the Employee Summary Statistics checklist offered a category-grouped name list and a "Permanent employee list" with only three columns; neither reflected the Plantilla Employee records used by the rest of the system.
- **Summary:** removed the `summary.names` option and its block; renamed `summary.permanent` to "Plantilla Employee List". The block now prints every official record with employee number, full name, plantilla item number, position title, salary grade, place of assignment and employment status — all read from the existing roster. The export-only loader follows `/employees` pagination in 200-row pages until the server's `total` is reached, so the list is not truncated at the first page. Other export options are unchanged.
- **Checks:** `dashboardReport.test.mjs` 45/45; focused suites 66/66; ESLint clean on touched files; `npm run build` OK. Full `npm test` retains the pre-existing passcode CRLF-regex failure. Unverified: no browser run against a roster larger than 200 records.

## 2026-11-25 — Export sections reordered to match the HR Dashboard hierarchy

- **Module:** frontend — `src/utils/dashboardReport.js`, `tests/dashboardReport.test.mjs`.
- **Cause:** the checklist and PDF printed Recent Promotions and Upcoming Birthdays before the population analyses, which does not follow the Dashboard's reporting flow.
- **Summary:** `OVERVIEW_SECTIONS` and the `buildOverviewReport` block list now both use this order: Employee Summary Statistics → Organizational Overview → Employee Status → Permanent Employee Population by Sex → Contract of Service / Job Order Employees → Vacant Positions → Recent Promotions → Upcoming Birthdays → Retirement Monitoring. Selection keys, defaults, Select All/Clear All and per-section toggles are unchanged; the position-level unit selector still drives the whole Organizational Overview. No data source, calculation or renderer change.
- **Checks:** `dashboardReport.test.mjs` 43/43 (new assertion that PDF block order matches the checklist order); focused suites 63/63; ESLint clean on touched files; `npm run build` OK. Full `npm test` retains the pre-existing passcode CRLF-regex failure. Unverified: no browser check of the reordered panel or visual PDF inspection.

## 2026-11-25 — Organizational Overview export has one checkbox and one unit selector

- **Module:** frontend — `src/utils/dashboardReport.js`, `src/components/ExportPreviewModal.jsx`, `src/pages/Dashboard.jsx`, `src/components/organizational-unit/OrganizationalUnitDashboard.jsx`, `tests/dashboardReport.test.mjs`.
- **Cause:** four independent sub-checkboxes plus a picker that only affected the breakdown/distribution allowed conflicting organizational selections in the same PDF.
- **Summary:** removed the three redundant `organizational.*` child options; the main Organizational Overview checkbox now toggles the whole section. The `Position-level breakdown unit` dropdown (ALL by default, then every unit code) is the single selector and drives unit info, plantilla counts, the units list (complete for ALL, one row for an individual unit), the breakdown table, distribution chart and plantilla items table. Each unit's own summary and rows are carried in the existing snapshot, so switching needs no fetch or recomputation. Other export sections keep their independent settings.
- **Checks:** `dashboardReport.test.mjs` 42/42; focused neighboring suites 66/66; ESLint clean on touched files; `npm run build` OK. Full `npm test` retains the pre-existing passcode CRLF-regex failure. Unverified: no browser click-through of the selector or visual PDF check.

## 2026-11-25 — Export dialog can switch the breakdown to any organizational unit

- **Module:** frontend — `src/components/ExportPreviewModal.jsx`, `src/pages/Dashboard.jsx`, `src/components/organizational-unit/OrganizationalUnitDashboard.jsx`, `src/utils/dashboardReport.js`, `tests/dashboardReport.test.mjs`.
- **Cause:** the Position-level breakdown and distribution always used the overview's current unit, with no way to print another unit's figures without changing the dashboard selection.
- **Summary:** the Export Preview dialog's Organizational Overview checklist now has a "Position-level breakdown unit" selector (Dashboard unit default, ALL, then every unit code). Its options and each unit's own `summarizePlantillaItems()` result travel in the existing export snapshot, so the PDF switches that table and doughnut without a new request; the selected-unit stats and full units list stay unchanged. Selection resets when the dialog reopens and is part of the preview freshness key. No sidebar, backend, or dependency changes.
- **Checks:** `dashboardReport.test.mjs` 42/42 (new unit-switch, ALL and dialog-wiring tests); ESLint clean on touched files; `npm run build` OK. Full `npm test` retains the pre-existing passcode CRLF-regex failure. Unverified: no browser click-through of the new selector.

## 2026-11-25 — Dashboard PDF export lists every organizational unit

- **Module:** frontend — `src/components/organizational-unit/OrganizationalUnitDashboard.jsx`, `src/utils/dashboardReport.js`, `src/pages/Dashboard.jsx`, `tests/dashboardReport.test.mjs`.
- **Cause:** the export's Organizational Overview covered only the selected unit. The sidebar's full unit list (code, name, plantilla count) was never passed to the report, and its scrolling/searching makes rendered rows an unsafe source.
- **Summary:** the organizational module now includes the entire `units` array from its existing `getOrganizationalUnitsOverview()` response in the export snapshot — including the combined "ALL" entry — without touching the sidebar. Added an `organizational.units` subsection that prints a bordered three-column table (code, name, plantilla items); the existing letterhead renderer paginates long lists, repeats the header and stamps pages. Preview freshness tracks the unit count. No backend, schema, or dependency changes.
- **Checks:** `dashboardReport.test.mjs` 39/39 (new assertions for all rows plus a 61-unit paginated PDF with repeated headers); ESLint clean on touched files. Full `npm test` retains the pre-existing passcode CRLF-regex failure. Unverified: no browser download or visual inspection of the generated PDF.

## 2026-11-25 — Dashboard PDF export synchronized with the current Dashboard

- **Module:** frontend — `src/utils/dashboardReport.js`, `src/pages/Dashboard.jsx`, `src/components/organizational-unit/OrganizationalUnitDashboard.jsx`, `src/components/organizational-unit/PlantillaItemsTable.jsx`, `tests/dashboardReport.test.mjs`.
- **Cause:** the report had no Organizational Overview block at all. The selected unit and plantilla filters live inside the organizational module, so the export had no access to them; the report title and two summary-card labels also disagreed with the Dashboard.
- **Summary:** added an `organizational` section to the export checklist (unit code/name, plantilla counts, level breakdown table, level distribution doughnut, visible plantilla items table). `PlantillaItemsTable` reports its filtered rows; the module builds one snapshot from the selected unit, its rows and the existing `summarizePlantillaItems()` result; `Dashboard` passes it to `exportOverviewPDF` and clears it when leaving the tab. Reused the existing letterhead renderer, so pagination, repeated headers and page stamps are unchanged. Report title is now `HUMAN RESOURCE DASHBOARD`, summary labels match the cards, and the promotions period is printed on the generation line when selected. No backend, schema, or new dependency changes.
- **Checks:** `dashboardReport.test.mjs` 38/38 (four new organizational tests); focused neighboring suites 26/26; ESLint clean on all touched files. Full `npm test` still has the pre-existing CRLF-vs-LF regex failure in `tests/securityPasscodeProgressive.test.mjs`. Unverified: no browser download of the generated PDF.

## 2026-11-25 — Empty add forms no longer leave a restorable draft

- **Module:** frontend — `utils/drafts.js`, `hooks/useDraft.js`, `components/Addform.jsx`, `components/ContractServiceAddForm.jsx`, `tests/drafts.test.mjs`.
- **Cause:** `useDraft` auto-saved the whole form object and `getDraft` restored any stored record. A cleared form still held its blank shape (including the default `citizenship: "Filipino"`), so it was written and later showed the "Draft found" restore bar.
- **Summary:** added shared `hasDraftContent(value, emptyValue)`, which trims strings and treats null/undefined/empty selections and the form's own defaults as no input. `saveDraft` now deletes the stored row and returns `null` when the form is blank; `getDraft` discards and removes an already-stored blank record (covers drafts written before the fix); the unload flush passes the same blank shape so closing right after clearing cannot resurrect a draft. Both add forms pass their `initialFormData` / `initialContractFormData` as `emptyData`; autosave, recovery, validation and submit paths are unchanged.
- **Checks:** `drafts.test.mjs` 4/4 (two new failing-first tests), full `npm test` 525/526 (one pre-existing passcode CRLF-regex failure), `npm run build` OK, lint clean on touched files. Unverified: no browser run of type → clear → refresh → reopen.

## 2026-11-25 — Sex toggle deselects on re-click

- **Module:** frontend — `components/SexRadio.jsx`, `tests/sexRadioToggle.test.mjs`, `tests/employeeUppercase.test.mjs`.
- **Cause:** `SexRadio` always sent the clicked option's value, so clicking the already-selected Male or Female could not clear it. The `data-selected="none"` visual state was already fully styled — only the click handler was missing the toggle.
- **Summary:** each option now sends `""` when re-clicked and its own value otherwise. Fixed in the shared component, so the Plantilla Add form and the Contract of Service Add form both deselect; the two profile edit instances share the same toggle. Switching directly Male↔Female still works; all `onSelect` callers already treat `""` as an empty value.
- **Checks:** focused tests 9/9 pass; full `npm test` 523/524 (the one failure is the pre-existing CRLF-vs-LF regex mismatch in `tests/securityPasscodeProgressive.test.mjs`); `npm run build` succeeds.

## 2026-11-25 — Dashboard stat icon colors: Plantilla red, Promotions green

- **Module:** frontend — `pages/Dashboard.jsx` (stats grid) and `styles/pages/Dashboard.css` (`stat-icon` color classes).
- **Summary:** swapped the stat-card icon tile classes — Plantilla Employees moved from green to a new `.red` tile (`#dc2626`), and Promotions This Year moved from purple to the existing `.green` tile (`#16a34a`). Added `.stat-card:has(.red)::before` with the same red so the Plantilla card keeps the 4px top accent bar that every other card in the stats grid has (the accent is keyed off the icon class). Cards, counts, labels, aria text and click behavior unchanged. No data or backend change.
- **Checks:** `npm test` 522/523 pass; the one failure is a pre-existing CRLF-vs-LF regex mismatch in `tests/securityPasscodeProgressive.test.mjs`, unrelated to this change. `npm run build` succeeds; it warns about a pre-existing extra `}` in `Settings.css` and the usual chunk size.

## 2026-11-21 — Plantilla/COS search left edge no longer clipped

- **Module:** frontend — `styles/components/EmployeeToolbar.css` (`.employees-search-wrap`, shared by the Plantilla Employees toolbar and the COS/Position History search wrap).
- **Cause:** both host pages clip overflow on their content container (`.employees-page` and `.contract-service-content` are `overflow: hidden`) and the search field sat flush on the left content edge, so the 20px pill border and the 3px focus ring were cut at the clip boundary. The input's own padding could not fix this because the box itself touched the edge.
- **Summary:** the search wrapper (a flex item) now has a 4px left inset, moving the field just inside the clip boundary. Width, gap to the filter dropdowns, input height/typography, uppercase text, pill radius, blue focus ring and clear button stay as they were. No negative margins and no backend/logic change.
- **Checks:** `npm run build` OK (existing chunk-size warning only).

## 2026-11-21 — Plantilla and Contract of Service search fields

- **Module:** frontend — `styles/pages/Employees.css` (`.employees-search`), `styles/components/ContractServiceToolbar.css` (`.contract-service-search-input`).
- **Summary:** typed and placeholder text in both pill search fields now renders uppercase (`text-transform: uppercase`) and the left padding is 18px instead of 14px, so the first character no longer touches/cuts into the 20px rounded edge. Width, right padding (including the Plantilla clear-button inset), border, focus ring and search/filter behaviour are unchanged; the Position Title History search shares the contract-service class and gets the same treatment.
- **Checks:** `npm run build` OK (existing chunk-size warning only).

## 2026-11-21 — Service Record table content centered

- **Module:** frontend — `styles/components/ServiceRecordTable.css` only.
- **Summary:** table cells already declared `text-align: center`; the remaining left-aligned content was the stacked Status column (`align-items: flex-start`) and the end-of-service spanning cell (`text-align: left`). Both are now centered, so appointment values, stacked status/suspension pills and the end-of-service block sit on the same axis as their header labels. The centered checkbox + row number, editing inputs (text stays left-aligned inside inputs) and all borders/padding are unchanged.
- **Checks:** `npm run build` OK (existing chunk-size warning only).

## 2026-11-21 — Suspension history table centered

- **Module:** frontend — `styles/components/Suspension.css` only.
- **Summary:** the suspension history table's column labels (`th`) and every content cell (`td`) are now horizontally centered, matching the centered status/action content. Padding, borders, hover, removed-row strikethrough and the remarks column's wrapping/max-width are unchanged. No markup, data or behaviour change.
- **Checks:** `npm run build` OK (existing chunk-size warning only).

## 2026-11-21 — System-wide auto-growing textareas

- **Module:** frontend — `components/AutoGrowTextarea.jsx` plus every multiline field: Previous Service Record table text field and paste box, Certificate/COS signatory title, Edit Contract Record remarks, Add/Remove Suspension remarks, Employee Profile suspension removal reason, Service Record void/correction/bulk-void reasons, Leave Ledger change reason, Position Holder remarks, Contact IT Support message. No backend, API, schema, migration or validation change.
- **Summary:** `AutoGrowTextarea` is now the single multiline implementation: it resets height to `auto` then applies `scrollHeight`, accepts `minHeight`/`maxHeight` (default cap 320px) with internal vertical scrolling once capped, forces `resize: none` inline so the per-form `resize: vertical` rules cannot restore a drag handle, and merges the caller's `onInput`. It re-measures on mount and on every value change, so prefilled edits, restored drafts, pasted text and deletions all size correctly. The two certificate modals' duplicated `scrollHeight` effects and refs were deleted in favour of the shared component. All controlled `value`/`onChange`, props, validation, state and submit handlers were kept as they were. One-line controls built on a textarea (service-combo search, salary cell) keep their existing single-line height logic and already had `resize: none`.
- **Checks:** targeted ESLint, `npm run build`, full frontend suite 523/524 — only the documented pre-existing `securityPasscodeProgressive` CRLF failure. Unverified: no browser click-through of every affected form.

## 2026-11-21 — Remove Suspension modal: one Action label, aligned first row

- **Module:** frontend — `components/RemoveSuspensionForm.jsx`, `styles/components/Promote.css`; docs — `CHANGELOG`, `PROJECT_KNOWLEDGE`. No backend or database change.
- **Summary:** the duplicated Action text is gone — the form drew its own `Action *` label and `SelectDropdown` rendered a second one, so the outer label was removed and the required mark is passed into the dropdown's single label. Removal Date and Action now render as one compact row: the shared `DatePicker` (56px, label spacing) and `SelectDropdown` trigger (13px, 9px padding) are scoped under `.remove-suspension-field` to the modal's 34px / 12px fields with the promote border, radius, background and focus ring, and the select label uses the promote label typography. Remarks stays full width below and now uses the shared `AutoGrowTextarea` (grows vertically, shrinks on deletion, no resize handle). Grid, section padding, footer buttons and responsive single-column fallback are unchanged; date picker, options/selection, validation and submission logic were not touched.
- **Checks:** targeted ESLint clean, `npm run build` OK, full frontend suite 523/524 with only the documented pre-existing `securityPasscodeProgressive` CRLF failure. Unverified: no browser screenshot of the modal.

## 2026-11-21 — Add Suspension Remarks grows with its content

- **Module:** frontend — `components/SuspensionForm.jsx`, `styles/components/Promote.css`; docs — `CHANGELOG`, `PROJECT_KNOWLEDGE`. No backend, validation, or database change.
- **Summary:** the Add Suspension modal's Remarks control now uses the shared `AutoGrowTextarea` (the same field already used by `PersonalInfoForm`): its height is recalculated from `scrollHeight` on mount, on typing and on programmatic value changes, so it grows vertically with the text and shrinks when text is deleted. The manual drag handle is gone (`resize: none`) and the inner scrollbar is hidden. Width, padding, border, radius, font, background, the 76px minimum height, focus ring, dirty tracking, 255-character limit and submit behaviour are unchanged; the field would also size a prefilled/edit value because the effect depends on `value`. COS/JO wording, `RemoveSuspensionForm` and the Promote modal's own textareas are untouched.
- **Checks:** targeted ESLint clean, `npm run build` OK. Unverified in a browser (no typing/growing check).

## 2026-11-21 — Plantilla Item Number stays in sync after a promotion

- **Module:** frontend — `utils/employeeRecord.js`, `pages/EmployeeProfile.jsx`, `components/ProfileHeader.jsx`, `tests/profilePlantillaRefresh.test.mjs` (new); docs — `CHANGELOG`, `PROJECT_KNOWLEDGE`. No backend, endpoint, or database change.
- **Summary:** the profile header reads `employeeData.plantilla_item_no`, and the post-mutation refresh had two stale-state holes. (1) It rebuilt the employee row but copied only `step` into the plantilla draft, so `plantillaId`, position title, salary grade, area, area type, position level, P/P/A, operating unit and place stayed on the previous assignment — and the Place of Assignment fallback resolves through that stale `plantillaId`. (2) Detail fetches had no shared ordering guard: the initial load, a box-save refresh and the refreshKey effect could each answer with an older employee row and overwrite the row saved by the promotion; refresh failures were also swallowed. Now one mapper (`plantillaFromEmployee`) rebuilds the entire plantilla draft from the same fresh row used by the initial load, box save and refresh; every detail fetch takes a monotonic sequence and only the newest response is applied. A successful promotion **awaits one fresh `GET /employees/:id`** before announcing success and marks the following `refreshKey` bump as consumed, so the effect does not issue a duplicate GET (the ledger/tables still refresh). If that one refresh fails, the promotion still succeeds and a warning toast tells the user to reload. `ProfileHeader` renders an em dash when the item number is missing. COS/JO profiles use `ContractServiceProfileHeader` and are untouched.
- **Checks:** `node --test tests/profilePlantillaRefresh.test.mjs` 5/5 (24/24 with the related profile suites), full frontend suite 523/524 — the only failure is the pre-existing `securityPasscodeProgressive` CRLF-regex test on an untouched file; targeted ESLint clean; `npm run build` OK. Unverified: no browser run of an actual promotion (promotion → header item number), so Scenarios 1–4 remain manual.

## 2026-11-21 — Suspension status rendering and Service Record synchronization

- **Module:** frontend — `utils/suspensionStatus.js` (new), `components/Suspension.jsx`, `components/ServiceRecordTable.jsx`, `pages/ServiceRecord.jsx`, `pages/EmployeeProfile.jsx`, `styles/components/Suspension.css`, `styles/components/ServiceRecordTable.css`, `tests/suspensionStatus.test.mjs` (new); docs — `CHANGELOG`, `PROJECT_KNOWLEDGE`, `FRONTEND_GUIDE`. No backend, route, validator, or database change.
- **Summary:** suspension status now comes from one shared derivation (`utils/suspensionStatus.js`), used by both the Suspension tab and the Service Record table. It follows the backend's actual data — `removed_at` ⇒ **Removed**, future start ⇒ **Upcoming** (even with no end date, which previously produced "Ongoing"), start passed with no end / end today-or-later ⇒ **Ongoing**, end passed ⇒ **Completed**; a missing start date stays **No Record**. The Suspension table no longer offers Delete on service-record-derived rows (no `suspension_id`) or already-removed rows, so the dialog can no longer call the API with a non-existent id; derived rows keep their "(from service record)" note and stable keys use `suspension_id` / `service_record_id` rather than array index.
- **Service Record sync:** the Service Record tab now reads `GET /employees/:id/suspensions` (existing endpoint) alongside its records and maps each suspension to the entry it mirrors by the backend's stored `service_record_id` link — never by name or date. Suspension-linked rows show the suspension's own status pill below the appointment status in the Status column, so a **Completed** suspension stays visible after it ends. Multiple suspensions are preserved (one key per suspension) and loaded records are de-duplicated by `service_record_id`, so refreshes cannot double-render entries. `refreshSuspensions` in the profile bumps `refreshKey`, so a suspension action refreshes the Service Record tab too.
- **Styling:** `.suspension-status` keeps its existing colours and now uses the Service Record module's status-pill metrics (999px radius, 10px bold caps, 5px/12px padding, line-height 1.2); the Service Record Status cell stacks the pill under the appointment status and wraps instead of widening the table.
- **Checks:** `node --test tests/suspensionStatus.test.mjs` 9/9 (27/27 with the three related Service Record suites), targeted ESLint clean apart from the two `set-state-in-effect` errors that already exist in `ServiceRecord.jsx` at `HEAD` (verified against a baseline copy), `npm run build` OK. Unverified: no browser click-through of the Suspension / Service Record tabs.

## 2026-11-21 — Employee Profile: Assignment card merged into Plantilla Information

- **Module:** frontend — `pages/EmployeeProfile.jsx`; docs — `CHANGELOG`, `PROJECT_KNOWLEDGE`. CSS, backend and database untouched.
- **Summary:** the separate **Assignment** card was removed from the Employee Profile Overview tab. **P/P/A Attribution** now renders inside **Plantilla Information** on the same read-only `InfoRow` styling, after Position Level and before Operating Unit / Place of Assignment. The card order is now Plantilla Item No. → Position Title → Salary Grade → **Step** (moved up from below Position Level) → Area → Area Type → Position Level → P/P/A Attribution → Operating Unit → Place of Assignment (long values wrap via the existing `.info-value { word-break: break-word }`). Place of Assignment and Operating Unit remain visible in the Plantilla card, so no displayed field was lost. The remaining four cards (Personal, Plantilla, Appointment, Contact) flow through the unchanged `.profile-grid` `auto-fit / minmax(340px, 1fr)` grid, which redistributes them evenly and collapses to fewer columns on narrow screens, so no CSS change was needed.
- **Data/API:** `employee.attribution` is still read from the same employee payload; no backend, field or database change. Edit Information (Personal and Contact boxes) is unaffected.
- **Checks:** targeted ESLint clean, `npm run build` OK.

## 2026-11-20 — Annual Leave Overview on the Leave Ledger

- **Module:** database — `migrations/migrate_leave_entitlements.js` (new); backend — `utils/leaveEntitlements.js` (new), `controllers/leaveController.js`, `routes/employeeRoutes.js`, `tests/leaveEntitlements.test.js` (new); frontend — `components/LeaveSummaryCards.jsx`, `components/LeaveRecordsTab.jsx`, `api/leaveApi.js`, `pages/SettingsLeaveEntitlements.jsx` (new), `pages/SettingsPage.jsx`, `routes/index.jsx`, `styles/components/LeaveRecords.css`, `tests/annualLeaveOverview.test.mjs` (new); docs — `DATABASE_GUIDE`, `FRONTEND_GUIDE`, `CHANGELOG`, `PROJECT_KNOWLEDGE`.
- **Summary:** the Leave tab now renders a full-width **Annual Leave Overview** card below the unchanged VL and SL balance cards. It lists the configured categories (FL/ML, SPL, Wellness Leave) with Total, Used and Remaining for the year selected in the existing dropdown, plus a total-remaining footer; the table header uses the same light-blue band and blue uppercase labels, remaining is bold green and used is red. Entitlements are not hardcoded: a new `leave_type_entitlements` table (seeded at 0) is edited under Settings → Leave Entitlements, and the ledger response carries `annualOverview`. Used days come from the PARTICULARS day columns summed **per entry group** (MAX within a group) so a grouped VL+SL row is never counted twice; only the selected year's periods are included, and the VL/SL balance formula is untouched.
- **Database changes:** additive, idempotent `migrate_leave_entitlements.js` (new table + three categories at 0). **Run `node migrations/migrate_leave_entitlements.js` from `backend/` before using the card** — the ledger SELECT/overview reads the table.
- **Checks:** `node --test tests/annualLeaveOverview.test.mjs` 3/3, `node --test tests/leaveEntitlements.test.js` 2/2, `node --test tests/leaveInlineEdit.test.mjs` 15/15, targeted ESLint clean, `npm run build` OK. The database-backed `tests/leaveLedger.test.js` could not run here (`hris` unreachable).

## 2026-11-20 — Leave ledger grid is one continuous 1px black outline

- **Module:** frontend — `styles/components/LeaveRecords.css`, `tests/leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE`, `PROJECT_KNOWLEDGE`, `CHANGELOG`.
- **Summary:** the table now draws a single border strategy: `border-collapse: collapse`, `border: 1px solid #000` on the table, and `border: 1px solid #000` on every `thead th` / `tbody td`. The conflicting light dividers (`#dbe6f4` on the header, `#eef2f7` on rows) and the 2px sub-header rule were deleted, so nothing overrides the black grid and collapsed edges stay 1px instead of doubling. The wrapper's light border, 10px radius and clipping were removed (`overflow: visible`, `border: none`, `border-radius: 0`) so the table's square outline and all four corners are complete; column widths, header bands, balance tint, alignment and inline editing are unchanged.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test tests/leaveInlineEdit.test.mjs` 15/15, targeted ESLint clean, `npm run build` OK.

## 2026-11-20 — Leave ledger table fits its panel without horizontal scrolling

- **Module:** frontend — `styles/components/LeaveRecords.css`, `components/LeaveLedgerTable.jsx`, `tests/leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE`, `CHANGELOG`.
- **Summary:** the ledger now uses `table-layout: fixed` with 16 percentage columns (Period 6%, five PARTICULARS at 4.5% each, VL 7% × 4, SL 7% × 4, Date & Action 8.5%, actions 7% = 100%), collapsed 1px borders and `box-sizing: border-box`, so it always fits its card. The 1320px `min-width` is gone and the wrapper clips instead of scrolling horizontally. The five PARTICULARS cells get tighter padding and an 11px input; at ≤900px the table font/padding and the action buttons shrink so the header labels wrap instead of clipping.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test tests/leaveInlineEdit.test.mjs` 14/14, targeted ESLint clean, `npm run build` OK.

## 2026-11-20 — Leave ledger PARTICULARS split into five leave-type day columns

- **Module:** database — `migrations/migrate_leave_ledger_particulars.js` (new); backend — `controllers/leaveController.js`, `utils/leaveLedger.js`, `middleware/validators.js`, `tests/leaveInlineEditTarget.test.js`, `tests/leaveLedger.test.js`; frontend — `components/LeaveLedgerTable.jsx`, `styles/components/LeaveRecords.css`, `tests/leaveInlineEdit.test.mjs`; docs — `DATABASE_GUIDE`, `FRONTEND_GUIDE`, `CHANGELOG`, `PROJECT_KNOWLEDGE`.
- **Summary:** PARTICULARS is now a group with five subcolumns — **VL/FL, SL, SPL, WL, Others** — each holding an optional three-decimal day count. The values are stored per ledger line in five new nullable `DECIMAL(10,3)` columns and are **informational only**: balances still come from `earned - absence_with_pay` and are never derived from them. Create and edit accept `vlFlDays`/`slDays`/`splDays`/`wlDays`/`othersDays`; editing a grouped VL+SL entry writes the same five values to both lines so the single PARTICULARS block stays consistent, and the audit row keeps the previous values. The single description cell is gone, so a new entry's `particulars` text is derived from the entered day counts (falling back to "Leave ledger entry"), and inline editing plus the new-entry row use number inputs for all five. The table is 16 columns with a 1320px minimum width; the VL/SL balance cells stay read-only.
- **Database changes:** additive, idempotent `migrate_leave_ledger_particulars.js` adds the five nullable columns. **Run `node migrations/migrate_leave_ledger_particulars.js` from `backend/` before using the new fields** — the ledger SELECT now reads them. **Breaking changes:** none for the API (absent fields keep their stored values).
- **Checks:** `node --test tests/leaveInlineEdit.test.mjs` 14/14, `node --test tests/leaveInlineEditTarget.test.js` 5/5, targeted ESLint clean, `npm run build` OK. The database-backed `tests/leaveLedger.test.js` (now covering the five counts) could not run here: the configured `hris` database is unreachable.

## 2026-11-20 — Leave ledger Date & Action is one column with plain inputs

- **Module:** frontend — `components/LeaveLedgerTable.jsx`, `styles/components/LeaveRecords.css`, `tests/leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE`, `CHANGELOG`.
- **Summary:** Date Taken and Action / Reference are merged into one **Date & Action** column. Its sub-header stacks "Taken on" and "Application for Leave"; saved rows show the date above the reference, and both the edit row and the new-entry row use two stacked text inputs (placeholder `YYYY-MM-DD`), with no calendar picker. The taken-on text still drives the period (kept in the same month), and the existing date-format validation is unchanged. The table is now 12 columns, so the colgroup, header colspans, detail-row colspan and empty-state colspan were adjusted; balances and their read-only behaviour are untouched. Dead `.leave-reference` / date-picker CSS removed.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test tests/leaveInlineEdit.test.mjs` 13/13, targeted ESLint clean, `npm run build` OK (pre-existing CSS warning).

## 2026-11-20 — Leave ledger balance columns share one blue highlight

- **Module:** frontend — `styles/components/LeaveRecords.css`, `tests/leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE`, `CHANGELOG`.
- **Summary:** the Sick Leave balance column no longer uses the green tint: both balance columns now share the light-blue cell background, and their figures are black and bold instead of dark blue/dark green. The two balance sub-headers match the same blue. The sub-header row (Earned … Action / Reference) now uses the same `#e7f0fb` band as the Period/Particulars/VL/SL group headers instead of the near-white `#f4f8fd`, and every header and body cell has a 1px black grid line, so the table structure is visible. Markup, read-only behaviour and balance calculation are unchanged.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test tests/leaveInlineEdit.test.mjs` 13/13, targeted ESLint clean, `npm run build` OK.

## 2026-11-20 — Leave Ledger entries are added and edited inline in the table

- **Module:** frontend — `components/LeaveLedgerTable.jsx`, `components/LeaveRecordsTab.jsx`, `styles/components/LeaveRecords.css`, `tests/leaveInlineEdit.test.mjs`; `components/LeaveEntryModal.jsx` deleted. Backend — `controllers/leaveController.js`, `middleware/validators.js`, `tests/leaveInlineEditTarget.test.js`, `tests/leaveLedger.test.js`. Docs — `FRONTEND_GUIDE`, `BACKEND_GUIDE`, `CHANGELOG`, `PROJECT_KNOWLEDGE`.
- **Summary:** the Add Leave Ledger Entry button no longer opens a modal. It asks the table for a blank row appended after the last saved record, highlighted light blue, with editable Period, Particulars, VL Earned / Abs w/ Pay / Abs w/o Pay, SL Earned / Abs w/ Pay / Abs w/o Pay, Date Taken and Action / Reference. Editing a saved row now exposes the same Period input (kept in step with Date Taken), so every applicable column is editable inline. The two balance cells stay plain read-only cells: while the row is a draft they show the backend summary plus the entered credits/usage as a projection, and the saved row shows the server-computed running balance. The draft is a single table row: there is no separate reason strip, so a credit-only (adjustment) line sends the row's particulars as its reason, which satisfies the server's adjustment guard without a second row. Save validates the row (period, particulars, non-negative numbers, at least one filled leave type), disables itself while in flight, and on failure keeps the row and every typed value; Cancel discards it without a request. Only one row is editable at a time, and Edit on an existing record is blocked while the new row is open. `POST /employees/:id/leave-ledger` now also accepts a `lines` array (up to one VL and one SL line) and inserts them in one transaction under a single `entry_group_id`, so a VL+SL entry renders as one grouped row; the single-line payload used by tests and any other caller still works. Balance math is untouched — the server still derives every balance from `employee_leave_ledger` and the client never sends one.
- **Database changes:** none (existing `entry_group_id` column reused). **Breaking changes:** none; `leaveType`/`transactionType` became optional on the create route only when `lines` is present.
- **Checks:** `node --test tests/leaveInlineEdit.test.mjs` 13/13, `node --test tests/leaveInlineEditTarget.test.js` 4/4, targeted ESLint clean, `npm run build` OK (pre-existing warnings), `node docs/check-docs.mjs` OK, `git diff --check` clean. The database-backed `tests/leaveLedger.test.js` (including the new grouped VL+SL case) could not run here: the configured MySQL database `hris` is not reachable in this environment.

## 2026-11-20 — Service Record tab adopts the profile panel/header pattern

- **Module:** frontend — `pages/ServiceRecord.jsx`, `components/ServiceRecordTable.jsx`, `styles/pages/ServiceRecord.css`, `styles/components/ServiceRecordTable.css`, `styles/pages/EmployeeProfile.css`, `tests/serviceRecordEndOfServiceRow.test.mjs`; docs — `CHANGELOG`, `PROJECT_KNOWLEDGE`.
- **Summary:** the Service Record tab now opens in the same white panel and gradient header band as Certificate History, Suspension and Leave: an uppercase blue "Service Record" title with a one-line description and the Add Service Record button inside the band. The title/Add markup moved out of `ServiceRecordTable` into the page, so the table wrapper is now just the bulk bar and table (1px border, 10px radius, no own shadow). The sticky titlebar and its `--sr-titlebar-height` / `--service-record-card-height` scaffolding were removed; the table header still pins at `top: 0` because the panel and wrapper keep `overflow: visible` on the profile. Loading/error states, bulk void, inline correction, the end-of-service row, dialogs and every API call are unchanged.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test tests/serviceRecordEndOfServiceRow.test.mjs` 9/9, `node --test tests/leaveInlineEdit.test.mjs` 8/8, targeted ESLint clean, `npm run build` OK (pre-existing large-chunk warning), `node docs/check-docs.mjs` OK. No browser click-through.

## 2026-11-20 — Leave tab adopts the profile panel/header pattern

- **Module:** frontend — `components/LeaveRecordsTab.jsx`, `styles/components/LeaveRecords.css`, `tests/leaveInlineEdit.test.mjs`; docs — `CHANGELOG`, `PROJECT_KNOWLEDGE`.
- **Summary:** the Leave tab now opens in the same white panel with a gradient header band used by the Certificate History and Suspension tabs: an uppercase blue "Leave Ledger" title with a one-line description on the left, and the Year selector plus Add Leave Ledger Entry button on the right inside the band. The table wrapper drops its own shadowed-card look for the shared 10px-radius bordered wrapper, and the balance cards sit inside the panel. Columns, balance highlighting, inline editing, year filtering, add-entry and every API call are unchanged.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test tests/leaveInlineEdit.test.mjs` 8/8, targeted ESLint clean, `npm run build` OK (pre-existing large-chunk warning), `node docs/check-docs.mjs` OK. No browser click-through.

## 2026-11-20 — Leave Ledger table redesigned (grouped layout, highlighted balances)

- **Module:** frontend — `components/LeaveRecordsTab.jsx`, `components/LeaveLedgerTable.jsx`, `styles/components/LeaveRecords.css`, `tests/leaveInlineEdit.test.mjs`; docs — `FRONTEND_GUIDE`, `PROJECT_KNOWLEDGE`.
- **Summary:** the ledger keeps its grouped table format — Period and Particulars spanning both header rows, Vacation Leave and Sick Leave with four subcolumns each, Date & Action with two — and all thirteen columns. Presentation changed only: the toolbar is one row of 40px controls (blue title, Year select, Add Leave Ledger Entry), the table sits on a white rounded card with a soft shadow so the existing wallpaper stays a quiet backdrop, the header is a light-blue group band over a near-white subheader band with separators between groups, rows use horizontal dividers plus a hover tint, and the two balance columns are the only tinted body cells (VL blue, SL green). Numeric, date and period cells are centered with tabular figures, Particulars stays left-aligned, and the three-decimal format is untouched. Year filtering, add-entry, inline editing, save/cancel, the reason strip and every `api/leaveApi.js` call are unchanged. Dead CSS from the deleted `LeaveEditDrawer` (drawer, edit-section, projected-balance, old `leave-ledger-wrap`) was removed, and the ledger's `service-col-actions` colgroup class was renamed `leave-col-actions` because that name also exists in `ServiceRecordTable.css`, where the ledger's 76px override was leaking into the Service Record table.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test tests/leaveInlineEdit.test.mjs` 7/7, targeted ESLint clean, `npm run build` OK (pre-existing large-chunk warning); full `npm test` 497/498 — the only failure is the pre-existing `securityPasscodeProgressive` CRLF-regex assertion. No browser click-through of the redesigned table.

## 2026-11-20 — Position History export drops CSV

- **Module:** frontend — `pages/PositionHistoryDetail.jsx`, `utils/positionHistoryExport.js`, `tests/positionHistoryManual.test.mjs`; docs — `FRONTEND_GUIDE`, `PROJECT_KNOWLEDGE`, `TASK_TRACKER`.
- **Summary:** the Export dropdown now offers Excel (.xlsx) and PDF (.pdf) only. The CSV category, its `exportPositionHistoryCSV` helper and the now-unused `downloadCSVFile` import were deleted rather than left as dead code; the shared CSV writer itself is untouched because other pages still use it. Both remaining formats still read the one column set, so they cannot drift.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test tests/positionHistoryManual.test.mjs` 15/15, targeted ESLint clean, `npm run build` OK (pre-existing large-chunk warning).

## 2026-11-20 — Position Title History table exports real XLSX, CSV and PDF files

- **Module:** frontend — new `utils/positionHistoryExport.js`, `pages/PositionHistoryDetail.jsx`, `tests/positionHistoryManual.test.mjs`; docs — `FRONTEND_GUIDE`, `PROJECT_KNOWLEDGE`, `TASK_TRACKER`.
- **Summary:** the Export dropdown now writes the rows currently in view (sorting included) instead of showing a placeholder toast. One column set (`POSITION_HISTORY_COLUMNS`) feeds all three formats so the files cannot disagree: XLSX is built with the existing SheetJS dependency and saved through `saveBytes`, CSV through the shared `downloadCSVFile` (UTF-8 BOM), and PDF through `exportRecordListPDF` on the official letterhead template. Files are named `position-history-<item-number>-YYYY-MM-DD.<ext>`; a dismissed save dialog reports nothing and a failure shows an error toast. Still frontend-only — no endpoint, controller or database file touched.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test tests/positionHistoryManual.test.mjs` 14/14, targeted ESLint clean, `npm run build` OK (same pre-existing CSS minify warning). No browser click-through of the save dialog.

## 2026-11-20 — Position Title History detail page redesigned (frontend-only)

- **Module:** frontend — `pages/PositionHistoryDetail.jsx`, new `components/position-history/` (overview, table, sort menu, add/edit modal, view modal), new `styles/pages/PositionHistoryDetail.css`, `styles/pages/PositionHistory.css` (trimmed to listing-only), new `data/positionHistoryDetail.js` (mock), new `utils/positionHistory.js` (helpers), `tests/positionHistoryManual.test.mjs`; docs — `FRONTEND_GUIDE`, `PROJECT_KNOWLEDGE`, `TASK_TRACKER`.
- **Summary:** the detail page now matches the approved table design: compact header with Back to Plantilla Positions, a horizontal plantilla overview (item number, title, Occupied/Vacant badge, office, salary grade, employment status, position status), and one Position History section with summary pills, Add Previous Position Holder, a Most Recent First / Oldest First menu and the shared `ExportMenu` (format handlers are placeholders). The old card timeline, the summary blocks, the drawer form and the tab/pagination leftovers are gone; the listing stylesheet keeps only the list-page rules. Records live in local React state seeded from `data/positionHistoryDetail.js`; sorting always uses the real service start date (`From`, missing dates last), so adding or editing a record repositions its row. The current holder row is light green with a Current badge and View only; previous rows keep View/Edit/Delete behind the shared `ConfirmDialog`. Form validation requires full name, employment status and start date and rejects an end date earlier than the start.
- **Database changes:** none. **Breaking changes:** none for the backend; the detail page no longer calls `GET /positions/history/:plantillaId` or the manual-holder endpoints — those routes/controllers and `api/positionHistoryApi.js` stay untouched for the later integration.
- **Checks:** `node --test tests/positionHistoryManual.test.mjs` 10/10, targeted ESLint clean, `npm run build` OK (same pre-existing CSS minify warning). No browser click-through.

## 2026-11-19 - Plantilla registration no longer creates employment history

- **Module:** backend - `controllers/employeeController.js`, `middleware/validators.js`; frontend - `components/Addform.jsx`, `styles/components/Addform.css`, `utils/nameFormat.js`; tests - `backend/tests/plantillaRegistrationTypes.test.js`, `frontend/tests/plantillaRegistrationTypes.test.mjs`; docs - `BACKEND_GUIDE`, `FRONTEND_GUIDE`, `PROJECT_KNOWLEDGE`, `CURRENT_STATE`.
- **Summary:** supersedes the two 2026-11-19 registration-type entries below. The Plantilla Add form again registers only the person and assigns the chosen plantilla item: Employee Type, Initial Appointment, Historical Service Records, Add Historical Record, the derived Current Employment preview and the appointment/history payloads are gone. `POST /api/employees` has no `registrationType`, OA insert, history insert or reconciliation; stale values from older clients are ignored. HR records the real Original Appointment and every later transaction in the existing Service Records module after registration. Duplicate-TIN/plantilla-occupancy guards, personal validation, plantilla selection and the review step are unchanged.
- **Database changes:** none. **Breaking changes:** the removed registration-type payload fields no longer produce an OA/history; clients must use Service Records for those writes.
- **Checks:** backend 298/298 with `--test-concurrency=1`, frontend 477/477, `npm run build` OK (pre-existing `Settings.css` brace and chunk warnings), `node docs/check-docs.mjs` and `git diff --check` clean. No browser click-through.

## 2026-11-19 - Previously employed and newly appointed registration corrected

- **Module:** backend - `controllers/employeeController.js`, `middleware/validators.js`; frontend - `components/Addform.jsx`, `styles/components/Addform.css`; tests - `backend/tests/plantillaRegistrationTypes.test.js`, `frontend/tests/plantillaRegistrationTypes.test.mjs`; docs - `BACKEND_GUIDE`, `FRONTEND_GUIDE`, `PROJECT_KNOWLEDGE`, `CURRENT_STATE`.
- **Summary:** supersedes the earlier read-only "Existing Employee" registration. The Add form now offers **Previously Employed Employee** and **Newly Appointed Employee**. Both create a new person: previously employed staff encode their real Service Records (actual OA date/designation/status/salary/station/cause/item, multiple transactions, exactly one flagged Original Appointment, chronological and effective-date checks), while newly appointed staff get exactly one seeded OA. The HRIS employee search/verification and `existingEmployeeId` payload are gone; the current-employment card is derived from encoded history, and the review step states whether an OA is created or merely encoded. No appointment dated at registration is fabricated. The backend still guards duplicate TINs, duplicate OAs and plantilla occupancy, and reuses transactional reconciliation and the existing OA protection/correction rules.
- **Database changes:** none (reuses existing `service_record` columns and `official_employment.step`/`plantilla_id`). **Breaking changes:** `registrationType: "existing"` now requires personal fields plus `historicalRecords` instead of `existingEmployeeId`, and returns 201 with a real create; callers using the removed verification contract must migrate.
- **Checks:** backend 303/303 with `--test-concurrency=1`, frontend 479/479, `npm run build` OK (pre-existing `Settings.css` brace warning and chunk warning), `node docs/check-docs.mjs` and `git diff --check` clean. No browser click-through.

## 2026-11-19 - Plantilla Add form separates existing and new employee registration

- **Module:** backend - `controllers/employeeController.js`, `middleware/validators.js`; frontend - `components/Addform.jsx`, `styles/components/Addform.css`, `utils/nameFormat.js`; tests - `backend/tests/plantillaRegistrationTypes.test.js`, `frontend/tests/plantillaRegistrationTypes.test.mjs`; docs - `BACKEND_GUIDE`, `FRONTEND_GUIDE`, `PROJECT_KNOWLEDGE`, `CURRENT_STATE`.
- **Summary:** `POST /api/employees` now takes `registrationType`. New Official hires are created by `createOneEmployee`, then the same transaction inserts exactly one flagged Original Appointment (chosen date, designation, status, salary, office/station and plantilla item), persists the selected starting step, reconciles employment and commits — any OA failure rolls back the employee. Existing employees are verified only: active person, current effective Service Record, non-voided history and plantilla availability/integrity are checked, and nothing is inserted, updated, audited or published, so no duplicate employee, OA or assignment can be made. Invalid/missing history returns 422; plantilla conflict stays 409. The Add form gained an Employee Type selector with the two requested descriptions, an existing-employee search/verification view, Initial Appointment fields for new hires, and a review step that states whether a new OA will be created. Legacy create callers (COS/JO, bulk seed) keep the old behaviour when the discriminator is absent.
- **Database changes:** none (no schema/migration; uses existing `service_record.is_original_appointment`, `official_employment.step` and `plantilla_id`). **Breaking changes:** none for existing callers; `registrationType: "new"` requests now require the initial appointment fields, and `registrationType: "existing"` requests must supply a valid `existingEmployeeId`.
- **Checks:** backend 300/300 tests with `--test-concurrency=1` (default parallel run is flaky in unrelated `sessionGuard`/`timestampTimezone` DB-backed files; both pass alone), frontend 476/476, `npm run build` OK (pre-existing CSS/chunk warnings), `node docs/check-docs.mjs` and `git diff --check` clean. No browser click-through.

## 2026-11-19 - Original Appointment records are protected; corrections are the only edit path

- **Module:** backend - `controllers/employeeController.js`, `scripts/reconcileSuspensionMirrors.js`; frontend - `components/ServiceRecordTable.jsx`, `styles/components/ServiceRecordTable.css`; tests - `backend/tests/serviceRecordCorrections.test.js`, `backend/tests/serviceRecordReconciliation.test.js`, `backend/tests/suspensionSync.test.js`, `frontend/tests/originalAppointmentProtection.test.mjs`; docs - `BACKEND_GUIDE`, `PROJECT_KNOWLEDGE`, `CURRENT_STATE`.
- **Summary:** a flagged Original Appointment (OA) can no longer be voided or stripped of its flag through any API path, even when it is the employee's only active record. `voidServiceRecord` rejects it with one shared message before any write and no longer moves the flag to a successor; `appendServiceRecord` refuses a request that would move the flag off an existing OA (the audited correction endpoint owns that move); `removeSuspension` and the one-off `reconcileSuspensionMirrors` script no longer hard-delete an OA row a suspension adopted. Legitimate corrections still go through the existing `PUT /service-record/:srId` passcode+reason flow, which keeps `service_record_audit` before/after values, actor and time and runs reconciliation in the same transaction, so the current employment profile is updated without fabricating a replacement appointment. The unauthenticated append path cannot bypass the protection. Also in the same UI: the shared three-dots action popup is now right-anchored to its button instead of hanging off the viewport edge (it used a fixed `left: rect.right - 140` with a 170px-wide menu). The UI now always treats a flagged OA as protected (previously a lone OA became voidable), shows a lock badge with a short hint, disables Void/bulk selection, renames the edit action to "Correct" with a lock icon (no text paragraph in the menu) and an OA-specific confirmation message, and keeps ordinary records unchanged. Legacy profiles with no flag keep the earlier earliest-row fallback while more than one record exists.
- **Database changes:** none (no schema/migration; OA is the existing `service_record.is_original_appointment` flag). **Breaking changes:** voiding a lone flagged Original Appointment now returns 400 with the protection message instead of succeeding; an append that sets `isOriginalAppointment` while one already exists returns 409 instead of moving the flag.
- **Checks:** backend 55/55 test files (mock void rejection + DB-backed lone-OA void/correction/append-flag scenarios + suspension-adoption preservation; plantilla fixtures now chosen from vacant items at runtime), frontend 470/470, `npm run build` OK (pre-existing CSS/chunk warnings); `node docs/check-docs.mjs` and `git diff --check` clean. No browser click-through.

## 2026-11-19 - Current employment is reconciled from valid service records after every SR mutation

- **Module:** backend - `controllers/employeeController.js`; tests - `backend/tests/serviceRecordReconciliation.test.js`, `backend/tests/serviceRecordCorrections.test.js`; docs - `BACKEND_GUIDE`, `PROJECT_KNOWLEDGE`, `CURRENT_STATE`.
- **Summary:** the profile derives designation/status/salary from the current Service Record but read position/office from `official_employment.plantilla_id`, which the promotion flow wrote and never recalculated. Voiding a promotion therefore left the employee pointing at a voided item. Added one `reconcileOfficialEmploymentFromServiceRecords(connection, oeId)` helper that reuses the same effective-date rule as `currentServiceRecordJoin` (open record covering today first, else latest started, voided excluded), restores the plantilla item from that record and derives the step with the shared `derivedStepSql`. It runs inside the caller's transaction on promotion/step-increment create, previous-record add, SR correction and SR void; a missing/occupied target plantilla aborts the whole mutation (409) and rolls back the audit row too. Legacy SRs with `plantilla_id = NULL` keep the employee's existing item rather than guessing from designation text. All four endpoints now `publish('employee.updated')` after commit so other sessions refetch profile + ledger through the existing REST/WebSocket refresh path without a manual reload. `getServiceRecordHistory` now joins plantilla on `COALESCE(sr.plantilla_id, oe.plantilla_id)` so each ledger row shows its own recorded item where present.
- **Database changes:** none (no schema or migration; reconciliation only corrects existing FK/step values). **Breaking changes:** none; `DELETE /service-record/:srId` still returns 405 and there is no restore-voided endpoint, so those scenarios are not wired.
- **Checks:** backend 55/55 test files (new 5-scenario DB-backed reconciliation suite), frontend 465/465, `npm run build` OK; `node docs/check-docs.mjs` and `git diff --check` clean. Known limits: step cannot be restored to a pre-promotion value when closing the baseline overwrote its step-action cause (the read side has the same ceiling); suspension mirror add/remove and contract paths do not call the helper; no browser click-through.
## 2026-11-19 - Leave ledger table fixed and rows edit inline

- **Module:** backend - `controllers/leaveController.js`, `middleware/validators.js`, `tests/leaveInlineEditTarget.test.js` (new); frontend - `components/LeaveLedgerTable.jsx`, `styles/components/LeaveRecords.css`, `components/LeaveEditDrawer.jsx` (deleted), `tests/leaveInlineEdit.test.mjs` (new); docs - `FRONTEND_GUIDE`, `DATABASE_GUIDE`, `PROJECT_KNOWLEDGE`.
- **Summary:** leave ledger rows now edit directly in the table using the `ServiceRecordTable` pattern: one `editingId` + draft, inputs in the matching cells, Save/Cancel in the action cell, inline validation errors, a reason strip under the row, and a line chooser when a row groups a VL and an SL entry. Only one row can be edited at a time (Edit is disabled elsewhere until save/cancel); failure keeps the draft and shows a toast, success closes the row and the existing tab refresh refetches the ledger. `PUT /employees/:id/leave-ledger/:entryId` now accepts an optional `ledgerId` to target one line of a grouped entry, still scoped by `entry_group_id` and employee. The table layout fix names the wrapper class the CSS actually styles, gives the 13 fixed columns realistic widths, lets the wrapper scroll instead of crushing cells, and stops dates/references from being forced onto one line. No schema change; no Delete endpoint exists in this module and none was added.
- **Database changes:** none. **Breaking changes:** none — `ledgerId` is optional and existing single-line PUT calls behave as before. The edit drawer UI was replaced by inline editing.
- **Checks:** frontend `npm test` 468/469 (the one failure is the pre-existing, unrelated `securityPasscodeProgressive.test.mjs` CRLF-regex assertion), targeted ESLint clean, `npm run build` OK; backend `node tests/leaveInlineEditTarget.test.js` 2/2. DB-backed `node tests/leaveLedger.test.js` could not run because the configured `hris` database is absent. No browser click-through of edit/save/cancel, search/filter, or responsive widths.

## 2026-11-19 - Leave ledger loading uses the shared loader card

- **Module:** frontend - `src/components/LeaveRecordsTab.jsx`; docs - `PROJECT_KNOWLEDGE`.
- **Summary:** the Leave Records tab's loading branch now renders the shared `PageLoader` (white rounded card wrapping `LoadStateMessage`) with the same `Loading leave ledger...` message, instead of a bare `LoadStateMessage` on the page background. Error state, data fetching, year filter, ledger logic and tab layout are unchanged; no CSS added.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm run build` OK; `npm test` 464/465 (same pre-existing, unrelated `securityPasscodeProgressive.test.mjs` CRLF-regex failure). No browser check of the tab's loading state.

## 2026-11-19 - Contract of Service signatory title wraps too

- **Module:** frontend - `src/components/COSCertificateModal.jsx`; docs - `PROJECT_KNOWLEDGE`.
- **Summary:** applied the same Signatory Position / Title treatment as the Generate Certificate form to the Contract of Service certificate modal: the single-line `<input>` became a controlled `<textarea class="signatory-position-input">` using the existing `values.signatoryPosition`, `handleChange` and submit payload. A `useEffect` on the value plus a `resize` listener grows the height from `scrollHeight` plus border; word wrapping and two-line spacing come from the shared `.signatory-position-input` CSS in `CertificateModal.css`, which this modal already imports. No other field, validation, PDF data or layout changed.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm run build` OK; `npm test` 464/465 (same pre-existing, unrelated `securityPasscodeProgressive.test.mjs` CRLF-regex failure). No browser check of long-title wrapping in the COS form.

## 2026-11-19 - Signatory title textarea gets two-line spacing

- **Module:** frontend - `src/styles/components/CertificateModal.css`; docs - `PROJECT_KNOWLEDGE`.
- **Summary:** refined `.signatory-position-input` only: `min-height` 43px → 54px, padding `9px 11px` → `10px 14px`, explicit `box-sizing: border-box`, and `overflow-y: hidden` instead of `overflow: hidden`. The existing `height:auto` JS growth, word wrapping, border, background, radius, typography, field width and modal layout are unchanged; no JS or other field touched.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm run build` OK; `npm test` 464/465 (same pre-existing, unrelated `securityPasscodeProgressive.test.mjs` CRLF-regex failure). No browser check of the two-line spacing.

## 2026-11-19 - Long signatory titles wrap in the Generate Certificate form

- **Module:** frontend - `src/components/CertificateModal.jsx`, `src/styles/components/CertificateModal.css`; docs - `PROJECT_KNOWLEDGE`.
- **Summary:** the Signatory Position / Title field was a single-line `<input>`, so long titles were clipped. It is now a controlled `<textarea>` using the same `values.signatoryPosition`, `handleChange` and submit payload. A `useEffect` on the value (plus a `resize` listener) grows its height from `scrollHeight` plus the border, so all wrapped lines stay visible and wrapping is recomputed when the pane width changes. CSS gives it the shared `.coe-field input` styling, `white-space: pre-wrap`, `overflow-wrap: break-word`, `word-break: normal`, `line-height:1.5`, `min-height:43px`, `resize:none` and `overflow:hidden`. No other field, validation rule, DB column or payload format changed.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm run build` OK; `npm test` 464/465 (same pre-existing, unrelated `securityPasscodeProgressive.test.mjs` CRLF-regex failure). No browser typing/long-title run.

## 2026-11-19 - Certificate select menu no longer overflows its field

- **Module:** frontend - `src/styles/components/CertificateModal.css`; docs - `PROJECT_KNOWLEDGE`.
- **Summary:** the Generate Certificate dropdown panel reuses `.export-menu-panel` (`min-width:320px; right:0`), whose rule is bundled after `.coe-select-panel` and won at equal specificity, so the menu stretched past the ~290px form field and the modal edge. Scoped rules under `.coe-modal .coe-field` now name both classes and pin the panel to `left:0; right:auto; width:100%; min-width:0; max-width:100%; overflow-x:hidden`; the field wrapper gets `width:100%; min-width:0` and options wrap instead of widening the menu. Colors, radius, shadow, typography, animation and selection behavior are unchanged; no modal sizing or JS positioning changed. Both certificate modals that share this CSS are covered.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm run build` OK; `npm test` 464/465 (same pre-existing, unrelated `securityPasscodeProgressive.test.mjs` CRLF-regex failure). No browser reproduction of the screenshot was run.

## 2026-11-19 - Promotion Summary arrow now points right

- **Module:** frontend - `src/components/Promote.jsx`, `src/styles/components/Promote.css`; docs - `PROJECT_KNOWLEDGE`.
- **Summary:** in the Promote Employee modal's Promotion Summary, the text `↓` between CURRENT and NEW was replaced with lucide `ArrowRight` (16px), so the flow reads CURRENT → NEW. The arrow keeps the shared `.promote-salary-arrow` vertical centering and muted color; a `.promote-summary-arrow` modifier centers the icon on both desktop and the stacked mobile layout and cancels the shared `rotate(90deg)` mobile rule. Card dimensions, spacing, borders, typography, calculations and form behavior are untouched; the step-flow arrow and other modal sections are unchanged.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm run build` OK; `npm test` 464/465 (same pre-existing, unrelated `securityPasscodeProgressive.test.mjs` CRLF-regex failure). No browser click-through.

## 2026-11-19 - Office/Entity Division no longer auto-fills from the plantilla

- **Module:** frontend - `src/components/Promote.jsx`; docs - `PROJECT_KNOWLEDGE`.
- **Summary:** selecting a Plantilla Item Number in the Promote Employee modal no longer writes that item's `office_code` into the Office/Entity Division input. The field now starts and stays blank until the user types in it, and its submit-time error is no longer cleared by a plantilla selection. The value is still required at submit and still travels in the `officeEntityDivision` payload. No other field, modal or API path changed.
- **Database changes:** none. **Breaking changes:** none to the API; user-facing behavior changed — HR must now enter Office/Entity Division manually after picking a plantilla item.
- **Checks:** `npm run build` OK; `npm test` 464/465 (the one failure is the pre-existing, unrelated `securityPasscodeProgressive.test.mjs` CRLF-regex assertion). No browser click-through.

## 2026-11-19 - Promote modal separates read-only and editable field colors

- **Module:** frontend - `src/styles/components/Promote.css`; docs - `PROJECT_KNOWLEDGE`.
- **Summary:** gray read-only surfaces in the Promote Employee modal are now white with a `#E2E8F0` border (employee strip, current-information cards, auto-filled Position Title / Salary Grade / Step blocks, step and salary preview cards, max-step notice); the auto-filled blocks use a solid border instead of dashed. All editable controls now use the Plantilla Item Number input's light-blue convention (`#F0F6FF` / `#D5E5FF` / `#1E293B`) — text inputs, New Salary, textarea, the shared ComboField input, and the shared DatePicker input scoped through `.promote-date-field`. Focus uses a stronger blue border and subtle ring without changing any dimensions. Colors live as local tokens on `.promote-overlay`, so no other modal or page is affected; markup, validation, state, API and layout are untouched.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm run build` passes; its CSS minify warning (`Unexpected "}"`) was reproduced unchanged on HEAD, so it is pre-existing. `npm test` 464/465 — the single failure (`securityPasscodeProgressive.test.mjs` context-attempt-state regex vs CRLF source) is pre-existing and unrelated. No browser click-through was run.

## 2026-11-19 - One authenticated WebSocket hub broadcasts post-commit mutations; clients refresh only affected data

- **Module:** backend - `utils/realtime.js`, `utils/origins.js`, `server.js`, `app.js`, `controllers/employeeController.js`, `controllers/leaveController.js`, `controllers/recordStateController.js`, `utils/notificationService.js`, `package.json`; frontend - `api/realtimeClient.js`, `api/apiBase.js`, `contexts/RealtimeProvider.jsx`, `layout/mainlayout.jsx`, `vite.config.js`, pages/loaders registered in `RefreshContext`; tests - `backend/tests/realtime.test.js`, `frontend/tests/realtimeClient.test.mjs`; docs - `ARCHITECTURE`, `BACKEND_GUIDE`, `FRONTEND_GUIDE`, `SECURITY_RULES`, `PROJECT_KNOWLEDGE`, `CURRENT_STATE`.
- **Summary:** a single `ws` hub attaches to the HTTP server from `app.listen()` and accepts upgrades only on `/ws`. Upgrade auth reuses the signed `connect.sid` cookie → `hris_sessions` (expiry enforced) → `passport.user` → active-user check, with an Origin allow-list shared with CORS, connection caps, a 30 s ping/pong heartbeat that revalidates the session and closes expired ones, and a 2 KB payload cap. `publish()` emits only after a successful DB commit (batches emit one hint), sends `{type, payload:{id…}, timestamp, eventId}` with an allow-listed payload so no record data leaks, and never turns a successful write into a 500. Producers cover employee create/update/delete (contract updates, suspensions, archive/restore/trash/purge), leave ledger create/edit/accrual, and notification creation; `client.*` and `leave.status_changed` are registered but have no producer in this codebase. The frontend keeps one connection under `MainLayout` for signed-in users, validates + dedupes events by `eventId`, reconnects with exponential backoff, and drives the existing `RefreshContext` keys and `notifications-changed` bus with targeted refetches; reconnect re-runs all mounted loaders. REST remains the only CRUD path; Vite proxies `/ws` with `ws:true` so the session cookie rides the handshake.
- **Database changes:** none (new columns/tables deliberately avoided; no durable outbox added — delivery is at-most-once with refetch on reconnect). **Breaking changes:** none (WS is additive; CORS Origin policy was extracted into a shared helper with identical behaviour).
- **Checks:** backend 54/54 test files, frontend 465/465, `npm run build` OK; live probe confirmed unauthenticated upgrade 401 and authenticated handshake OPEN; `node docs/check-docs.mjs` and `git diff --check` clean. Unverified: no real browser/Electron click-through, no multi-window live mutation run, and no DBA review of session-store load under connection caps. The request's "PostgreSQL" label does not match this codebase — the source of truth is MySQL 8.


- **Module:** frontend - `components/PinInput.jsx`, `components/SecurityPasscodeScreen.jsx`; tests - `frontend/tests/pinAutoSubmit.test.mjs`; docs - `FRONTEND_GUIDE`, `PROJECT_KNOWLEDGE`, `CURRENT_STATE`.
- **Summary:** a completed 6-digit PIN now verifies without clicking Unlock. `PinInput` emits `onComplete` when all six boxes are filled (including a full paste) and exposes a first-box ref; `UnlockScreen` passes those only to the PIN branch. Both auto-submit and the manual button call one `submitCode` guarded by the existing `createSubmitLock` and by `locked`, so lockout enforcement, the 429 backstop and server attempt accounting are unchanged. A failed PIN clears only the local boxes and refocuses them after React re-enables the inputs — the server counters are never reset. Alphanumeric unlock and all other `PinInput` usages are untouched (no `onComplete` passed). No backend or schema change.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** frontend 457/457, `npm run build` OK, docs check and `git diff --check` clean. No browser click-through.

## 2026-11-19 - Removed the passcode-lockout bypass behind unlimited unlock attempts

- **Module:** backend - `routes/securityPasscodeRoutes.js`, `.env.example`, local `.env.local` (not tracked); tests - `backend/tests/passcodeTypeParity.test.js`; docs - `BACKEND_GUIDE`, `SECURITY_RULES`, `PROJECT_KNOWLEDGE`, `CURRENT_STATE`.
- **Summary:** the reported "unlimited passcode attempts / missing remaining-attempt counter" was a dev-only `PASSCODE_LOCKOUT_BYPASS_EMAIL` set to the signed-in test account, not a failure of the progressive lockout. That branch skipped `recordFailedAttempt` and returned 401s with no attempt fields, so the client hid the hint and never locked; repeated clicks then hit the separate 429 request cap. Removed the exemption from all three route call sites, the local env value and the example template. Every account now shares the one DB-backed state machine for both PIN and Alphanumeric; no new lockout implementation, no frontend-only counter, no message-only change. Added parity scenarios for 20 locked requests (zero unlocks), rapid clicks, concurrency, refresh, restart, escalation, reset, and a source/env assertion forbidding the bypass.
- **Database changes:** none. **Breaking changes:** a developer account can no longer skip passcode lockout; use `backend/scripts/resetPasscodeLockout.js <email>` instead.
- **Checks:** 53/53 backend test files pass; parity suite 29/29; live backend restarted with no bypass warning. Browser click-through not verified (crafted-session request returned "Not signed in").

## 2026-11-19 - PIN and Alphanumeric share one lockout; rate cap separated

- **Module:** backend - `routes/securityPasscodeRoutes.js`, `utils/passcodeLockout.js`; frontend - `api/securityPasscodeApi.js`, `context/SecurityPasscodeContext.jsx`, `components/SecurityPasscodeScreen.jsx`, `styles/components/SecurityPasscode.css`; tests - `backend/tests/passcodeTypeParity.test.js`, `backend/tests/passcodeProgressiveLockout.test.js`, `backend/tests/passcodeLockout.test.js`, `frontend/tests/securityPasscodeProgressive.test.mjs`.
- **Summary:** the 6-digit PIN flow was reported as using request rate limiting instead of the progressive lockout. Trace confirmed both types already share the same verify handler, counter, 423 response and UI feedback — the rate limiter simply ran first and its 429 body replaced the lockout feedback and carried no attempt fields. Kept both controls but made the lockout authoritative: `verifyLimiter` now has an async `skip` that caches the user row on `req.passcodeRow` and bypasses the request bucket while the account is locked, so locked attempts always return the 423 countdown and never consume quota; the handler reuses the cached row. The 429 text no longer says "request limit, not a lockout". The client treats 429 as a distinct `rateLimited` result (no attempt fields, no `applyAttemptState`) and renders a separate amber notice instead of a passcode error. No second lockout system or schema change.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** backend `passcodeLockout` / `passcodeProgressiveLockout` / `passcodeTypeParity` (21/21) / `passcodeVerifyConcurrency` / `passcodeChangeLockout` / `passcodeReset` all pass; frontend 449/449; `npm run build` OK.

## 2026-11-19 - COS residential address create path normalized

- **Module:** backend - `controllers/employeeController.js`; tests - `tests/contractCreateAddress.test.js`, `tests/contractProfileSave.test.js`.
- **Summary:** `createEmployee` maps snake_case form keys to the canonical camelCase payload for every other field but was missing `residential_address`, so a snake_case create dropped the value and inserted `NULL` into `contact_information.address`. Added the mapping. Verified both directions offline: create writes the address on INSERT, and the partial contract PUT writes `address` on edit. The frontend already sends `residentialAddress` on create and `residential_address` on edit.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test tests/contractCreateAddress.test.js tests/contractProfileSave.test.js` 14/14.

## 2026-11-19 - Maiden Name moved below Full Name on both profiles

- **Module:** frontend - `src/pages/EmployeeProfile.jsx`, `src/pages/ContractServiceProfile.jsx`; test - `tests/personalInfoMaidenName.test.mjs`.
- **Summary:** in both profile edit forms the maiden fields now follow `last_name` in the personal fields list, and the view-mode Maiden Name row sits directly below Full Name instead of Civil Status. The Married + Female condition and stored values are unchanged; visibility, validation and save payloads are untouched.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 419/419 (assertion updated); `npm run build` succeeds.

## 2026-11-19 - Residential Address added to COS/JO add form and profile

- **Module:** frontend - `src/components/ContractServiceAddForm.jsx`, `src/utils/contractValidation.js`, `src/pages/ContractServiceProfile.jsx`; backend - `controllers/employeeController.js`, `middleware/validators.js`; test - `tests/cosResidentialAddress.test.mjs`.
- **Summary:** COS/JO add form now collects `residential_address` (uppercase on input, optional, max 255) and sends it as `residentialAddress` on create — the existing `createEmployee` path already writes it to `contact_information.address`. The COS/JO profile contact card shows the value, edits it through the shared `PersonalInfoForm` textarea, includes it in dirty-check/draft/save, and sends it through the partial contract PUT. `contractQuery` selects `ci.address AS residential_address`, the PUT writes `address` when the key is present, and `updateContractEmployeeRules` validates it with the shared address rule. No schema change — the column already exists.
- **Database changes:** none. **Breaking changes:** none — the new key is optional and omitted keys leave stored addresses untouched.
- **Checks:** frontend `npm test` 419/419 + `npm run build`; backend `node tests/contractProfileSave.test.js` 12/12 and `node tests/tinCivilStatusValidation.test.js` 38/38.

## 2026-11-19 - Profile Residential Address input now uppercases

- **Module:** frontend - `src/utils/nameFormat.js`; test - `tests/employeeUppercase.test.mjs`.
- **Summary:** `UPPER_TEXT_FIELDS` listed only the camelCase `residentialAddress` key used by Add forms. Profile edit forms (`PersonalInfoForm` on both profile pages) and profile save payloads use snake_case `residential_address`, so input and saves kept the typed case while Eligibility/Birthplace worked. Added the snake_case key so input, draft restore and save payloads all uppercase; enum, email, phone and TIN fields are untouched.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 416/416 (1 new test); `npm run build` succeeds.

## 2026-11-19 - Employee multiline fields grow and shrink with content

- **Module:** frontend - `src/components/AutoGrowTextarea.jsx`, `src/styles/components/AutoGrowTextarea.css`, `src/styles/components/EditableRow.css`; test - `tests/autoGrowTextarea.test.mjs`.
- **Summary:** the shared `AutoGrowTextarea` now resets its height before measuring `scrollHeight` and has no height cap or internal scroll, so Eligibility/Address editors expand while typing and collapse when text is removed. Added component CSS with `resize: none`, `white-space: pre-wrap`, `overflow-wrap: anywhere`, `word-break: normal` and `box-sizing: border-box`; aligned the editable-row textarea wrapping rules. Used by both profile edit forms via `PersonalInfoForm` and the EmployeeProfile eligibility editor. No validation, payload or layout changes.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 415/415 (4 new tests); `npm run build` succeeds.

## 2026-11-19 - Progressive Security Passcode lockout with server-enforced escalation

- **Module:** backend - `utils/passcodeLockout.js`, `routes/securityPasscodeRoutes.js`, `utils/passcodeGuard.js`, `middleware/requirePasscode.js`, `scripts/resetPasscodeLockout.js`, `migrations/migrate_passcode_progressive_lockout.js` (new), `tests/passcode*.test.js`, `tests/purgePasscodeGuard.test.js`, `tests/historyPurgeGuard.test.js`, `tests/helpers/fakePasscodeDb.js` (new); frontend - `src/utils/securityPasscode.js`, `src/api/securityPasscodeApi.js`, `src/context/SecurityPasscodeContext.jsx`, `src/components/SecurityPasscodeScreen.jsx`, `src/styles/components/SecurityPasscode.css`, `tests/securityPasscodeProgressive.test.mjs` (new); docs - `DATABASE_GUIDE.md`, `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `SECURITY_RULES.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Summary:** replaced the single 20-attempt/15-minute passcode lock with five consecutive wrong attempts followed by escalating server-side lockouts of 30 s, 1 m, 5 m, 15 m and 30 m (max). Escalation level and last duration persist on the user row; expiry clears only the attempt count, while a successful unlock, passcode change/reset or registration clears everything. A locked account is rejected before bcrypt comparison on verify, change and destructive-action guards, returning 423 with `lockedUntil`, `remainingSeconds`, attempt counts, level and duration. Failure accounting is one conditional UPDATE using a derived-table snapshot of the old row, so parallel guesses cannot lose increments or corrupt the duration through MySQL's left-to-right SET evaluation. The unlock screen shows remaining attempts, a disabled countdown during lockout, and re-checks the server when the timer expires. Failed unlocks, successful unlocks and lockout start/expiry are audited with level and duration; passcode values are never logged. Passcode rate-limiter responses (verify/change/reset, history purge and employee record-write routes) now report the actual seconds/minutes until their request-rate window resets and say "request limit, not a lockout" instead of claiming a fixed 15-minute lockout; the 423 lockout body remains the source of the lockout countdown. The verify cap was raised from 20 to 60 requests / 15 min so the request cap no longer fires before five wrong attempts can return attempt counts — with the old cap, the unlock screen never received `remainingAttempts` and the attempts hint did not appear. The unlock screen's shared alert is now the only place a PIN verification error is rendered (the PIN input no longer duplicates it inline).
- **Database changes:** additive, idempotent `migrate_passcode_progressive_lockout.js` adds `users.security_passcode_lock_level` (TINYINT NOT NULL DEFAULT 0) and `users.security_passcode_last_lock_duration_seconds` (SMALLINT UNSIGNED NULL), already applied to the working DB (second run skipped both). **Breaking changes:** the old 20-attempt/15-minute lockout constant is gone; clients reading lockout responses get new level/duration fields.
- **Checks:** all 9 passcode backend suites pass, all 49 backend test files pass on re-run, frontend full suite 421/421, build OK, `node --check` clean, derived SQL re-verified against a throwaway MySQL table (5 concurrent rounds). ESLint currently reports 72 pre-existing errors across unrelated files (plus 3 in touched files from existing effects/exports); not introduced by this change. No browser end-to-end run.

## 2026-11-19 - Hardened account password-change OTP with single-use authorization

- **Module:** backend - `routes/accountRoutes.js`, `migrations/migrate_password_change_otp_auth.js` (new), `utils/mailer.js`, `tests/passwordChangeOtp.test.js`; frontend - `src/api/accountApi.js`, `src/components/AccountSecurity.jsx`, `tests/accountPasswordOtp.test.mjs`; docs - `BACKEND_GUIDE.md`, `SECURITY_RULES.md`, `FRONTEND_GUIDE.md`, `DATABASE_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Summary:** a security audit found the original OTP flow used plain sha256 of a 6-digit code, a 10-minute expiry, in-memory-only generation limits, and no authorization state after verification (the final change merely re-sent the same OTP). It now generates the code with `crypto.randomInt` and stores only an HMAC-SHA256 verifier keyed by the mandatory `SESSION_SECRET`; expiry is 5 minutes server-side. One conditional UPDATE enforces a 60-second resend cooldown, a DB-backed 5-requests/hour budget and invalidation of the previous code, so refreshes and extra sessions cannot bypass them; five wrong codes set a 15-minute DB lock. `POST /verify-password-otp` now consumes the code and returns a 32-byte hex `authToken` stored as a session-bound HMAC with a 5-minute expiry; `POST /change-password` takes `{ currentPassword, authToken, newPassword }`, checks that verifier under `FOR UPDATE`, consumes it in the transaction that writes the new bcrypt hash, then revokes other sessions. The frontend keeps the token in a ref and restarts at the password proof on Back or token expiry. No OTP value is logged or returned; mail failure clears the code. The Security Passcode stays separate.
- **Database changes:** additive, idempotent `migrate_password_change_otp_auth.js` (already run on the working DB) adds `password_change_auth_hash`, `password_change_auth_expires_at`, `password_change_otp_locked_until`, `password_change_otp_request_count`, `password_change_otp_request_window_start`. **Breaking changes:** `change-password` now requires `authToken` instead of `otp`; clients must call verify first.
- **Checks:** backend OTP 15/15, session-revocation 5/5, frontend targeted 5/5 and full suite 416/416, build OK, ESLint clean on changed JS/JSX, `node --check` clean, doc check OK. No browser or live SMTP end-to-end run.

## 2026-11-19 - Change Password modal split into a real two-step OTP flow

- **Module:** backend - `routes/accountRoutes.js`; frontend - `src/components/AccountSecurity.jsx`, `src/api/accountApi.js`, `src/styles/pages/Settings.css`; tests - `backend/tests/passwordChangeOtp.test.js`, `frontend/tests/accountPasswordOtp.test.mjs`; docs - `BACKEND_GUIDE.md`, `SECURITY_RULES.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Summary:** the previous dialog mounted the OTP input and the new/confirm password fields together after the current-password check, so the "verification" step was only a visual gate. It now renders three distinct JSX states: current-password proof, Step 1 of 2 (masked registered email, six individual numeric boxes with auto-advance / paste / backspace, resend countdown, Verify & Continue, Cancel), and Step 2 of 2 (New / Confirm with toggles, strength and checklist, Back / Cancel / Update Password). Nothing is hidden with CSS. New `POST /api/account/verify-password-otp` checks the code server-side without consuming it, so Step 2 cannot be reached on client state alone; "Back" re-verifies and restarts the flow if the code expired or was invalidated. `checkPasswordOtp()` is now shared by verify and the final change, so expiry and the 5-attempt cap are identical; the final `change-password` still re-checks current password + OTP in its transaction and consumes the code. The passcode `PinInput` was deliberately not reused — it carries passcode-specific lock/reveal UI and CSS.
- **Database changes:** none (reuses `users.password_change_otp_*`). **Breaking changes:** none beyond the already-required `otp` field on `change-password`; the verify endpoint is additive.
- **Checks:** `node tests/passwordChangeOtp.test.js` 10/10 and `node tests/sessionRevocation.test.js` 5/5; frontend targeted test 5/5, `npm test` 416/416 and `npm run build` pass (pre-existing CSS minify warning), ESLint clean on changed JS/JSX, `node --check` clean. No browser or live SMTP end-to-end run.

## 2026-11-19 - Account password change now requires an email OTP second factor

- **Module:** backend - `routes/accountRoutes.js`, `middleware/auth.js`, `utils/mailer.js`, `migrations/migrate_password_change_otp.js` (new); frontend - `src/components/AccountSecurity.jsx`, `src/api/accountApi.js`, `src/styles/pages/Settings.css`; tests - `backend/tests/passwordChangeOtp.test.js` (new), `frontend/tests/accountPasswordOtp.test.mjs` (new); docs - `BACKEND_GUIDE.md`, `SECURITY_RULES.md`, `DATABASE_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Summary:** the in-app Change Password flow previously required only a valid session plus the current password, so a stolen session could rotate the root credential. It is now two server-enforced steps: `POST /api/account/request-password-otp` re-checks the current password, requires a verified email, and mails a 6-digit code to the address on the user's own row; `POST /api/account/change-password` now takes `{ currentPassword, otp, newPassword }` and checks the OTP hash inside the same transaction that writes the new bcrypt hash, then consumes it. Codes are sha256-hashed in four new dedicated `users.password_change_otp_*` columns (10-minute expiry, 5 wrong-attempt cap, 60-second resend cooldown), with per-user rate limits on both endpoints. Registration PIN/reset-token columns are untouched, and the Security Passcode is not used as this MFA factor. Existing session revocation (`exceptSessionId`) is unchanged. The dialog now shows only Current Password first, then OTP + New + Confirm, with a client-side resend countdown; the backend remains the authority.
- **Database changes:** additive migration `backend/migrations/migrate_password_change_otp.js` (already run on the working DB; idempotent via `information_schema`). **Breaking changes:** `POST /api/account/change-password` now requires `otp` and callers must first obtain a code via the new endpoint; old clients will get 400.
- **Checks:** `node tests/passwordChangeOtp.test.js` 7/7 and `node tests/sessionRevocation.test.js` 5/5; frontend `npm test` 414/414 (3 new source tests), `npm run build` succeeds (pre-existing CSS minify warning and chunk-size notice), ESLint clean on the changed JS/JSX, `node --check` clean on the changed backend files. No browser run of the email/code UX and no live SMTP delivery check.

## 2026-11-19 - Change Passcode PIN row layout fixed inside the modal

- **Module:** frontend - `src/styles/components/SecurityPasscode.css`; test - `tests/changePasscodeModal.test.mjs`; docs - `PROJECT_KNOWLEDGE.md`.
- **Summary:** fixed the verification step's visual bugs without touching the flow. `PinInput`'s lock/eye are absolutely positioned but its `.pin-input-group` was not positioned, so they anchored to the modal and the lock floated beside the label; the row now has a positioning context in the modal scope, the decorative lock is hidden there, and the eye is an in-flow trailing flex item that no longer covers the last box. Six fixed-44px `pin-box` inputs could not shrink (inputs' default min-content width) and overflowed narrow modals; they now flex with `min-width: 0`, `max-width: 44px`, and clamped gap/size. The modal is explicitly `border-box` with `min-width: 0` on form children, and the heading/description get spacing and safe wrapping. No auth or visual-design changes.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** frontend `npm test` 411/411 (9 source tests), `npm run build` succeeds, ESLint clean. No browser run at desktop/tablet/mobile widths — sizing is flex/clamp based and pinned by CSS source assertions.

## 2026-11-19 - Change Passcode verifies the current value in its own step

- **Module:** frontend - `src/components/ChangePasscodeModal.jsx`, `src/styles/components/SecurityPasscode.css`; test - `tests/changePasscodeModal.test.mjs`; docs - `FRONTEND_GUIDE.md`, `SECURITY_RULES.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** the modal is now four consecutive screens — choose lock type → verify current passcode → set new passcode → success. Verification uses the existing `verifyPasscode` endpoint with the current type's input (segmented `PinInput` or password field), shows inline incorrect/lockout feedback, and gates mounting of New/Confirm. Back returns to verification without discarding the selected type; the verified plaintext lives in a ref (not React state) and is cleared on back/cancel/save, while the final PUT still re-verifies it server-side. Added an in-modal success confirmation with Done. No backend changes.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** frontend `npm test` 410/410 (8 source tests), `npm run build` succeeds, ESLint clean on both changed JSX files.

## 2026-11-19 - One Change Passcode workflow replaces the Lock Type section

- **Module:** frontend - `src/pages/SettingsSecurity.jsx`, `src/components/ChangePasscodeModal.jsx` (new), `src/styles/components/SecurityPasscode.css`; test - `tests/changePasscodeModal.test.mjs` (new); docs - `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** the Application Protection card now shows registration status and the active lock type plus a single **Change Passcode** action. The permanently visible Lock Type radios, Save Lock Type button, inline change form, and their separate drafts/state are gone. The new portalled modal asks for the type first (active one preselected and badged), then verifies the current passcode using the **saved** type while validating New/Confirm and the checklist against the chosen type. A single `changePasscode(current, next, selectedType)` call persists hash and type together; cancel, Escape, overlay click, and failed saves leave settings untouched, and success closes the dialog and shows a status message. Reuses the existing context, validation utils, API endpoint, `PinInput`, `SecurityPasscodeField`, and ConfirmDialog styling; responsive down to mobile widths.
- **Database changes:** none. **Breaking changes:** none (UI-only; no endpoint or stored-format change).
- **Checks:** frontend `npm test` 408/408 (5 new source tests; the superseded `lockTypeChange.test.mjs` was removed), `npm run build` succeeds, ESLint clean on both changed JSX files.

## 2026-11-19 - PIN label now points at a real input

- **Module:** frontend - `src/components/PinInput.jsx`; test - `tests/pinInputLabel.test.mjs` (new).
- **Summary:** `PinInput` rendered `<label htmlFor={id}>` while none of its six digit boxes had that `id`, so the label was dangling for autofill and assistive tools. The first digit box now receives `id`, making the label focus it on click. All other labelled inputs (`PasscodeField`, `SecurityPasscodeField`, `SecurityPasscodeScreen`, `DatePicker`) were checked and already matched.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** frontend `npm test` 407/407 (1 new source test), `npm run build` succeeds, ESLint clean on `PinInput.jsx`.

## 2026-11-19 - Fix switching the Application Lock type back and forth

- **Module:** frontend - `src/pages/SettingsSecurity.jsx`; test - `tests/lockTypeChange.test.mjs` (new).
- **Summary:** the "Current Security Passcode" input followed the *pending* type, so switching an alphanumeric passcode to PIN rendered a digits-only 6-box `PinInput` that could not accept the existing alphanumeric value — the Save Lock Type flow was blocked. The current field now follows the saved `passcodeType`; New/Confirm and the checklist still follow `activeType`. Also: a failed type-only save now sets the button's failed state instead of silently doing nothing, Save Lock Type is disabled whenever the handler would early-return, and closing the change form drops the pending type draft. Removed the unused `typeConfirmOpen` state.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** frontend `npm test` 406/406 (4 new source tests), `npm run build` succeeds, ESLint clean on `SettingsSecurity.jsx`.

## 2026-11-19 - COS/JO contract-record edits and deletions require the Application Lock

- **Module:** frontend - `src/pages/ContractServiceProfile.jsx`, `src/components/EditContractRecordModal.jsx`, `src/api/contractApi.js`; backend - `routes/employeeRoutes.js`; tests - `backend/tests/serviceRecordPasscodeGuard.test.js`, `frontend/tests/contractRecordAuthGate.test.mjs` (new).
- **Summary:** the Contract History tab now asks for identity before editing a period, saving the correction, deleting one row or bulk-deleting selected rows — the same `ServiceRecordAuthDialog` used by Service Records adapts to the configured PIN/password method, shows errors and resolves only on a successful verify; cancelling leaves the record untouched. The verified passcode travels in the request body and the server re-verifies it: `PUT/DELETE /employees/contract/:id/service-records/:recordId` mount `requirePasscodeForDestructiveAction` behind the shared 60-requests/15-min per-user limiter (renamed from `serviceRecordPasscodeLimiter` to `recordWritePasscodeLimiter`). The passcode is kept in a ref only until the pending delete finishes and a rejected 401/423 stops a bulk delete instead of burning further attempts. `EditContractRecordModal` (currently unused by any page) got the same gate so the write path stays consistent.
- **Database changes:** none. **Breaking changes:** those two endpoint calls now need `passcode` in the body (400 without it) — non-UI callers must send it.
- **Checks:** backend `serviceRecordPasscodeGuard` route-wiring check passes, `contractServiceRecordDelete` 4/4, `serviceRecordCorrections` 6/6, `contractSeparation` 8/8, `contractRenewal` 6/6, `contractProfileSave` 12/12; frontend `npm test` 402/402; `npm run build` succeeds.

## 2026-11-19 - Service Record edits, voids and separation removal require the Application Lock

- **Module:** frontend - `src/components/ServiceRecordAuthDialog.jsx` (new), `src/hooks/useServiceRecordAuth.js` (new), `src/components/ServiceRecordTable.jsx`, `src/components/AddServiceRecordForm.jsx`, `src/api/employeeApi.js`; backend - `routes/employeeRoutes.js`; tests - `backend/tests/serviceRecordPasscodeGuard.test.js` (new), `frontend/tests/serviceRecordAuthGate.test.mjs` (new), `frontend/tests/serviceRecordEndOfServiceRow.test.mjs`.
- **Summary:** Edit, Save (correction), single Void, bulk Void and end-of-service removal now open one identity dialog before doing anything. It follows the configured lock method — `PinInput` for a 6-digit PIN, `SecurityPasscodeField` for an alphanumeric passcode — shows incorrect/lockout errors, resolves only on a successful `/security-passcode/verify`, and cancelling leaves the record untouched. The verified passcode travels in the request body and the server re-verifies it: `PUT /employees/:id/service-record/:srId`, `POST .../:srId/void` and `DELETE /employees/:id/service-record/separation` mount `requirePasscodeForDestructiveAction` behind a 60-requests/15-min per-user limiter. The passcode is kept in a ref only until the pending request finishes.
- **Database changes:** none. **Breaking changes:** those three endpoint calls now need `passcode` in the body (400 without it) — non-UI callers must send it.
- **Checks:** backend `serviceRecordCorrections` 6/6, `purgePasscodeGuard` 7/7, `serviceRecordPasscodeGuard` passes; frontend `npm test` 399/399; `npm run build` succeeds.
## 2026-11-19 - Employee and COS/JO toolbars and stats render uppercase

- **Module:** frontend - `src/styles/components/EmployeeToolbar.css`, `src/styles/components/ContractServiceToolbar.css`, `src/styles/pages/Employees.css`, `src/styles/pages/ContractofService.css`; test - `tests/toolbarStatsUppercase.test.mjs`.
- **Summary:** scoped `text-transform: uppercase` on both lists' toolbar buttons, active-filter chips, advanced-filter labels/buttons, and every dropdown trigger and option in those toolbars. Both stats rows (including the sort dropdown) are uppercase through a row-level rule. Search inputs and other pages' dropdowns are untouched — no JS, filter values or API behavior changed.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 411/411 (3 new tests); `npm run build` succeeds.

## 2026-11-19 - Date of Birth date fits beside the clear icon

- **Module:** frontend - `src/styles/components/DatePicker.css`; test - `tests/datePickerDateFit.test.mjs`.
- **Summary:** added a scoped `:has(.date-picker-icon[aria-label="Clear date"])` rule that renders the value at 13px with -0.2px letter spacing in fields showing the X icon, so a full uppercase date (e.g. SEPTEMBER 30, 1998) fits the half-width input without clipping. Icon padding, input height/radius, floating label, format and clear behavior are unchanged; other date pickers are untouched. No truncation or `overflow: hidden` added.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 408/408 (2 new tests); `npm run build` succeeds.

## 2026-11-19 - Date of Birth trailing icon becomes a clear button

- **Module:** frontend - `src/components/DatePicker.jsx`, `src/components/Addform.jsx`, `src/components/ContractServiceAddForm.jsx`, `src/components/PersonalInfoForm.jsx`; test - `tests/datePickerIconSwap.test.mjs`.
- **Summary:** added an opt-in `showClearIcon` prop to `DatePicker`. When on and the displayed date is non-empty, the trailing slot renders the existing X clear control instead of the calendar icon; the old side clear button is suppressed so only one icon shows. Clearing reuses `clearDate()` (which emits an empty value to the parent) and the calendar icon returns. Enabled only on the three Date of Birth pickers; all other date pickers keep their current icons. No CSS, popup, formatting, or selection-logic changes.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 406/406 (4 new tests); `npm run build` succeeds.

## 2026-11-19 - Selected date text is explicit pure white

- **Module:** frontend - `src/styles/components/DatePicker.css`; test - `tests/datePickerColors.test.mjs`.
- **Summary:** `.date-picker-roller button.selected` now sets `color: #FFFFFF` instead of the `var(--on-accent)` token, and an explicit `:hover`/`:focus`/`:active` rule keeps it white if a theme adds a competing hover rule. Dimensions and the 13px mobile `font-size` stay on the base `.selected` rule so the state rule cannot override layout. Blue highlight, unselected black text and all picker logic are unchanged.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 402/402 (assertion updated); `npm run build` succeeds.

## 2026-11-19 - Date picker roller colors and hover corrected

- **Module:** frontend - `src/styles/components/DatePicker.css`; test - `tests/datePickerColors.test.mjs`.
- **Summary:** unselected Month/Day/Year roller values now use `var(--text-black)` instead of the gray `--text-secondary`; the `opacity: 0.95` fade and the `:not(.selected):hover` blue recolor were removed. The blue centre highlight, its border radius/dimensions and the selected value's `var(--on-accent)` white text are untouched. No JS or layout changes — scrolling, arrows and buttons are unaffected.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 402/402 (3 new tests); `npm run build` succeeds.

## 2026-11-19 - Date picker text standardized to uppercase

- **Module:** frontend - `src/styles/components/DatePicker.css`; test - `tests/datePickerUppercase.test.mjs`.
- **Summary:** the custom `DatePicker` now renders its selected date, month names and Today/Cancel/Done buttons in uppercase through display-level `text-transform` on `.date-picker-input`, `.date-picker-roller button` and the three action buttons. Stored values stay `YYYY-MM-DD`; parsing, validation and payloads are untouched. Field labels and placeholders keep their own styling.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 399/399 (3 new tests); `npm run build` succeeds.

## 2026-11-19 - Fix COS/JO Back losing the active tab

- **Module:** frontend - `src/pages/ContractServiceProfile.jsx`; test - `tests/cosProfileBackNavigation.test.mjs`.
- **Summary:** Back passed the list-state object as the whole destination state (`{ state: listState }`), but Archive, Trash Bin and the COS list all restore from `location.state.listState`. The nested key was missing, so `restored` was empty and the pages fell back to the default Plantilla tab. Back now passes `{ state: { listState } }`, restoring the COS/JO tab, search, filters and sort on return. Direct links/refresh still use the `?from=`/list fallback. Plantilla navigation is untouched.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 396/396 (1 new regression test); `npm run build` succeeds.

## 2026-11-18 - COS/JO profile Back returns to the originating section

- **Module:** frontend - `src/components/ContractofServiceTable.jsx`, `src/pages/ContractServiceProfile.jsx`, `src/components/ContractServiceProfileHeader.jsx`, `src/pages/ContractofService.jsx`, `src/pages/Archive.jsx`, `src/pages/TrashBin.jsx`; test - `tests/cosProfileBackNavigation.test.mjs`.
- **Summary:** the COS table now puts `returnTo` (`/archive`, `/trash-bin`, or `/contract-of-service` plus the live query string) and the list's `listState` into navigation state when opening a profile. The profile reads `location.state.returnTo` (validated against known routes), falls back to `?from=` and finally `/contract-of-service`, and uses it for the loading, error and main Back buttons; the header label matches the destination. Returning navigates with the saved list state so the originating tab, search, filters and sort are restored. Plantilla navigation is untouched.
- **Database changes:** none. **Breaking changes:** none - direct links/refresh still work via the `?from=`/list fallback.
- **Checks:** `npm test` 395/395 (5 new navigation tests); `npm run build` succeeds.
- **Residual limit:** "Load more" visible count is not persisted (the list's own effect resets it on fetch); it is not part of the carried state.

## 2026-11-18 - Plantilla list column spacing tuned for sex and status

- **Module:** frontend - `src/styles/pages/Employees.css`; test - `tests/employeeTableLayout.test.mjs`.
- **Summary:** active Plantilla list columns were briefly rebalanced (Sex 50→60px, Status 60→74px, Operating Unit 118→108px, Place of Assignment 130→116px) but the width change was reverted in the working tree; the active list is back to 118/130/50/60px for Operating Unit / Place / Sex / Status and the layout test expects those values again. Archive/Trash variants were never changed.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 390/390; `npm run build` succeeds.

## 2026-11-18 - Employee table header labels centered

- **Module:** frontend - `src/styles/components/Sorting.css` (`.employee-th-content`).
- **Summary:** the shared header-label wrapper used by both the Plantilla and COS/JO tables is now a full-width flex box with `justify-content: center`, so `.employee-th-label` sits centered in its column. Sorting, column widths, padding and header styling are unchanged.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 390/390; `npm run build` succeeds.

## 2026-11-18 - Plantilla and COS/JO table data renders uppercase

- **Module:** frontend - `src/styles/pages/Employees.css`, `src/styles/components/ContractServiceTable.css`; test - `tests/employeeTableUppercase.test.mjs`.
- **Summary:** display-level `text-transform: uppercase` now applies to every employee data cell in both tables (names, item numbers, positions, units, assignments, sex, status/contract badges, dates), so legacy mixed-case rows match newly added/edited ones. Selection cells, action cells, sort headers, empty states and the "Not specified" placeholder opt out. Sorting, searching, filtering, pagination and selection are untouched because the underlying strings are unchanged; badge colors and table layout are unchanged.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 390/390 (3 new table tests); `npm run build` succeeds.

## 2026-11-18 - Profile info labels and values are black on both profile pages

- **Module:** frontend - `src/styles/global.css`, `src/styles/components/InfoRow.css`; test - `tests/profileInfoTextColor.test.mjs`.
- **Summary:** added a semantic `--text-black: #000000` token to the global TEXT palette and applied it to `.info-label` and `.info-value` scoped to `.employee-profile`, so the Plantilla and COS/JO profile info cards render labels and data values in pure black. Existing font sizes, weights, uppercase display, placeholders and email opt-outs are unchanged; other pages using InfoRow are untouched.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 387/387; `npm run build` succeeds.

## 2026-11-18 - Employee and COS/JO information standardized to uppercase

- **Module:** frontend - `src/utils/nameFormat.js`, `src/components/Addform.jsx`, `src/components/ContractServiceAddForm.jsx`, `src/components/PersonalInfoForm.jsx`, `src/components/SexRadio.jsx`, `src/pages/EmployeeProfile.jsx`, `src/pages/ContractServiceProfile.jsx`, `src/styles/components/InfoRow.css`, `src/styles/pages/EmployeeProfile.css`; test - `tests/employeeUppercase.test.mjs`.
- **Summary:** free-text employee data (names, birthplace, eligibility, position, residential address) is uppercased in Add/Edit input handlers, draft restore and save payloads through `upperTextValue`/`upperTextFields`. Dropdown labels (civil status, citizenship, sex, employment status, plantilla items) display uppercase via `upperOptions`; option **values** and enum selections (`Female`/`Married`/`Filipino`, `Job Order`/`Contract of Service`) stay canonical so backend validation and IDs are untouched. Profile cards and header data lines render uppercase through scoped CSS on `.employee-profile .info-value` and the two header modifiers; "Not specified" placeholders and email values opt out. No migration — mixed-case stored rows render uppercase.
- **Database changes:** none. **Breaking changes:** none - enum values sent to the API keep their original casing.
- **Checks:** `npm test` 386/386 (7 new uppercase tests); `npm run build` succeeds.

## 2026-11-18 - Last Name badge and underline are blue on both profile headers

- **Module:** frontend - `src/components/ProfileHeader.jsx`, `src/components/ContractServiceProfileHeader.jsx`, `src/styles/pages/EmployeeProfile.css`; test - `tests/profileNameUnderline.test.mjs`.
- **Summary:** the Last Name badge, its dot and its underline now use new `--blue` modifiers (`#3b82f6`) on both the Plantilla and COS/JO profile headers. First/Middle Name badges, underlines, sizes and spacing unchanged.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 379/379; `npm run build` succeeds.

## 2026-11-18 - COS/JO profile name groups get the same centered alignment

- **Module:** frontend - `src/components/ContractServiceProfileHeader.jsx`, `src/styles/pages/EmployeeProfile.css`; test - `tests/profileNameUnderline.test.mjs`.
- **Summary:** the COS/JO header root now carries `profile-header-card--contract`, and scoped rules mirror the Plantilla fix: name fills its group (border-bottom underline), text centers on the underline, badge keeps natural width and centers underneath. Plantilla rules are unchanged; COS/JO badge font size stays at the existing 10px. No layout, avatar, button or tab changes.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 377/377 (5 underline/alignment tests); `npm run build` succeeds.

## 2026-11-18 - Plantilla profile name badge font set to 9px

- **Module:** frontend - `src/styles/pages/EmployeeProfile.css` (scoped `.profile-header-card--employee .profile-name-badge`).
- **Summary:** the First/Middle/Last Name badges on the Employee Profile Header now use `font-size: 9px`. Scoped through the existing Plantilla modifier class, so the COS/JO header badge stays at 10px; no other badge styling changed.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 376/376; `npm run build` succeeds.

## 2026-11-18 - Plantilla name text and badges centered within each name group

- **Module:** frontend - `src/styles/pages/EmployeeProfile.css`; test - `tests/profileNameUnderline.test.mjs`.
- **Summary:** refined the scoped Plantilla header rules: the name element still fills the group so its `border-bottom` spans the badge-width underline, but `text-align: center` centers short names on that underline and `align-self: center` on the badge stops it stretching (the Last Name badge no longer grows with the group). Badge padding, radius, font and colors are unchanged; COS/JO header untouched.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 376/376 (3 underline/centering tests); `npm run build` succeeds.

## 2026-11-18 - Plantilla header name underline now matches badge width

- **Module:** frontend - `src/components/ProfileHeader.jsx`, `src/styles/pages/EmployeeProfile.css`; test - `tests/profileNameUnderline.test.mjs`.
- **Summary:** the name underline is a `border-bottom` on the name element, so with `align-items: flex-start` it only covered the text and looked short next to the badge below. The Plantilla header root now carries `profile-header-card--employee`, and a scoped rule sets `align-items: stretch` on `.profile-name-group` so the name element and badge fill the same group width — the badge is the width reference and the underline reaches it for short names. Generic group styles are unchanged, so the COS/JO header is untouched. No font, color, spacing, avatar, button or layout changes.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm test` 375/375 (2 new underline tests); `npm run build` succeeds. `npm run lint` still has 69 pre-existing errors in unrelated files.

## 2026-11-18 - Employee names uppercase in forms and profile pages

- **Module:** frontend - `src/utils/nameFormat.js` (new), `src/components/Addform.jsx`, `src/components/ContractServiceAddForm.jsx`, `src/components/PersonalInfoForm.jsx`, `src/pages/EmployeeProfile.jsx`, `src/pages/ContractServiceProfile.jsx`; test - `tests/nameFormat.test.mjs`.
- **Summary:** name inputs now convert to uppercase as the user types (Plantilla + COS/JO Add forms, both profile edit forms). Saved drafts are uppercased on restore, and both profile save paths uppercase every name key in the payload so an untouched legacy name cannot be re-stored mixed-case. Profile display derives full name, header name parts and maiden name through the same helper, so lowercase DB values render uppercase without a migration. Non-name fields (email, address, position, eligibility, ...) pass through unchanged. No extension-name field exists in the schema, so none was added.
- **Database changes:** none (UI-level only; no migration, no bulk update to existing rows). **Breaking changes:** none - stored values were already case-insensitive for search/sort; new saves write uppercase.
- **Checks:** `npm test` 373/373 (includes 3 new `nameFormat` tests); `npm run build` succeeds. `npm run lint` still reports 69 pre-existing errors in unrelated files; none in the changed files.

## 2026-11-18 - Mandatory retirement now derives the effective date from date of birth

- **Module:** backend - `backend/utils/mandatoryRetirementJob.js` (`EFFECTIVE_DATE_SQL`, `EFFECTIVE_DATE_ISO_SQL`, `NOT_ALREADY_RETIRED_SQL`, `retireOne`); tests - `backend/tests/mandatoryRetirement.test.js`.
- **Summary:** the retirement sweep only archived personnel with an explicitly set `personnel.mandatory_retirement_effective_date`, but nothing in the app ever writes that column (the Dashboard only displays ages and the Settings page only edits job config), so the automation found nobody. The effective date is now `COALESCE(mandatory_retirement_effective_date, date_of_birth + 65 years)` with the confirmed column still winning and being cleared on use; a Feb 29 birth clamps to Feb 28 like MySQL `DATE_ADD`. Because a derived date is never stored, the retirement audit row (`automatically archived due to mandatory retirement`) is now the one-shot marker via `NOT EXISTS` so a restored retiree is not re-archived on the next sweep. Invalid/missing dates of birth are skipped.
- **Database changes:** none (read-only; `date_of_birth` already exists). **Breaking changes:** none - `mandatory_retirement_effective_date` remains an override and is still cleared after use.
- **Checks:** `node tests/mandatoryRetirement.test.js` 13/13 (including the new date-of-birth test and repeated-sweep assertion); `node --check` clean.

## 2026-11-18 - Historical banner credits automatic archive/trash paths

- **Module:** backend - `backend/controllers/recordStateController.js` (`STATE_ACTIONS`, `STATE_ACTOR_WINDOW_SECONDS`, `getEmployeeHistoricalRecord`); test - `backend/tests/historicalRecord.test.js`.
- **Summary:** the archived/trashed profile banner showed "Performed by: Not recorded" for changes the app had in fact logged. The lookup matched exactly two audit actions (`archived employee record`, `moved employee to trash bin`) and took the latest such row, so (a) mandatory-retirement and automatic contract-separation archives, and (b) the legacy `removed employee record` soft delete were never found, and (c) an older trash event could be credited to a newer manual delete. The reader now matches every action that leaves a record in the Archive/Bin and picks the row nearest the record's own `archived_at`/`trashed_at`/`deleted_at` (300-second window, same DB clock); no match still reports "Not recorded" rather than guessing. Records archived before the audit row existed keep their honest "Not recorded".
- **Database changes:** none (read-only). **Breaking changes:** none - `state_actor`/`state_actor_at` keep their shape and may now name the automatic actor (`System (automatic)`).
- **Checks:** live run against the configured DB: trashed 4021 → the operator and matching timestamp, legacy-deleted 3898 → `demo demo` at 2026-11-16 (previously the stale 2026-11-10 name), archived 3896/3669 (no audit rows) → null; `node tests/historicalRecord.test.js` 8/8 including the new automatic-path test.

## 2026-11-18 - Trash Bin lists actually show trashed records again

- **Module:** backend - `backend/controllers/recordStateController.js` (`trashedStateClause`, `employeeStateListQuery`, `employeeStateCount`, `contractStateListQuery`, `contractStateCount`, `STATE_LIST_SORT`, `TRASHED_WHERE`); test - `backend/tests/trashListState.test.js`; docs - `PROJECT_KNOWLEDGE.md`.
- **Summary:** nothing trashed appeared in the Trash Bin. Every trash action sets **both** `trashed_at` and `deleted_at` (`trashed_at = NOW(), deleted_at = COALESCE(deleted_at, NOW())`, single and bulk), but the four bin list/count queries required `trashed_at IS NOT NULL AND deleted_at IS NULL` — a predicate no trashed row can satisfy, so the bin reported 0 rows (confirmed against the configured DB: 3 trashed employees, 10 trashed contracts, `total: 0`). The lists now use the same trashed-state rule as the trash writes, the restore guard and `TRASHED_WHERE`: `(trashed_at IS NOT NULL OR deleted_at IS NOT NULL) AND archived_at IS NULL` (the OR keeps legacy rows that only carry the old `deleted_at` soft-delete marker visible). The default order and the `trashed_at` sort key use `COALESCE(trashed_at, deleted_at)`, since legacy rows have no `trashed_at`.
- **Database changes:** none (read-only). **Breaking changes:** none — the archive lists keep their `deleted_at IS NULL` predicate, folded into their own state clause.
- **Checks:** the four state handlers run against the configured DB return employees `total: 3` (previously 0) and contracts `total: 10` (previously 0) with the archive lists unchanged (0 employees / 2 contracts); `node tests/trashListState.test.js` 2/2 (new); `node tests/purgeTrashSelected.test.js` 4/4, `node tests/historicalRecord.test.js` 7/7, `node tests/pagination.test.js` 10/10.

## 2026-11-17 - Archive and Trash Bin lists load one page at a time

- **Module:** backend - `backend/controllers/recordStateController.js` (`stateSearchClause`, `STATE_LIST_SORT`, `stateOrderBy`, `employeeStateListQuery`, `employeeStateCount`, `contractStateListQuery`, `contractStateCount`, the four state handlers); frontend - `frontend/src/api/recordStateApi.js`, `frontend/src/api/contractApi.js` (`q`/`sort`/`dir` in `listParams`), `frontend/src/pages/Archive.jsx`, `frontend/src/pages/TrashBin.jsx`; docs - `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** the four state lists were already paged on the server, but the pages asked for the default 100 rows, ignored `total`, and then searched and sorted those rows in the browser — so any archived/trashed record beyond the first page was invisible to the search box, and the header/tab counts stopped at 100. `GET /employees/state/{archived,trash}` and `/employees/state/contracts/{archived,trash}` now also accept `?q=` and `?sort=&dir=`: `stateSearchClause()` searches the whole state (name, `Last, First`, plantilla item number, position title, and — archive only — employment status; contracts by name), and `stateOrderBy()` resolves `sort` through a column whitelist (`full_name`, `plantilla_item_no`, `position_title`, `operating_unit_name`, `place_name`, `plantilla_status`, `employment_status_name`, `engagement_date`, `separation_date`, `archived_at`, `trashed_at`) always closed by `p.personnel_id` so OFFSET pages cannot overlap. `total` is counted with the same scope and search. The Archive and Trash Bin pages now fetch 50 rows at a time, debounce the search 300 ms, send the sort, render the response unchanged, drive counts from the server totals, and page through with the tables' existing "Load more".
- **Database changes:** none (read-only). **Breaking changes:** none — omitting `q`/`sort` returns the previous `archived_at`/`trashed_at` DESC order, still as `{ total, limit, offset, data }` and still unwrapped by the API layer.
- **Checks:** controller calls against the configured DB for all four lists: every whitelisted sort key in both directions with no ordering violations (the dev database holds 2 archived contracts and empty employee archive/trash, so the employee paths were verified for statement validity and default/junk-key behaviour rather than row order); `sort=bogus` fell back to the default order; `q` matched a known archived contract (`total` 1) and an impossible term returned 0; a `%` term matched nothing, confirming the escape; consecutive `limit=1` pages returned different rows with a stable `total`. `npx eslint` on the four frontend files is clean and `vite build` passes.

## 2026-11-17 - Employees sorting runs in the database

- **Module:** backend - `backend/controllers/employeeController.js` (`EMPLOYEE_SORT_COLUMNS`, `employeeSortClause`, `getAllEmployees`); frontend - `frontend/src/api/employeeApi.js` (`sort`/`dir`), `frontend/src/pages/Employees.jsx` (`listSort`, `listSortKey`); docs - `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** the paginated list still sorted the downloaded rows, so a column sort (and the Filters panel's "Date Added" newest/oldest) only reordered the current page. `GET /employees` now takes `sort`/`dir`, resolved through a whitelist of column expressions (first/last name, plantilla item number, position title, operating unit, place of assignment, sex, employment status, newest, oldest) and always terminated with `p.last_name, p.first_name, p.personnel_id` so OFFSET pages cannot overlap on ties. The page derives `sort`/`dir` from the existing `sortConfig` or `newest`/`oldest` (which keep precedence), sends them with the search and filters, re-queries silently when they change, passes them to "Load more", and no longer sorts in the browser.
- **Database changes:** none (read-only). **Breaking changes:** none — no `sort` produces the previous default order.
- **Checks:** one-off controller run against the configured DB ordered by every whitelisted key in both directions with 0 ordering violations against the same comparator the client used (plantilla item number matches the rendered string order); two consecutive 20-row pages matched the corresponding slice of the full ordering and shared no rows for every key; `newest`/`oldest` returned personnel ids strictly descending/ascending; an unknown `sort` fell back to the default order exactly. `node tests/dashboardPopulation.test.js` 5/5, `npx eslint` on the two frontend files reports only the 2 pre-existing `set-state-in-effect` errors, `vite build` passes.

## 2026-11-17 - Employees filters run in the database too

- **Module:** backend - `backend/controllers/employeeController.js` (`employeeFilterClause`, `employeeFilterJoins`, `DATE_ADDED_BUCKET_SQL`, `getAllEmployees`); frontend - `frontend/src/api/employeeApi.js` (`filters`), `frontend/src/pages/Employees.jsx`; docs - `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** the search fix left the Filters panel filtering only the downloaded rows, so a facet like `Permanent` was applied to the first 100 employees while the header counted the whole population. `GET /employees` now accepts `operatingUnit`, `status`, `placeOfAssignment`, `sex`, `suspension`, `serviceRecord` and `dateAdded` (comma-joined or repeated lists), AND-combined across facets and OR-combined within one, applied to the page query and the COUNT. Suspension mirrors the client rule (suspension-ish current status or a non-removed `personnel_suspension` row covering today), service record uses the current-record join, and date buckets use Monday-start `YEARWEEK`/`DATE_FORMAT` windows over the origin appointment. The page keeps one query effect that re-fetches silently on a search or filter change, sends the same values on "Load more", and no longer filters in the browser; `newest`/`oldest` stay ordering-only. All values are bound parameters, unique/length-capped, and unknown values are ignored.
- **Database changes:** none (read-only). **Breaking changes:** none — no facets and no `q` produce the previous query.
- **Checks:** one-off controller run against the configured DB verified every facet (0 rows violating their own predicate: operating unit 82, status 118, place 7, sex 73, service record 125/10, date buckets 11 this-year / 8 last-year), combined `q`+filter, stable totals across offsets, multi-value `sex=Male,Female` = 134, and junk values (`suspension=nonsense`, `dateAdded=newest`, blank strings) falling back to the unfiltered 135. `suspension=suspended` returned 0 rows — `personnel_suspension` is empty in this DB, so that branch is unproven with real rows. `node tests/dashboardPopulation.test.js` 5/5. `npx eslint src/pages/Employees.jsx src/api/employeeApi.js`: only the 2 pre-existing `set-state-in-effect` errors; `vite build` passes.

## 2026-11-17 - Employees search reaches the whole table, not just loaded rows

- **Module:** backend - `backend/controllers/employeeController.js` (`employeeSearchClause`, `getAllEmployees`); frontend - `frontend/src/api/employeeApi.js` (`getAllEmployees`), `frontend/src/pages/Employees.jsx`; docs - `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The toolbar search filtered only the employees already downloaded (the first 100), so anyone beyond that page was unfindable even though the header counted 136. `GET /employees` now takes `?q=` and matches it in SQL against the full name, the `Last, First Middle` form and the plantilla item number, applying the same predicate to the `total` count so "Load more" pages through the matches. The page debounces typing (300 ms) into that parameter, refetches silently (no loader flash) and no longer re-filters by the term locally; the other Filters-panel options remain client-side. `%`/`_` in a term are escaped, the term is capped at 100 chars, and the stat chips stay population-wide by design.
- **Database changes:** none (read-only queries). **Breaking changes:** none — `q` is additive and an empty/absent term produces exactly the previous query.
- **Checks:** `node tests/dashboardPopulation.test.js` 5/5 against the configured DB; a one-off controller run against the same DB confirmed a real employee at row 121 of the ordering is absent from the first 100 rows yet returned by a last-name search, plantilla item-number search matches, a no-match term returns `total: 0`, and `q=%` matches nothing (wildcards are literal). `npx eslint src/pages/Employees.jsx src/api/employeeApi.js`: no new findings (the 2 `set-state-in-effect` errors are pre-existing on untouched `setVisibleCount` effects).

## 2026-11-17 - Lock screen shows whose session is locked

- **Module:** frontend - `frontend/src/components/SecurityPasscodeScreen.jsx` (`AccountIdentity`), `frontend/src/styles/components/SecurityPasscode.css`.
- **Summary:** The unlock card carried only the DOTr seal and a heading, leaving a wide empty panel. A profile chip now sits under the header: avatar (account photo, initials fallback), display name and role (email when the role label is empty), plus a small lock badge on the avatar. The same chip appears on the first-login setup card and its "Security Passcode Created" confirmation, because a passcode belongs to one account and a shared workstation makes that worth stating. It reads the existing `useAccountDisplay()`/`useAccount()` context, so it needs no request of its own and renders nothing while the account profile is unavailable; the loading/error status screens are unchanged.
- **Database changes:** none. **Breaking changes:** none.
- **Also:** a footed "Sign out" control now sits below "Forgot Passcode?" on the unlock card, for when the wrong person is at a locked workstation. It calls the same `logout()` as the navbar (session ended server-side, that account's local drafts purged), shows a busy state, and returns to the login route (`/`); it is disabled while a passcode check or recovery submit is in flight. The setup/created cards have no sign-out control.
- **Checks:** `npx eslint src/components/SecurityPasscodeScreen.jsx` clean; the cards were rendered in an isolated Vite preview page against the real stylesheets and screenshot-verified.

## 2026-11-17 - Plantilla sex/status chips count the database, not the rendered page

- **Module:** backend - `backend/controllers/employeeController.js` (`getAllEmployees`), `backend/utils/pagination.js`, `backend/tests/dashboardPopulation.test.js`; frontend - `frontend/src/api/employeeApi.js`, `frontend/src/pages/Employees.jsx`.
- **Summary:** The Male/Female/Permanent chips and the header total were derived from the rows in memory, which is the first page only — with more than `limit` employees every chip under-reported. `GET /employees` now also returns `stats: { bySex, byStatus }`, aggregated in SQL over the same official scope as the list (official_employment row, current service record for the status), and the page reads those; the loaded rows remain a fallback if an older backend sends no `stats`. `loadMoreEmployees` refreshes the stats with each page. `parsePagination` no longer throws on a missing `query` object.
- **Database changes:** none (read-only aggregates). **Breaking changes:** none — `stats` is additive on the existing paginated response; `tests/dashboardPopulation.test.js` was updated to the `{ total, limit, offset, data }` shape and now asserts chips survive a `limit=1` page.
- **Checks:** `node tests/dashboardPopulation.test.js` 5/5 against the configured DB (chips = dashboard population counts = 136 official with `limit=1`); `node tests/pagination.test.js` 10/10; `node --check` clean; `npx eslint src/pages/Employees.jsx src/api/employeeApi.js` reports only the 2 pre-existing `set-state-in-effect` errors already present at HEAD.

## 2026-11-17 - Changelog has one entry anchor and a merge policy

- **Module:** docs - `docs/CHANGELOG.md`, `docs/WORKFLOW.md`.
- **Summary:** New entries are only written directly below the file's ENTRY ANCHOR comment, so two branches add at the same line and git reports one conflict here instead of in the middle of the history. The comment states the resolution rule (keep both blocks, newest date first, one blank line between them, never drop a co-worker's entry) and the don'ts (no re-sorting, no rewriting someone else's entry), and [WORKFLOW.md](WORKFLOW.md) §8 points at the anchor.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** doc-only change; header reviewed after editing.

## 2026-11-17 - Fix Trash Bin / Archive crash after state lists were paginated

- **Module:** frontend - `frontend/src/api/recordStateApi.js`, `frontend/src/api/contractApi.js`; docs - `PROJECT_KNOWLEDGE.md`.
- **Summary:** `GET /employees/state/{archived,trash}` and `/employees/state/contracts/{archived,trash}` now return `{ total, limit, offset, data }`, but the API wrappers still returned that object raw, so Trash Bin and Archive called `.filter`/`.map` on a non-array (`TypeError: ...filter is not a function`). The four wrappers now unwrap `data` into the array and attach `total`, matching `getAllEmployees`/`getContractEmployees`, and accept `{ offset, limit }` (default 100, clamped server-side).
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npx eslint src/api/recordStateApi.js src/api/contractApi.js` clean.

## 2026-11-17 - Electron Google auth window: finish on google= status redirects (#40)

- **Module:** desktop - `desktop/main.js` (`maybeFinish`).
- **Summary:** Completion detection now also finishes when a redirect carries a `google=` status query param, so a packaged build whose frontend is served from a custom scheme or loopback origin can still complete Google sign-in even when its origin isn't in the dev allow-list. Combined with the earlier config-driven `doneOrigins`, this covers the detection side; a fully packaged build still needs a registered redirect URI pointing at a reachable frontend origin before release.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --check` clean on `desktop/main.js`.

## 2026-11-17 - Electron Google auth window: config-driven origins + friendly JSON errors (#40/#49)

- **Module:** desktop - `desktop/main.js`.
- **Summary:** The auth window's `doneOrigins` set is now derived from `GOOGLE_REDIRECT_URIS` (plus dev fallbacks and the main-window origin) instead of being hardcoded to `localhost:5173`/`127.0.0.1:5173`. A `did-finish-load` handler now replaces any JSON error body (`{"error":...}`) with a friendly HTML page. Full packaged-build support (config-driven redirect URI + packaged completion detection) remains open (#40).
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --check` clean on `desktop/main.js`.

## 2026-11-17 - Google name-overwrite policy: overwrite only on explicit link (#39)

- **Module:** backend - `backend/middleware/auth.js` (`upsertGoogleLinkForUser` call sites in `/google/callback`).
- **Summary:** Option (a): explicit link still overwrites profile names with Google values (`preferGoogleNames: true`); subsequent Google sign-ins and the concurrent-race fallback now use `preferGoogleNames: false`, so manually edited names are preserved and only empty fields are filled. New Google-created accounts still get Google names via `createUserFromGoogle`.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --check` clean; module require OK; `sessionGuard` 13/13, `appUrl` 20/20.

## 2026-11-17 - Google OAuth minor fixes (#45/#46/#47/#48)

- **Module:** backend - `backend/routes/accountRoutes.js` (confirm-email-change, unlink-google), `backend/utils/googleOAuth.js` (verifyGoogleIdToken); frontend - `frontend/src/api/authApi.js` (logout, getMe).
- **Summary:** Syncs `user_auth_providers.provider_email` on login-email change (#45); unlink error text now points at "Forgot password?" (#46); clears the cached profile on sign-out/401 (#47); logs (not silently skips) a missing nonce claim while keeping mismatch fatal (#48).
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --check` clean on changed backend files; frontend `npm test` 370/370 pass.

## 2026-11-17 - Google OAuth hardening: session regeneration + flow map + race handling (#42/#43/#44)

- **Module:** backend - `backend/middleware/auth.js` (`establishSession`, `/google`, `/google/callback`).
- **Summary:** Regenerates the session before `logIn` on both email and Google login paths (session-fixation hardening, #42). Stores `req.session.googleOAuth` as a state-keyed map (pruned by 10-min TTL, capped to newest 5) instead of a single overwritten record, so concurrent login/link flows no longer clobber each other (#43). Wraps `createUserFromGoogle` in try/catch and re-reads the provider link on `ER_DUP_ENTRY` instead of surfacing a generic failure (#44).
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --check` clean; module require OK; backend `tests/sessionGuard.test.js` 13/13, `tests/appUrl.test.js` 20/20.

## 2026-11-17 - Google OAuth post-auth redirect base from allow-listed redirect URI (#38)

- **Module:** backend - `backend/middleware/auth.js` (`safeFrontendRedirect`, `/google/callback`).
- **Summary:** Google sign-in/callback post-auth redirects now build their base from the allow-listed `saved.redirectUri` origin (`new URL(...).origin`) via a new `baseOverride` on `safeFrontendRedirect`, falling back to the request-origin base / `APP_BASE_URL`. Closes audit finding #38 (post-auth redirect base derived from request headers/Referer).
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --check` clean on the changed module; module require OK; backend `tests/sessionGuard.test.js` 13/13, `tests/appUrl.test.js` 20/20 (auth-adjacent suites). No Google-specific backend tests existed for this path.

## 2026-11-16 - Google Sign-In, linked accounts, and profile picture sync

- **Module:** backend - migrate_google_auth_linked_accounts.js (new), utils/googleOAuth.js, utils/avatar.js, middleware/auth.js, routes/accountRoutes.js, backend package deps, .env.example; frontend - api/authApi.js, api/accountApi.js, pages/LoginPage.jsx, pages/ProfileSetting.jsx, components/Navbar.jsx, components/Sidebar.jsx, context/account.js, styles/pages/login.css, frontend/.env.example; desktop - desktop/main.js, desktop/preload.js; docs - docs/DATABASE_GUIDE.md, docs/CHANGELOG.md.
- **Summary:** Adds Continue with Google alongside existing email/password + email verification. Backend validates Google ID tokens (signature/issuer/audience/expiry/nonce/state) and handles new verified Google user creation, existing-email conflict without auto-merge (prompt to sign in and link), previously linked sign-in, and unverified-email rejection. Account Settings supports authenticated linking/unlinking (password re-auth for unlink, duplicate/cross-account prevention). Profile pictures follow priority custom > Google > initials app-wide; Google picture syncs on subsequent auth without overwriting custom. Electron uses an in-app auth window and reloads the main session on completion.
- **Database changes:** migration migrate_google_auth_linked_accounts.js run (idempotent): creates user_auth_providers, adds users.custom_picture_url/users.google_picture_url, backfills legacy google_id, keeps effective users.picture synced. Breaking changes: none intended.
- **Checks:** migration ran clean; node --check passed for changed backend/desktop JS. End-to-end OAuth requires Google Cloud credentials/redirect URIs/env configuration.

## 2026-11-16 — Consistent scrollbar styling

- **Module:** frontend — `frontend/src/styles/global.css`, scrollbar rules across `frontend/src/styles/**`.
- **Summary:** Set global scrollbar default to the Organizational Unit module style (thin, rounded thumb using `--scrollbar-thumb` / hover, transparent track, Firefox `scrollbar-width`/`scrollbar-color`) and removed inconsistent per-component overrides so scrollable areas inherit it. Preserved intentionally hidden scrollbars for horizontal tab strips/date-picker rollers.
- **Files:** `frontend/src/styles/global.css` and multiple component/page CSS files.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-16 — Dashboard loading skeleton matches Organizational Overview

- **Module:** frontend — `frontend/src/components/DashboardLoader.jsx`, `frontend/src/styles/components/DashboardLoader.css`.
- **Summary:** Replaced the generic dashboard loader with a dashboard-specific skeleton that mirrors the real layout while data loads: loading status, 5 KPI cards with category accents, 4 tab placeholders (Organizational Overview active), and the Organizational Overview main content (unit sidebar/search/list, unit header, 3 summary chips, position-level breakdown table, distribution donut with legend, plantilla items toolbar/table). Reuses existing dashboard/organizational-unit structure and shared skeleton shimmer; responsive behaviour follows existing grids. Loading state and data fetching unchanged.
- **Files:** `frontend/src/components/DashboardLoader.jsx`, `frontend/src/styles/components/DashboardLoader.css`.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `npm run build` passes in `frontend` (pre-existing chunk-size warning). Full frontend tests: 345 pass / 21 fail, pre-existing.
## 2026-11-16 — Optional Birthplace field in Personal Information (Add / Profile / Edit)

- **Module:** backend — `backend/migrations/migrate_personnel_birthplace.js` (new), `backend/controllers/employeeController.js`, `backend/middleware/validators.js`; frontend — `frontend/src/components/Addform.jsx`, `frontend/src/components/ContractServiceAddForm.jsx`, `frontend/src/components/PersonalInfoForm.jsx`, `frontend/src/pages/EmployeeProfile.jsx`, `frontend/src/pages/ContractServiceProfile.jsx`, `frontend/src/utils/validation.js`, `frontend/src/utils/contractValidation.js`; tests: `backend/tests/tinCivilStatusValidation.test.js`, `frontend/tests/birthplaceField.test.mjs`; docs: `DATABASE_GUIDE.md`, `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The optional Birthplace (place of birth) attribute is now fully integrated: nullable `personnel.birthplace` VARCHAR(255) (migration `migrate_personnel_birthplace.js`, run); `POST /employees` + bulk accept it (optional, max 255), both PUT endpoints accept it (official full-save + contract partial), both GET queries return it, `createOneEmployee` persists it. Frontend: the Add Employee form (Plantilla + COS/JO) shows a regular optional `Birthplace` text input immediately after Date of Birth (in the same form row, before TIN on Plantilla / after the DOB block on contract), validated as optional ≤255 chars in both validation utils; the Personal Information card on both profiles gains a Birthplace row directly below Date of Birth — view row renders the saved value (or the shared "Not specified" empty presentation), edit drafts/saves/refresh carry it, and the field list drives the shared `PersonalInfoForm` edit input. Maiden-name logic, female-only gating, scrollable edit container and no-CSS-changes rules are untouched. No backend create-create mapping change was needed (the key is shared camel/snake).
- **Database changes:** `personnel.birthplace VARCHAR(255) NULL` (idempotent migration `migrate_personnel_birthplace.js`, **run** against the configured DB — column now exists). **Breaking changes:** none — additive nullable column; existing rows stay valid.
- **Checks:** migration ran clean; backend `node tests/tinCivilStatusValidation.test.js` 38/38 (birthplace cases added); frontend `node --test tests/birthplaceField.test.mjs` 4/4 + `tests/personalInfoMaidenName.test.mjs` 5/5; backend controllers/validators `node --check` clean; ESLint clean on changed frontend files (only pre-existing dead-code errors in `ContractServiceProfile.jsx`).

## 2026-11-16 — Current Name / Maiden Name switch in Plantilla Add Employee form

- **Module:** backend — `backend/migrations/migrate_personnel_maiden_name_parts.js` (new), `backend/controllers/employeeController.js`, `backend/middleware/validators.js`; frontend — `frontend/src/components/Addform.jsx`, `frontend/src/utils/validation.js`; docs: `DATABASE_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The Plantilla Add Employee form's Full Name section keeps the three current-name inputs always visible, with a small inline `+ Add maiden name (Optional)` / `− Hide maiden name (Optional)` toggle (chevron indicator) appearing only when Civil Status is `Married`. Expanding reveals Maiden First/Middle/Last Name in the same three-column layout; Maiden First Name auto-populates from the current First Name unless manually overridden, while Maiden Middle/Last Name are entered manually. Collapsing and civil-status changes preserve all values. Three nullable columns (`maiden_last_name`, `maiden_first_name`, `maiden_middle_name`) persist the structured maiden name; `maiden_name` is also populated (concatenated) so the existing profile display keeps working. Create + bulk validators accept the three new fields; both GET queries return them. No CSS changes.
- **Database changes:** `personnel.maiden_last_name`, `maiden_first_name`, `maiden_middle_name` (VARCHAR(255) NULL), migration `migrate_personnel_maiden_name_parts.js` (run). **Breaking changes:** none.
- **Checks:** migration ran clean; `node --test tests/personalInfoMaidenName.test.mjs` 5/5; `node tests/tinCivilStatusValidation.test.js` 33/33; `node --check` + ESLint clean on changed files.

## 2026-11-16 — Conditional Maiden Name field in Personal Information

- **Module:** backend — `backend/migrations/migrate_personnel_maiden_name.js` (new), `backend/controllers/employeeController.js`, `backend/middleware/validators.js`; frontend — `frontend/src/components/PersonalInfoForm.jsx`, `frontend/src/pages/EmployeeProfile.jsx`, `frontend/src/pages/ContractServiceProfile.jsx`; docs: `DATABASE_GUIDE.md`, `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The Personal Information card on both profiles gains a Maiden Name row that renders only when Civil Status is `Married` (view row and edit input both), immediately below Civil Status, reusing the existing row/label/input styles with zero CSS changes. The value is stored in the new nullable `personnel.maiden_name` column and is **preserved** when civil status moves away from Married — the visibility condition is rendering-only; `updateEmployee` writes `maiden_name` like the other name columns and the contract partial update whitelists it. Both GET queries return it, `optionalNameRule` validates it, and the audit trail labels changes to it ("Maiden Name").
- **Database changes:** `personnel.maiden_name VARCHAR(255) NULL` (idempotent migration `migrate_personnel_maiden_name.js`, run against the configured DB). **Breaking changes:** none — existing rows keep working; `POST /employees` (Add Form) does not yet collect the field, so new records start with it NULL.
- **Checks:** migration ran clean (idempotent re-run safe); `node --test tests/personalInfoMaidenName.test.mjs tests/personalInfoSaveHover.test.mjs` 4/4; backend controllers/validators `node --check` clean; DB round-trip verified (insert with maiden name → unrelated update that also changed civil status to Single → value retained; test row deleted).

## 2026-11-12 — Forgotten Security Passcode recovery via the account password

- **Module:** backend — `backend/routes/securityPasscodeRoutes.js`, `backend/tests/passcodeReset.test.js` (new); frontend — `frontend/src/api/securityPasscodeApi.js`, `frontend/src/context/SecurityPasscodeContext.jsx`, `frontend/src/components/SecurityPasscodeScreen.jsx`, `frontend/src/styles/components/SecurityPasscode.css`; docs: `SECURITY_RULES.md`, `BACKEND_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The lock screen's "Forgot Passcode?" panel was a placeholder with no endpoint behind it. It is now a working recovery form: the user confirms their **account password** (the credential they signed in with), chooses and confirms a new Security Passcode, and the app verifies that new passcode so it unlocks immediately. No email or reset link — the session already exists and the password is the root credential. `POST /api/account/security-passcode/reset` is session-guarded, limited to 5 requests / 15 min per user, compares the password with bcrypt (flat timing when the hash is missing), applies the shared passcode policy, rejects a passcode equal to the account password, and clears `security_passcode_failed_attempts` / `locked_until` so a locked-out user can recover. The account password is never changed. The unlock card was split into sibling forms (an unlock form plus the recovery form) because nested forms are invalid HTML.
- **Database changes:** none. **Breaking changes:** none — new endpoint; existing clients are unaffected.
- **Checks:** `node tests/passcodeReset.test.js` 6/6; existing `passcodePolicy`, `passcodeLockout` and `passcodeChangeLockout` tests still pass; ESLint clean on the changed frontend screen/API files; `vite build` passes. (`SecurityPasscodeContext.jsx` has a pre-existing `react-refresh/only-export-components` error, confirmed against `HEAD`.)

## 2026-11-12 — Application-lock screen restyled for alphanumeric passcodes

- **Module:** frontend — `frontend/src/components/SecurityPasscodeScreen.jsx`, `frontend/src/styles/components/SecurityPasscode.css`.
- **Summary:** With the passcode now an 8–32 character alphanumeric code, the lock screen's field no longer styles like a PIN. The passcode input uses a monospace stack with wider letter-spacing so `0/O` and `1/l/I` read apart, stays left-aligned, gets a roomier 12px radius, and caps input at 32 characters. The label row gained a live `n/32` counter on the setup field, the requirement list dropped from two columns to one (its labels are sentences now), and a Caps Lock warning appears under any passcode field while the key is on, since the code is case-sensitive. The same input styling applies to the Settings change form because both share `SecurityPasscode.css`.
- **Database changes:** none. **Breaking changes:** none — layout and typography only.
- **Checks:** ESLint clean on `SecurityPasscodeScreen.jsx`, `vite build` passes.

## 2026-11-12 — Change Password dialog uses the shared password policy

- **Module:** frontend — `frontend/src/components/AccountSecurity.jsx`, `frontend/src/utils/passwordRules.js`; docs: `FRONTEND_GUIDE.md`.
- **Summary:** The Settings → Security "Change Password" dialog carried the third copy of the account-password rules (its own `PASSWORD_RULES`, `checkPassword` and strength ladder). It now imports `passwordRules.js` — the same module `Register` and `ResetPassword` use — so all three screens validate identically. A small `passwordRequirementChecks()` helper was added to the module for the dialog's checklist rendering; nothing else changed. The dialog's rule chips now read `123` / `@#$` like registration instead of `0-9` / `@#$%^&*!`.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** ESLint clean on the touched files, `vite build` passes.

## 2026-11-12 — Security Passcode is now an 8-character alphanumeric code

- **Module:** backend — `backend/utils/passcodePolicy.js` (new), `backend/routes/securityPasscodeRoutes.js`, `backend/tests/passcodePolicy.test.js` (new); frontend — `frontend/src/utils/securityPasscode.js`, `frontend/src/components/SecurityPasscodeScreen.jsx`, `frontend/src/pages/SettingsSecurity.jsx`, `frontend/tests/securityPasscode.test.mjs` (new); docs: `SECURITY_RULES.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`.
- **Summary:** The application-lock passcode was a 6–32 character code needing only one letter and one number. It is now a deliberate alphanumeric passcode (not a PIN): 8–32 characters, letters and digits only, at least one of each, no runs of 4+ ascending/descending characters or keyboard rows, no common words, and it may not be the account password (bcrypt-compared server-side on create and change). One server definition (`utils/passcodePolicy.js`) is mirrored for instant feedback by the shared frontend module, so the first-login setup screen, the Settings → Security change form and the API all agree; both screens now show the new checklist ("Letters and numbers only", "Not sequential or a common word"). The old 6-character minimum is gone, and the unreachable repeated-character rule was not carried over (a single repeated character can never contain both a letter and a digit). Validation runs only when a passcode is created or changed — existing bcrypt hashes and the lockout policy are untouched.
- **Database changes:** none. **Breaking changes:** clients creating/changing a passcode must send 8+ alphanumeric characters; passcodes that were valid under the old 6-character rule keep working until changed.
- **Checks:** `node tests/passcodePolicy.test.js` 8/8, `node tests/passcodeLockout.test.js`, `node tests/passcodeChangeLockout.test.js` pass; frontend `node --test tests/securityPasscode.test.mjs tests/securityPasscodeLockout.test.mjs` 7/7; ESLint clean on the changed frontend files; `vite build` passes.

## 2026-11-12 — One password policy for registration and the reset link

- **Module:** frontend — `frontend/src/utils/passwordRules.js` (new), `frontend/tests/passwordRules.test.mjs` (new), `frontend/src/pages/Register.jsx`, `frontend/src/pages/ResetPassword.jsx`, `frontend/src/styles/pages/ResetPassword.css`; docs: `FRONTEND_GUIDE.md`.
- **Summary:** The Set New Password screen (opened from the emailed reset link) validated the new password with its own hardcoded copy of the rules and only ever said so after submit. The policy now lives once in `utils/passwordRules.js` (length ≥ 8, uppercase, lowercase, number, special `@#$%^&*!` — the same five rules the backend enforces in `middleware/auth.js` `PASSWORD_PATTERN`), and both pages use it. Registration keeps its strength meter and requirement checklist; the reset page now shows the identical live strength meter and requirement chips while typing the new password and reuses the same "Please meet all password requirements." message, so the two screens accept and reject exactly the same passwords. `confirmPassword` still shows "Passwords do not match." on both.
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** `node --test tests/passwordRules.test.mjs` 5/5, ESLint clean on the changed source files, `vite build` passes.

## 2026-11-12 — The emailed password-reset link opens for signed-in users too

- **Module:** frontend — `frontend/src/routes/index.jsx`; docs: `FRONTEND_GUIDE.md`.
- **Summary:** `/reset-password` was nested inside `PublicRoute`, which redirects any visitor the backend reports as signed in to `/dashboard`. Opening the reset link on a browser that still had a session (the common case when someone resets their own password) therefore never reached the "Set New Password" form, so the new password could not be set at all. The route is now a top-level public route, reachable both signed out and signed in; the page and `POST /auth/reset-password` are unchanged (the backend already revokes every session of the account on a successful reset).
- **Database changes:** none. **Breaking changes:** none.
- **Checks:** ESLint clean on `frontend/src/routes/index.jsx`, `vite build` passes.

## 2026-11-12 — The Leave Ledger is manual again: no invented monthly credits, and a line can be edited

- **Module:** database + backend + frontend — `backend/migrations/migrate_leave_ledger_audit.js` (new), `backend/scripts/clearLeaveAccruals.js` (new), `backend/utils/leaveLedger.js`, `backend/utils/leaveAccrualJob.js`, `backend/controllers/leaveController.js`, `backend/middleware/validators.js`, `backend/routes/employeeRoutes.js`, `backend/migrations/migrate_leave_ledger.js`, `backend/tests/leaveLedger.test.js`, `frontend/src/components/LeaveEditDrawer.jsx`, `frontend/src/components/LeaveLedgerTable.jsx`, `frontend/src/components/LeaveRecordsTab.jsx`, `frontend/src/components/LeaveChangeHistory.jsx`, `frontend/src/api/leaveApi.js`, `frontend/src/styles/components/LeaveRecords.css`, `backend/.env.example`.
- **Summary:** Two problems were fixed. **First, why the ledger already had data:** every eligible employee's account had been filled with a generated 1.250 monthly credit per leave type for every month since their date hired — 47,558 rows nobody entered. The ledger is a MANUAL record of what actually happened, so the automatic sweep is now **off unless `LEAVE_AUTO_ACCRUAL` is set**; the migration and the startup job no longer create credits, and ledger reads never accrue on their own (accounts are still created automatically — they are structure, not data). The rows the earlier sweep generated were removed from the working DB with the new `scripts/clearLeaveAccruals.js` (dry run by default, `--yes` to delete; it only ever touches `transaction_type = 'ACCRUAL'` and never a manually entered row or an account). **Second, a line could not be corrected:** the only correction path appended a new adjustment row and left the wrong line on screen. `PUT /employees/:id/leave-ledger/:entryId` now edits a manually entered line **in place** — the user fixes the particulars, the date, the reference or the day counts in the `LeaveEditDrawer`, a reason is required, and the values as they were before the edit are preserved in the new `employee_leave_ledger_audit` table (old/new values, reason, actor), so nothing is lost and the entry's change history shows the correction. Monthly accrual rows stay read-only (their period is what makes the accrual idempotent) and are rejected with a clear message.
- **Database changes:** additive idempotent `migrate_leave_ledger_audit.js` creates `employee_leave_ledger_audit` (ledger/personnel indexes, `old_values`/`new_values` JSON, reason, actor, timestamp). **Run on the working DB** — table created, and the 47,558 generated accrual rows deleted (0 manually entered rows existed, 270 accounts kept). **Breaking changes:** `PUT /employees/:id/leave-ledger/:entryId` no longer appends an adjustment row; it edits the line in place and requires `reason`. The client helper was renamed `correctLeaveLedgerEntry` → `editLeaveLedgerEntry`.
- **Checks:** `node tests/leaveLedger.test.js` 12/12 (in-place edit keeps an audited trail of the old values, an edit without a reason is rejected, an accrual row cannot be edited, plus the existing account/accrual/balance/year rules). All 44 backend test files pass. `vite build` passes. The frontend test suite still shows the same 20 pre-existing unrelated failures (B-010).

## 2026-11-12 — Leave Ledger is database-driven end to end (VL/SL accounts, monthly accrual, append-only ledger, real UI)

- **Module:** database + backend + frontend — `backend/migrations/migrate_leave_ledger.js` (new), `backend/utils/leaveLedger.js` (new), `backend/utils/leaveAccrualJob.js` (new), `backend/controllers/leaveController.js` (new), `backend/routes/employeeRoutes.js`, `backend/middleware/validators.js`, `backend/server.js`, `backend/controllers/employeeController.js`, `backend/controllers/recordStateController.js`, `backend/scripts/resetData.js`, `backend/tests/leaveLedger.test.js` (new), `frontend/src/api/leaveApi.js` (new), `frontend/src/components/LeaveRecordsTab.jsx`, `LeaveEntryModal.jsx`, `LeaveEditDrawer.jsx`, `LeaveChangeHistory.jsx`, `LeaveLedgerTable.jsx`, `LeaveSummaryCards.jsx`, `LeaveYearSection.jsx`, `frontend/src/utils/leaveRecordsService.js` (deleted).
- **Summary:** The Leave Records tab used to render a frontend mock (`utils/leaveRecordsService.js`). It now reads one real ledger. Every plantilla employee (`official_employment` row) gets exactly one VL and one SL account (`employee_leave_accounts`, UNIQUE `(personnel_id, leave_type)`), created at plantilla creation, on ledger reads and by the backfill/job, so no duplicate account is possible. `employee_leave_ledger` stores append-only transactions (`ACCRUAL`, `LEAVE_DEDUCTION`, `ADJUSTMENT`) with `earned`, `absence_with_pay`, `absence_without_pay`, `period` and optional `date_taken`/`reference_number`; a stored generated `accrual_period` + UNIQUE `(leave_account_id, accrual_period)` makes one accrual per account per month, and `entry_group_id` pairs the VL+SL rows of one UI entry. Balances are never stored: the API recomputes them from the rows, returning running balances, year-filtered records, year summaries and per-account balances. Corrections append an `ADJUSTMENT` row pointing at the corrected row through `corrects_ledger_id` (the original is never updated/deleted), accrual rows are read-only, separation/archiving stops accrual without deleting history, and the only physical delete is the employee permanent purge. Accrual is 1.250 VL + 1.250 SL per month starting in the hire month (earliest non-voided `service_record.date_from`; `personnel` has no hire date) and stopping at `service_record_separation.separation_date`, or at the last service-record end date for archived/trashed staff. A startup + 6-hour idempotent scheduler (`LEAVE_ACCRUAL_INTERVAL_MS`) runs the sweep, and ledger reads also accrue lazily, so a missed run self-heals. The UI keeps its existing structure and styling (summary cards, ledger table, year selector, Add Entry, view/edit/history menus) but every figure and every write now comes from `api/leaveApi.js`; loading/error/empty states are handled. `resetData.js` now clears `employee_leave_accounts` child-first so the reset tool still honours the new RESTRICT FK.
- **Database changes:** additive idempotent `migrate_leave_ledger.js` creates `employee_leave_accounts` (UNIQUE `(personnel_id, leave_type)`, FK → personnel) and `employee_leave_ledger` (FK → account ON DELETE CASCADE, self FK `corrects_ledger_id` SET NULL, CHECKs for non-negative absences and `YYYY-MM` periods). **Run against the configured DB:** 135 eligible employees, 270 accounts, 47,558 accrual rows, 0 duplicate accounts, 0 duplicate accruals. **Breaking changes:** the mock service is gone; the Leave tab now requires the API, and new routes are `GET :id/leave-ledger`, `GET :id/leave-balance`, `GET :id/leave-ledger/:entryId/history`, `POST :id/leave-ledger`, `PUT :id/leave-ledger/:entryId`, `POST :id/leave-accrual`, `GET /employees/leave-ledger/summary`, `POST /employees/leave-accruals`.
- **Checks:** `node tests/leaveLedger.test.js` 10/10 (DB-backed: account creation is idempotent, accrual periods start at hire and stop at separation, duplicate accrual is rejected, deduction/adjustment math, corrections append instead of overwrite, year filtering, accrual rows reject edits). `vite build` passes (only the pre-existing CSS/chunk warnings). Frontend `npm test` was also run: 20 failures, all in unrelated pre-existing suites (name ordering, TIN validation, dashboard/org-unit/export layout expectations) — this change does not claim a green suite. Server boot was checked for the new route/controller/scheduler imports.

## 2026-11-12 — Position Title History toolbar now mirrors the Contract of Service toolbar

- **Module:** frontend — `frontend/src/pages/PositionHistory.jsx`, `frontend/src/styles/pages/PositionHistory.css` (plus the reused `ContractOfService.css` / `ContractServiceToolbar.css` / `EmployeeToolbar.css` imports the COS toolbar styles live in).
- **Summary:** The Position Title History filter toolbar was rebuilt on the Contract of Service toolbar's own implementation instead of page-local styles: the same `contract-service-toolbar-wrapper` / `contract-service-toolbar` / `contract-service-search` / `contract-service-filter` / `employees-toolbar-actions` / `employees-clear-all` / `employees-active-chips` / `employees-filters-btn` / `employees-filters-count` / `employees-chip` / `employees-chip-x` / `employees-advanced-panel` classes are now used, with the same pill search input, dropdown heights, gaps, Filters button with active-count badge, Clear all button and removable filter chips, plus the shared `useDropdown` anchored panel. The listing previously rendered its own `ph-toolbar` / `ph-search` / `ph-clear` / `ph-results-bar` CSS and markup, which was removed as dead code; the total-position badge now sits beside the page title (`contract-service-total-number`, scoped under `.ph-heading`). Position History keeps its own filter options (Operating Unit, Employment Status, Position Occupancy) and filtering logic untouched.
- **Files:** listed above; docs updated: `CHANGELOG.md`. No DB, API, route or schema changes.
- **Database changes:** none. **Breaking changes:** none. Checks: `npm run build` in `frontend` passes (pre-existing `Settings.css` brace warning only), ESLint clean on `frontend/src/pages/PositionHistory.jsx`, frontend `npm test` shows only the documented pre-existing failures (B-010).

## 2026-11-12 — Position Title History listing card now matches Archive / Trash Bin layout

- **Module:** frontend — `frontend/src/pages/PositionHistory.jsx`, `frontend/src/styles/pages/PositionHistory.css`.
- **Summary:** The Position Title History listing no longer renders its own page-level card (radius 16, own padding, own background). It now uses the same `*-page-shell` pattern as the Archive and Trash Bin pages: transparent shell filling the viewport row under the navbar, flex column, header → toolbar → results bar → table card with the Archive's 14px header/toolbar spacing, and the table card (radius 12, border, shadow) as the single white card with the scroll area filling it — replacing the old `max-height: calc(100vh - 320px)` scroll cap. The listing root moved from `ph-page` to the new `ph-list-page` class so the detail page keeps its own `ph-page` card. No columns, data, sorting, filtering or functionality changed.
- **Files:** listed above; docs updated: `CHANGELOG.md`. No DB, API, route or schema changes.
- **Database changes:** none. **Breaking changes:** none. Checks: `npm run build` in `frontend` passes (pre-existing `Settings.css` brace warning only), frontend `npm test` shows only the documented pre-existing failures (B-010).

## 2026-11-10 — One separation remark only: the Additional Remarks field is removed

- **Module:** backend + frontend + database — `backend/migrations/migrate_service_record_separation_drop_remarks.js` (new), `backend/controllers/employeeController.js`, `backend/middleware/validators.js`, `frontend/src/components/AddServiceRecordForm.jsx`, `frontend/src/components/ServiceRecordTable.jsx`, `frontend/src/utils/separationDetails.js`, `frontend/src/styles/components/AddServiceRecordForm.css`, `frontend/src/styles/components/ServiceRecordTable.css`, `frontend/tests/separationDetails.test.mjs`.
- **Summary:** The end-of-service section carried two remark-like fields (Separation Reason and Additional Remarks); only one separation remark is needed. The Additional Remarks field is gone from the Add Service Record form, from the End-of-Service row in the Service Record table, from the API payload (`separation {date, reason}`) and from the display model (`buildSeparationDetails` → `{show, date, reason}`). The form keeps its "Separation Date" and "Separation Reason" labels; in the Service Record table the reason is shown as its value alone (no "SEPARATION REASON" caption, aligned with the date value below the "SEPARATION DATE" caption). The form's section is now a two-column grid (Separation Date, Separation Reason); the table row keeps its centred heading and the two values side by side. The `service_record_separation.remarks` column is no longer written or read and was dropped, so no dead storage is left behind.
- **Files:** listed above; docs updated: `DATABASE_GUIDE.md`, `BACKEND_GUIDE.md`, `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Database changes:** `migrate_service_record_separation_drop_remarks.js` (idempotent) drops `service_record_separation.remarks`; ran successfully on the working DB — the table now carries `separation_date` and `separation_reason` only. **Breaking changes:** the API no longer accepts or returns `separation.remarks` (it was part of the same unreleased feature). Checks: the real `getServiceRecordSeparation` and `removeServiceRecordSeparation` controllers exercised against the working DB (save → read → delete → read all correct), `node --test tests/separationDetails.test.mjs tests/serviceRecordEndOfServiceRow.test.mjs` 10/10, ESLint (only the 3 pre-existing issues in the form component), `vite build` passes.

## 2026-11-10 — Service Record shows the saved end-of-service information as the table's final row

- **Module:** frontend — `frontend/src/components/ServiceRecordTable.jsx`, `frontend/src/components/ServiceRecordTable.css`, `frontend/src/pages/ServiceRecord.jsx`, `frontend/src/utils/separationDetails.js` (new), `frontend/src/styles/pages/ServiceRecord.css`, `frontend/tests/separationDetails.test.mjs` (new), `frontend/tests/serviceRecordEndOfServiceRow.test.mjs` (new).
- **Summary:** The Service Record page read only the appointment history, so saved separation details were invisible outside the Add form. It now also loads `GET /employees/:id/service-record/separation` and renders the details as the **concluding row of the service record table itself** — a `<tr class="service-end-of-service-row">` inside the same `tbody`, directly under the last appointment. The row is laid out like the appointment rows: a selection cell (its own checkbox and its own state, deliberately outside the appointment `selectedIds` used for bulk void), a `<td colSpan={8}>` carrying the centered "END-OF-SERVICE INFORMATION" heading and Separation Date (`formatDisplayDate`, "July 1, 2026") and Separation Reason side by side (labels and values centered), and the action cell with the **same three-dot button as the appointment rows** (`.service-action-menu`, hover-revealed like theirs) opening the shared `.employee-context-menu` popup with **Edit** and **Delete**. Edit opens the Add Service Record form, which pre-fills the saved date and reason and saves through the same upsert; Delete uses the shared `ConfirmDialog` and calls `DELETE :id/service-record/separation`, touching only the separation details — the appointment records stay untouched — after which the page re-reads the details and the row disappears. The row is outside the record map, so numbering, the record count, sorting and selection of appointment rows are unaffected, and it scrolls with them inside `.service-table-wrapper`. It renders only when the employee actually has details (`buildSeparationDetails`), and a field that was never filled in is left out rather than shown as a placeholder.
- **Files:** listed above; docs updated: `FRONTEND_GUIDE.md`, `CHANGELOG.md`, `PROJECT_KNOWLEDGE.md`.
- **Database changes:** none. **Breaking changes:** none. Checks: the real `getServiceRecordSeparation` and `removeServiceRecordSeparation` controllers were exercised against the working DB (details returned for an employee with them, `separation: null` for one without; removal left all 33 of that employee's appointment records intact and deleted only the separation row; DB restored to its original state afterwards), `node --test tests/separationDetails.test.mjs tests/serviceRecordEndOfServiceRow.test.mjs` 10/10 (the latter asserts the row sits inside `tbody`, that its cells cover every table column, that its selection is independent, that it reuses the three-dot menu with Edit/Delete in the shared popup, and that removal goes through the shared confirmation dialog), ESLint clean on the changed table component, `vite build` passes, frontend `npm test` shows only the documented pre-existing failures (B-010).

## 2026-11-10 — End-of-service (separation) details in the Add Service Record form

- **Module:** backend + frontend + database — `backend/migrations/migrate_service_record_separation.js` (new), `backend/controllers/employeeController.js`, `backend/routes/employeeRoutes.js`, `backend/middleware/validators.js`, `frontend/src/api/employeeApi.js`, `frontend/src/components/AddServiceRecordForm.jsx`, `frontend/src/pages/ServiceRecord.jsx` (props), `frontend/src/styles/components/AddServiceRecordForm.css`.
- **Summary:** The Add Service Record modal gained a secondary **Add/Edit Separation Details** toolbar button revealing a hidden End-of-Service Information section (Separation Date via the shared `DatePicker`, Separation Reason — one separation remark only — in a two-column grid) below the appointment table. Section collapses without clearing values and preserves them across validation failures; Remove uses the shared `ConfirmDialog` and deletes saved details server-side. Details persist in a new `service_record_separation` table (one row per official employment, upserted), kept deliberately separate from `service_record.separation_cause`, which only closes an individual appointment row; the save can carry `separation` alone (no records) so saved details are editable without re-adding a record. Reopening the form auto-loads and prefills saved details.
- **Files:** listed above.
- **Database changes:** additive idempotent migration creates `service_record_separation` (UNIQUE FK → `official_employment` ON DELETE CASCADE). **Breaking changes:** `POST :id/service-record/previous` now accepts an optional `separation` object and allows an empty `records` array when it is present; new `GET/DELETE /api/employees/:id/service-record/separation` routes. Checks: migration ran against the working DB, upsert/read/delete SQL verified in a rolled-back transaction, backend modules load, `vite build` passes.


- **Module:** frontend — `frontend/src/pages/PositionHistoryDetail.jsx`, `frontend/src/styles/pages/PositionHistory.css`.
- **Summary:** The detail page rendered as an unstyled vertical list because most of its class names (`ph-detail-*`, `ph-summary-*`, `ph-holder-label-*`, `ph-back`, `ph-vacancy-banner`) had no CSS at all, so every `dl` fell back to block flow and the page used a narrow column of the available width. Rather than patching globals, the markup was restructured and the missing styles defined: a compact navigation row (Back + same-size Refresh, then the POSITION TITLE HISTORY label, title with the occupancy badge beside it, and item number + operating unit beneath), a two-block summary card (Position Information in four columns, Current Occupancy Information in its own four-column strip with subtle column rules and a tinted background), and the personnel history as a timeline of cards split into Appointment Information and Service Information (separation date + cause combined into one field so each card stays a single field row on desktop). The current holder card carries a green accent; previous holders stay neutral. The "About this history" section (server `notes` + `matching.limitation`) was removed from the page — the backend payload is unchanged, and uncertainty is shown by the existing Current/Previous/Potential holder badges plus the one-line match basis per card. Vacant items show only Current Employee ("No current occupant") and Position Status, so no assignment fields are invented.
- **Files:** listed above.
- **Database changes:** none. **Breaking changes:** none. Checks: ESLint on the page, `vite build` (pre-existing `Settings.css` brace warning only), and a temporary static harness of the real markup + stylesheet screenshotted in headless Chrome at 1440px and at the narrow breakpoint (no horizontal overflow: 496px document width in a 504px viewport).
- **Live-browser verification (same day):** the rebuilt page was opened in headless Chrome against the running app with a temporary local account (deleted afterwards) through the Vite proxy, including the Security Passcode unlock. Confirmed at 1440px: page 1332px wide beside the sidebar, summary 1274px, holder cards 1236px with Appointment Type on the first field row; at 560px: 464px page, 430px summary stacked to one column, 396px cards, `document.scrollWidth` equal to the viewport (no horizontal overflow); vacant item 104 renders the two-cell occupancy strip and the vacancy notice; sort toggle reorders item 104 (Pauline ↔ Daisy) and Back from a detail opened off `?search=admin` returns to `/position-history?search=admin`; no page exceptions or console errors. Two fixes came out of this pass: the card column ratio/field min-width was tuned so the appointment group no longer wraps its third field while service has room, and the browser tab title was empty — `<title>` had a multi-child tree (expression + literal text) that react-helmet-async flattened to nothing, so the page title is now computed as a single string (`pageTitle`). Session artifacts: the temporary account's logins were written to `system_log` (append-only) before the account row was deleted.

## 2026-11-10 — Previous holders follow the item's succession order

- **Module:** backend + frontend — `backend/controllers/positionHistoryController.js`, `frontend/src/pages/PositionHistory.jsx`, `frontend/src/pages/PositionHistoryDetail.jsx`.
- **Summary:** A plantilla item has one occupant at a time, so the previous-holder count now drops any matching service record whose stint overlaps the current holder's recorded tenure instead of presenting it as a previous holder (e.g. NORLITA BAI's 2024–2026 Admin. Aide VI records overlapped NORA APAAN, who has held item 18 since 2008). Dropped records are reported in the detail page's notes with the employee name. Title/station-only matches are still listed as potential and still not counted: the same record can match several items that share a title, and counting it on each would report one person as the previous holder of dozens of positions (Daisy Acierto matched 27 items). Listing badge tooltips now explain that potential matches cannot be placed on the exact item.
- **Files:** listed above; docs updated: `CURRENT_STATE.md`, `PROJECT_KNOWLEDGE.md`.
- **Database changes:** none. **Breaking changes:** none. Confirmed previous holders drop from 5 items to 4 on the current data. Checks: list/detail handlers exercised against the working DB, `node tests/positionMatching.test.js` 6/6, ESLint on both pages, `vite build` (pre-existing `Settings.css` brace warning only).

## 2026-11-10 — Position Title History implemented end-to-end

- **Module:** backend + frontend + database — `backend/controllers/positionHistoryController.js` (new), `backend/routes/positionHistoryRoutes.js` (new), `backend/utils/positionMatching.js` (new), `backend/middleware/validators.js`, `backend/controllers/employeeController.js`, `backend/app.js`, `frontend/src/api/positionHistoryApi.js` (new), `frontend/src/pages/PositionHistory.jsx`, `frontend/src/pages/PositionHistoryDetail.jsx` (new), `frontend/src/routes/index.jsx`, `frontend/src/styles/pages/PositionHistory.css`.
- **Summary:** `/position-history` now reads real data from `GET /api/positions/history` — one compact toolbar (a single search box covering position title, plantilla item number or employee name, plus Operating Unit, Employment Status and Position Occupancy dropdowns), sortable listing, and a clickable row that opens the new dedicated `/position-history/:plantillaId` page (header, position-information grid, chronological personnel timeline with current/previous/potential labels, salary/appointment/separation fields, sorting, counts, and a View Service Records link into the existing employee profile History tab). The explanatory banner, the service-history progress message, the side drawer and the frontend-only derivation util were removed. Holders are resolved server-side from explicit `service_record.plantilla_id` when present, otherwise from normalized designation + station, with title+station matches labelled `potential` when several items in the same unit share the title. Filters live in the URL, so refresh and Back restore the listing state; detail pages link back with the same query string.
- **Files:** listed above; tests `backend/tests/positionMatching.test.js` (new), frontend `tests/positionHistory.test.mjs` deleted with the removed util. Docs updated: `BACKEND_GUIDE.md`, `DATABASE_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `TASK_TRACKER.md`.
- **Database changes:** additive idempotent `backend/migrations/migrate_service_record_plantilla.js` adds nullable `service_record.plantilla_id` (+ index, FK → `plantilla_information` ON DELETE SET NULL) and the appointment writer now stores it; existing rows are not backfilled. **Breaking changes:** none. Checks: `node tests/positionMatching.test.js` 6/6, `node tests/appendServiceRecord.test.js` 9/9, `node tests/serviceRecordCorrections.test.js` 6/6, ESLint on the changed frontend files, `vite build` (pre-existing `Settings.css` brace warning only), frontend `npm test` 316/336 with the 20 pre-existing failures tracked as B-010.

## 2026-11-10 — Organizational Units plantilla table centered

- **Module:** frontend — `styles/components/OrganizationalUnitDashboard.css`.
- **Summary:** Centered all th/td text in the Organizational Units Plantilla Items table and kept badge alignment via centered cells.
- **Files:** `frontend/src/styles/components/OrganizationalUnitDashboard.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-10 — Organizational Units breakdown table centered

- **Module:** frontend — `styles/components/OrganizationalUnitDashboard.css`.
- **Summary:** Centered the Position Level breakdown table headers and cells (was left-aligned for the first two columns).
- **Files:** `frontend/src/styles/components/OrganizationalUnitDashboard.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-10 — Contract of Service loading screen content-sized

- **Module:** frontend — `components/ContractofServiceTable.jsx`, `styles/components/ContractServiceTable.css`.
- **Summary:** Contract of Service loading state now renders in a content-sized table wrapper (`flex: 0 0 auto`) inside the table area, matching the Plantilla Employees page loading card.
- **Files:** `frontend/src/components/ContractofServiceTable.jsx`, `frontend/src/styles/components/ContractServiceTable.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-10 — Contract of Service page fixed viewport (table-only scroll)

- **Module:** frontend — `pages/ContractofService.jsx` (CSS), `styles/components/ContractServiceTable.css`.
- **Summary:** Changed page shell to fill available viewport height and made the table wrapper fill/scroll internally, preventing main-page scroll while keeping sticky header.
- **Files:** `frontend/src/styles/pages/ContractofService.css`, `frontend/src/styles/components/ContractServiceTable.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-10 — Plantilla Employees page fixed viewport (table-only scroll)

- **Module:** frontend — `styles/pages/Employees.css`.
- **Summary:** Changed `.employees-page-shell` to fill the available viewport height (`height: 100%`) instead of a hardcoded `calc(100vh - 50px)`, preventing main-page scroll while keeping the table container as the only vertical scroll area with a sticky header.
- **Files:** `frontend/src/styles/pages/Employees.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-10 — Organizational Units plantilla table column spacing refined

- **Module:** frontend — `styles/components/OrganizationalUnitDashboard.css`.
- **Summary:** Balanced column widths and cell padding for the Plantilla Items table (Personnel Name, Item Number, Position Title, Position Level, Status) without reintroducing horizontal scroll.
- **Files:** `frontend/src/styles/components/OrganizationalUnitDashboard.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-10 — Organizational Units plantilla table fits card (no horizontal scroll)

- **Module:** frontend — `components/organizational-unit/PlantillaItemsTable.jsx`, `styles/components/OrganizationalUnitDashboard.css`.
- **Summary:** Removed the table's fixed 900px min-width, switched to fixed layout with percentage column widths, disabled horizontal scrolling in the scroll container (vertical remains), and allowed long text to wrap.
- **Files:** `frontend/src/components/organizational-unit/PlantillaItemsTable.jsx`, `frontend/src/styles/components/OrganizationalUnitDashboard.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-10 — Vacant Plantilla Positions card uses amber theme

- **Module:** frontend — `pages/Dashboard.jsx`, `styles/pages/Dashboard.css`, `styles/global.css`.
- **Summary:** Changed the Vacant Plantilla Positions stat card icon/accent from orange to yellow/amber (`--amber-color: #EAB308`); icon stays white. Added reusable `--amber-color` variable. Other cards unchanged.
- **Files:** `frontend/src/pages/Dashboard.jsx`, `frontend/src/styles/pages/Dashboard.css`, `frontend/src/styles/global.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-10 — Plantilla Information floating labels match Plantilla Item No.

- **Module:** frontend — `styles/components/Addform.css`.
- **Summary:** Floating labels for read-only Plantilla Information fields now use the same light-blue background as the Plantilla Item No. label; bottom padding on the last form section retained.
- **Files:** `frontend/src/styles/components/Addform.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-10 — Plantilla Information labels transparent + bottom spacing

- **Module:** frontend — `styles/components/Addform.css`.
- **Summary:** Made floating labels behind read-only Plantilla Information inputs transparent (no white box) and added bottom padding to the last form section so Place of Assignment fits inside the card.
- **Files:** `frontend/src/styles/components/Addform.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-10 — COS/JO Add Form dropdowns standardized on Plantilla ComboField

- **Module:** frontend — `components/ContractServiceAddForm.jsx`.
- **Summary:** Replaced the legacy `ContractServiceSelect` (button + list) with the shared `ComboField` used by the Plantilla Employees Add form for Civil Status, Citizenship, and Employment Status, so COS/JO dropdowns now share the same appearance, floating label, selected-option highlight, search, keyboard navigation, and centralized one-open-at-a-time behavior. Placeholder options removed to match Plantilla's option sets; validation values unchanged.
- **Files:** `frontend/src/components/ContractServiceAddForm.jsx`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-10 — Sidebar nav order: Contract of Service before Position History

- **Module:** frontend — `components/Sidebar.jsx`.
- **Summary:** Swapped the order of the "Contract of Service / Job Order" and "Position History" navigation entries so Contract of Service / Job Order now appears directly after Plantilla Employee.
- **Files:** `frontend/src/components/Sidebar.jsx`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-10 — Expanded sidebar uses custom background image

- **Module:** frontend — `styles/components/Sidebar.css`.
- **Summary:** The expanded sidebar panel now paints `public/sidebar-design.png` as its full-height decorative background (`cover` / `center` / `no-repeat`), with rounded corners and the existing border/shadow. Navigation items keep dark navy text/icons, active items use DOTr blue with a subtle translucent white background, and the body gains bottom padding so items do not cover the bottom wave. The collapsed rail is unchanged and does not load the image. No component, route, permission or tooltip changes.
- **Files:** `frontend/src/styles/components/Sidebar.css`.
- **Database changes:** none. **Breaking changes:** none — requires `frontend/public/sidebar-design.png` to stay in `public/`.

## 2026-11-10 — Transportation wallpaper across the HRIS

- **Module:** frontend — `styles/global.css` (wallpaper layer), `styles/layout/mainlayout.css`, the page-root stylesheets, and the auth stylesheets (`login.css`, `Register.css`, `ResetPassword.css`, `VerifyEmail.css`).
- **Summary:** The existing `public/wallpaper.png` (1779×884 — cable-stayed bridge, city skyline, buses/cars) is now the single application background. It is painted once on `<body>` via `--app-wallpaper`, under a light-blue `--app-wallpaper-overlay` gradient (white 0.58 → pale blue 0.70) with `cover` / `center` / `no-repeat` and `background-attachment: fixed`, so one asset covers the whole viewport and never repositions or reloads between routes. `html`, `#root`, `.layout` and `.layout-content` no longer paint `var(--bg-primary)`, and the full-page roots that did (`.dashboard`, `.employees-page`, `.archive-page-shell`, `.employee-profile`, `.contract-service-profile`, `.profile-setting-page`, `.support-page`, `.not-found-page`, `.maintenance-page`, auth screens) are transparent, letting the wallpaper show behind the unchanged white cards, tables, modals, sidebar and navbar banner. The login screen — and the Security Passcode screen, which shares `.login-page` — uses the same wallpaper and a frosted card (`rgba(255,255,255,0.86)` with a 14px backdrop blur); inputs stay solid white with their blue borders. No markup, handlers, API, auth or layout structure changed.
- **Files:** `frontend/src/styles/global.css`, `frontend/src/styles/layout/mainlayout.css`, `frontend/src/styles/pages/{Dashboard,Employees,Archive,ContractServiceProfile,EmployeeProfile,ProfileSetting,ContactItSupport,NotFound,UnderMaintenance,login,Register,ResetPassword,VerifyEmail}.css`.
- **Database changes:** none. **Breaking changes:** none — `public/wallpaper.png` must stay in `public/` (Vite serves it at `/wallpaper.png`).
## 2026-11-10 — Client-reported system-log endpoint removed; logins logged server-side (#31)

- **Module:** backend + frontend — `backend/middleware/auth.js`, `backend/routes/activityLogRoutes.js`, `backend/controllers/activityLogController.js`, `backend/tests/auditAttribution.test.js`, `frontend/src/api/historyApi.js`, `frontend/src/api/authApi.js`.
- **Summary:** `POST /api/system-logs` existed only so the browser could report a login. After #10 restricted it to the `user logged in` action, the residue was still a client-controlled `description`, no rate limit (an authenticated loop could flood `system_log` and push real events out of the History page's 500-row window), and a casing bug (the case-insensitive allow-list stored the client's text, so `User Logged In` fell through the History classifier to method `PUT` / module `System`). The server is the only party that knows a session was created, so `POST /auth/login` now writes the row itself after `establishSession` via `logSystemEvent`, attributed with `resolveAuditActor(user)`. The route, controller handler, `CLIENT_REPORTED_ACTIONS`, and the frontend `recordSystemLog` helper (only caller was the login flow) were deleted.
- **Files:** listed above; docs updated: `BUG_AUDIT.md`, `BACKEND_GUIDE.md`, `SECURITY_RULES.md`, `DATABASE_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Database changes:** none (`system_log` columns unchanged). **Breaking changes:** `POST /api/system-logs` now returns 404 and the browser no longer posts login events; login history is written server-side, so it records real session creation even when the page is closed immediately, and logs are no longer writable by a session. Tests: `tests/auditAttribution.test.js` 3/3 (login inserts one self-attributed row even with a spoofed `X-Actor`; failed login inserts nothing).

## 2026-11-10 — Dead duplicate employee-list endpoint removed (#28, partial)

- **Module:** backend — `backend/routes/employeeRoutes.js`, `backend/controllers/employeeController.js`.
- **Summary:** audit finding #28 starts with `GET /employees/official`, which had no caller in the frontend or scripts and was byte-for-byte identical to `GET /employees` (same official-only filter, joins, ordering and row mapping). The route and `getAllOfficialEmployees` were deleted so there is one official-list query; the remaining pagination/export/aggregate work is recorded in `BUG_AUDIT.md` §28 instead of being silently dropped.
- **Files:** listed above; docs updated: `BUG_AUDIT.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`.
- **Database changes:** none. **Breaking changes:** `GET /api/employees/official` is no longer served; the path now falls through to `/employees/:id` (401 without a session, otherwise 400 `Invalid employee id`). It had no consumer. Checks: `node --check` on both files, `docs/check-docs.mjs` OK.

## 2026-11-10 — Contract profile validation completed (#27)

- **Module:** backend — `backend/middleware/validators.js`, `backend/controllers/employeeController.js`, `backend/tests/tinCivilStatusValidation.test.js`, `backend/tests/contractProfileSave.test.js`.
- **Summary:** `PUT /employees/contract/:id` wrote names, sex, date of birth, citizenship, email, mobile, contract dates, separation cause and eligibility with only civil status, TIN and position validated. Invalid formats were stored silently (email, phone, future DOB) and overlong/enum-invalid values surfaced as generic 500s. The rule set now covers every writable key, conditionally on the key being present so the endpoint stays a partial update and untouched legacy values are never re-validated. The controller additionally rejects a separation date earlier than the engagement date when only one side is sent, comparing against the stored other side. Period edits remain in place on the latest service record, as intended.
- **Files:** listed above; docs updated: `BUG_AUDIT.md`, `BACKEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `TASK_TRACKER.md`.
- **Database changes:** none. **Breaking changes:** contract profile saves now reject invalid email/mobile formats, future DOBs, invalid sex/citizenship values, blank first/last names when those keys are sent, oversize text, and inverted contract periods. One existing contract contact with a legacy 9-character mobile now fails the mobile rule until corrected. Tests: `tests/tinCivilStatusValidation.test.js` 29/29, `tests/contractProfileSave.test.js` 12/12.

## 2026-11-10 — Dead lookup write API removed (#26)

- **Module:** backend + frontend — deleted `backend/routes/lookupRoutes.js`, `backend/controllers/lookupController.js`, `backend/tests/lookupWrites.test.js`, the lookup rules in `backend/middleware/validators.js`, `frontend/src/api/lookupApi.js`, `frontend/src/components/DropdownCard.jsx`; `backend/app.js` no longer mounts the router; `frontend/src/components/AddServiceRecordForm.jsx` and `frontend/src/utils/serviceRecordImport.js` wording fixed.
- **Summary:** the lookup CRUD endpoints had no caller — the only consumer, `pages/DropdownOptionPage.jsx` (`/dropdown-options`), was deleted in `34a292d` (2026-08-07), leaving its API client, card component and backend CRUD behind. Lookups are read-only reference data served through `GET /api/employees/dropdowns`, so the unused mutation surface was deleted instead of kept live (audit finding #26). The service-record importer no longer tells users to "add them via Settings first" (that screen no longer exists); it now asks them to change unknown-status rows to an existing status and re-import.
- **Files:** listed above; docs updated: `BUG_AUDIT.md`, `BACKEND_GUIDE.md`, `SECURITY_RULES.md`, `DATABASE_GUIDE.md`, `ARCHITECTURE.md`, `CODING_CONVENTIONS.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `TASK_TRACKER.md`, `README.md`.
- **Database changes:** the uncommitted `migrate_lookup_audit.js` was removed with the feature, and the empty local `lookup_audit` table was dropped by the approved one-time `migrations/migrate_remove_lookup_audit.js` (the script refuses to drop a non-empty table). **Breaking changes:** `POST/PUT/DELETE /api/lookups/*` now return 404; nothing in the UI or scripts called them.

## 2026-11-10 — Theme settings trimmed to Light and Blue

- **Module:** frontend — theme system: `context/ThemeContext.jsx`, `components/DisplaySettings.jsx`, `components/Navbar.jsx`, `styles/global.css`, plus the page/component stylesheets that carried theme overrides.
- **Summary:** Removed the Dark, Midnight, Forest and Royal themes end to end — their `:root[data-theme]` token blocks in `global.css`, every `:is(:root[data-theme="dark"], :root[data-theme="midnight"])` and `:root[data-theme="royal"]` override, the navbar "Dark Mode" switch, and the `themeMemory` / `toggleTheme` / `isDarkMode` plumbing. `themes` is now `["light", "blue"]`. Saved preferences pass through `normalizeTheme()`, so a record holding a removed theme loads Light and is rewritten in place; unknown values fall back to Light. Appearance & Preferences now shows two larger cards (Light, Blue) with a check indicator on the selected one.
- **Files:** `frontend/src/context/ThemeContext.jsx`, `frontend/src/components/DisplaySettings.jsx`, `frontend/src/styles/components/DisplaySettings.css`, `frontend/src/components/Navbar.jsx`, `frontend/src/styles/global.css`, and the cleaned page/component CSS (`Employees`, `EmployeeProfile`, `ContractofService`, `Archive`, `ContractServiceTable`, `BulkActionBar`, `ArchiveConfirmDialog`, `HistoryCleanupDialog`, `TrashCleanupDialog`, `AddServiceRecordForm`, `OrganizationalUnitDashboard`, `Promote`, `Navbar`).
- **Database changes:** none — the `users.preferences` JSON is normalised on read, not by SQL. **Breaking changes:** the removed themes no longer exist; stale saved values resolve to Light. No backend, API or schema change.

## 2026-11-10 — COS/JO table names match the Plantilla styling

- **Module:** frontend — `styles/components/ContractServiceTable.css` (shared by the active Contract of Service / Job Order list, the Archive and the Trash Bin variants).
- **Summary:** `.contract-service-name-button` now copies the Plantilla Employees table's name cell: `var(--font-size-table)` type, weight 750, uppercase, blue `var(--primary-color)` and permanently underlined, with `display: block; width: 100%`, `white-space: normal` and `overflow-wrap: break-word` so a long name wraps inside the fixed-width column instead of running past the cell. The click handler and the button element are untouched, so profile navigation is unchanged. The stale `td:nth-child(2) { font-weight: 700 }` rule (commented "No underline / blue name") was removed — the button owns the name's weight now.
- **Files:** `frontend/src/styles/components/ContractServiceTable.css`.
- **Database changes:** none. **Breaking changes:** none. No other page's name formatting was touched.

## 2026-11-10 — Navbar logos share one size

- **Module:** frontend — `styles/components/Navbar.css`.
- **Summary:** The four navbar logos now render at a single height. One `--navbar-logo-size` custom property (44px, 40px ≤1440, 34px ≤768, 28px ≤420) drives the DOTr seal, both agency seals and the Bagong Pilipinas frame, replacing their separate 44 / 34 / 32 / 50×42 rules and the per-breakpoint overrides. The Bagong frame's width is `calc(var(--navbar-logo-size) * 1.19)` because the 250×234 asset carries a caption at its foot: the frame has to be taller than the scaled image to keep cropping it, and at 1.19× the emblem itself renders exactly `--navbar-logo-size` tall like the seals (measured at 1920: 44×44, 52×44 frame, 44×44, 44×44; 40×40 at ≤1440; 34×34 on phones). No overflow at any tested width.
- **Files:** `frontend/src/styles/components/Navbar.css`.
- **Database changes:** none. **Breaking changes:** none. Logo assets unchanged.

## 2026-11-10 — Navbar surface is the official banner artwork

- **Module:** frontend — `components/Navbar.jsx`, `styles/components/Navbar.css`.
- **Summary:** The header now uses `frontend/public/Banner.png` (2172×107: flag ribbon at the far left, blue field, red/yellow ribbons sweeping to the right) as its actual background instead of hand-drawn SVG ribbons. The artwork is painted with `background-size: 100% 100%` so it always fills the 70px bar and keeps the flag and ribbons aligned with the bar's left and right edges at every width; the removed `.navbar-art` flex box and flag SVG are gone from the markup. Because the painted flag ends at ~9% of the image, `.navbar-identity` gets `padding-left: 9.4%`, which keeps the DOTr seal off the flag at any viewport size (the per-breakpoint logo margins that used to do this are removed). All content is unchanged and now sits on the blue artwork, so the right-side controls (LTO/LTFRB seals, refresh glyph, bell, avatar, username, chevron) switched from navy to white, and the auto-refresh glyph's themed dark green was replaced with a fixed light tint; at ≤640px a soft navy scrim behind `.navbar-right` keeps those white controls legible where the ribbons sweep underneath. No changes to handlers, dropdowns, auth, layout or other screens.
- **Files:** `frontend/src/components/Navbar.jsx`, `frontend/src/styles/components/Navbar.css`.
- **Database changes:** none. **Breaking changes:** none. Requires `frontend/public/Banner.png` to stay in `public/` (Vite copies it to `/Banner.png`).

## 2026-11-10 — Two-tone navbar with anchored ribbon art

- **Module:** frontend — `components/Navbar.jsx`, `styles/components/Navbar.css`, `components/AutoRefreshIndicator.jsx`.
- **Summary:** Rebuilt the header to the DOTr two-tone reference and corrected its proportions. The bar is 70px, full width, with no border on the bar or on its `.layout-navbar` wrapper (the old themed border doubled the edge). The left/centre deep-blue identity field carries a 5vw flag ribbon (blue/white/red diagonals spanning the full height), a 44px DOTr seal, a 15px/11.5px two-line wordmark, and the Bagong Pilipinas emblem (50×42, transparent, no card) with a 12.5px stacked white wordmark. The ribbon composition (`.navbar-art`) is an absolutely positioned SVG layer inside its own 300px flex box placed immediately after Bagong Pilipinas: a broad white S-sweep dissolves the blue into the white control strip, and constant-width red (22px) and yellow (24px) ribbons follow it, clipped at the white section's edge rather than ending on a sharp blue wall. The white right strip now holds 34px LTO/LTFRB seals, the 20px `AutoRefreshIndicator` glyph, a 38px bell with a 16px badge, a 38px avatar, a 13px username and a 16px chevron in navy. All existing handlers, dropdowns, auth and layout are unchanged. Responsive: sizes step down at ≤1440px, the art narrows to 250/190/160px, agency seals hide at ≤1080px, Bagong Pilipinas at ≤1150px, the ribbon art at ≤640px, and the wordmark text at ≤560px. Also repaired a broken comment opener in `Navbar.css` (`PROFILE WRAPPER`) that invalidated the `.profile-wrapper` rule.
- **Files:** `frontend/src/components/Navbar.jsx`, `frontend/src/styles/components/Navbar.css`, `frontend/src/components/AutoRefreshIndicator.jsx`.
- **Database changes:** none. **Breaking changes:** none. Logo assets reused as-is from `frontend/public/` and `src/assets/Dotr_logo.png`.

## 2026-11-09 — Government-branded navbar (DOTr, Bagong Pilipinas, LTO, LTFRB)

- **Module:** frontend — `components/Navbar.jsx`, `styles/components/Navbar.css`.
- **Summary:** Rebuilt the header's presentation around the official branding while leaving every control untouched. It is now a fixed deep-navy gradient bar (theme-independent, 70px desktop / 65px mobile) with: Philippine flag-inspired blue/white/red diagonal ribbons flush at the far left; the official DOTr seal, a semi-transparent divider and the two-line "Department of Transportation (DOTr)" / "Human Resource Information System (HRIS)" wordmark; the Bagong Pilipinas logo on a small white chip (its dark-blue lettering would otherwise disappear on navy) after another divider; red/yellow/white ribbon paths flowing from the Bagong Pilipinas area toward the right behind the content; and the LTO and LTFRB seals, a divider, the existing auto-refresh indicator, bell with unread badge, avatar, username and chevron on the right. Notification and profile dropdowns, sign-out, theme toggle, lock and all existing handlers are unchanged. Responsive rules drop the agency seals first (≤1080px), then Bagong Pilipinas (≤900px), then the two-line wordmark (≤560px), keeping the DOTr logo and user controls without horizontal overflow.
- **Files:** `frontend/src/components/Navbar.jsx`, `frontend/src/styles/components/Navbar.css`.
- **Database changes:** none. **Breaking changes:** none. Logo assets reused as-is from `frontend/public/` (`Bagong_Pilipinas_Logo.svg.webp`, `Land_Transportation_Office.svg.webp`, `LTFRB_Seal.svg.webp`) and `src/assets/Dotr_logo.png`; `object-fit: contain` preserves their aspect ratios.
## 2026-11-09 — Auditable service-record corrections and voiding (#25)

- **Module:** backend + frontend — `backend/controllers/employeeController.js`, `backend/routes/employeeRoutes.js`, `backend/middleware/validators.js`, `backend/migrations/migrate_service_record_corrections.js` (new), `backend/utils/mandatoryRetirementJob.js`, `frontend/src/api/employeeApi.js`, `frontend/src/components/ServiceRecordTable.jsx`.
- **Summary:** service records were documented as append-only but editable in place and physically deletable. Corrections now require a reason, lock the row, reject edits to voided entries and overlapping active dates, and write old/new values + reason + actor + timestamp to `service_record_audit` in the same transaction. `DELETE` returns 405; erroneous/duplicate entries are voided (`voided_at`/`voided_by`/`void_reason`) with the Original Appointment flag moved and the latest active row reopened when needed. Every ledger read (current appointment, step derivation, promotion baseline, history, suspensions, dashboard, retirement job) excludes voided rows. The UI asks for a reason on save/void/bulk-void and uses "Void" wording. Employment changes still append through the promotion/renewal endpoints.
- **Files:** listed above; docs updated: `BUG_AUDIT.md`, `DATABASE_GUIDE.md`, `BACKEND_GUIDE.md`, `SECURITY_RULES.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `README.md`, `AGENTS.md`.
- **Database changes:** idempotent migration adds `service_record.voided_at/voided_by/void_reason` and the `service_record_audit` table. Test: `backend/tests/serviceRecordCorrections.test.js` (6/6). **Breaking changes:** `PUT :id/service-record/:srId` requires `reason`; `DELETE :id/service-record/:srId` now returns 405; clients must call `POST :id/service-record/:srId/void` with a reason.

## 2026-11-09 — Medium audit batch closed (#13–#24)

- **Module:** backend and frontend audit fixes — `activityLogRoutes.js`/`activityLogController.js`, `employeeController.js`, `notificationController.js`/`notificationRoutes.js`, `requestLogger.js`, `recordStateController.js`, `lookupController.js`, `organizationalUnitController.js`, `frontend/src/api/apiBase.js` (new) + all API modules, `SecurityPasscodeContext.jsx`, the three purge dialogs, `hooks/useLockoutCountdown.js` (new).
- **Summary:** (13) history purge now requires the Security Passcode behind a per-user limiter, validates `before`, and commits both deletes + cleanup log in one transaction. (14/15) `PUT /employees/:id` is transactional and checks plantilla occupancy with `FOR UPDATE` before repointing (409 names the occupant). (16) all 500 responses return fixed messages; raw details are only logged, and bulk-row errors use an allow-list. (17) notification `limit`/`offset` are clamped (`1–200`, `≥ 0`). (18) maintenance trigger returns 404 unless `MAINTENANCE_TRIGGER_TOKEN` is set and the `X-Maintenance-Token` header matches in constant time; `triggeredBy` now records the session user. (19) access logs mask `token/key/secret/password/passcode/code` query values. (20) app lock documented as UI-only (no code behavior change). (21) `verifyPasscode` returns `{ ok, locked, lockedUntil }`; purge dialogs show the server countdown and disable while locked. (22) one `apiBase.js` supplies `VITE_API_URL` or `/api`, removing the module-load crashes. (23) README/AGENTS migration paths corrected to `backend/migrations/`; required `migrate_passcode_lockout.js` documented. (24) `DELETE /employees/:id` clears `archived_at` so the record lands in Trash.
- **Files:** listed above; docs updated: `BUG_AUDIT.md`, `BACKEND_GUIDE.md`, `SECURITY_RULES.md`, `DATABASE_GUIDE.md`, `FRONTEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `TASK_TRACKER.md`, `README.md`, `AGENTS.md`; `backend/.env.example` gained `MAINTENANCE_TRIGGER_TOKEN`. Tests: `tests/notificationPagination.test.js` (8/8), `tests/maintenanceTriggerGate.test.js` (7/7), `tests/requestLogRedaction.test.js` (2/2).
- **Database changes:** none (migration instructions only). **Breaking changes:** `POST /api/notifications/maintenance/trigger` now 404s unless configured with the token; the frontend `triggerHRMaintenance` wrapper was removed (it was unused); 500 bodies no longer include `err.message`; notification list sizes are capped at 200.

## 2026-11-09 — Certificate file/history integrity

- **Module:** backend — `backend/controllers/auditHistoryController.js`, `backend/utils/recordFileStore.js`, `backend/tests/certificateIntegrity.test.js` (new).
- **Summary:** four defects fixed together. (1) Single delete unlinked the PDF before its transaction, so a failed delete left a row without its document; it now commits the row + audit event first, then unlinks, logging `certificate_file_cleanup_failed` if the unlink fails (still a success — an unreachable orphan, not data loss). (2) Clear-history unlinked files inside the transaction, so a rollback restored rows whose files were gone; files are now removed only after the commit, with `filesRemoved`/`fileCleanupFailures` logged. (3) `certificateByRequestKey` matched `request_key` alone; it is now scoped by `personnel_id`, and a key owned by another employee answers 409 `REQUEST_KEY_CONFLICT` instead of returning their certificate (the file name is also namespaced by employee so the other document cannot be overwritten). (4) Stored filenames were sanitised idempotency keys, so `coe-ab-12` and `coeab12` collided; the name is now `sha256(key).slice(0,40)` + extension, keeping retries deterministic. Existing rows keep their recorded names.
- **Files:** listed above; docs updated: `DATABASE_GUIDE.md`, `BACKEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `BUG_AUDIT.md`.
- **Database changes:** none (the global UNIQUE on `request_key` is unchanged). **Breaking changes:** a `request_key` reused for a different employee now returns 409 `REQUEST_KEY_CONFLICT` instead of another employee's record; new stored filenames are hash-based (old files remain readable via their DB `stored_name`).

## 2026-11-09 — Docs: registration enumeration stated accurately (no code change)

- **Module:** documentation only — `docs/SECURITY_RULES.md`, `docs/BACKEND_GUIDE.md`, `docs/PROJECT_KNOWLEDGE.md`, `BUG_AUDIT.md`.
- **Summary:** `SECURITY_RULES.md` claimed registration responses do not reveal whether an email exists, but `/api/auth/register` distinguishes unknown (201), pending (200/503) and active/verified (409 `This email address is already registered.`). Neither behavior nor UX was changed: the duplicate-registration error is a deliberate trade-off. The docs now state the enumeration and the trade-off explicitly, and `BUG_AUDIT.md` #11 is closed as a documentation correction. Follow-up if policy ever requires non-enumeration: return a uniform "check your inbox" for every address.
- **Files:** docs only; no application code, schema, or tests changed.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — Audit attribution is session-only; system-log actions allow-listed

- **Module:** backend — `backend/utils/auditActor.js` (new), `backend/controllers/employeeController.js`, `backend/controllers/recordStateController.js`, `backend/controllers/retirementSettingsController.js`, `backend/controllers/activityLogController.js`, `backend/tests/auditAttribution.test.js` (new).
- **Summary:** audit rows fell back to the client-supplied `X-Actor` header, so any signed-in caller could attribute edits to a coworker. `POST /api/system-logs` also accepted any action, allowing forged history entries. Attribution now uses `resolveAuditActor(req.user)` (session name → first/last → email → `System`, 150-char cap) in every controller, and `system-logs` accepts only the allow-listed `user logged in` action, attributed to the session; unknown actions return 400 without inserting. The frontend still sends `X-Actor`, but no backend code reads it.
- **Files:** listed above; docs updated: `SECURITY_RULES.md`, `BACKEND_GUIDE.md`, `DATABASE_GUIDE.md`, `ARCHITECTURE.md`, `PROJECT_KNOWLEDGE.md`, `login-email-change-contract.md`, `CURRENT_STATE.md`, `BUG_AUDIT.md`.
- **Database changes:** none. **Breaking changes:** `POST /api/system-logs` rejects actions outside the allow-list (400) and ignores `X-Actor`; `audit_log`/`system_log` rows written via API now name the session user.

## 2026-11-09 — Email-PIN verification rate-limited and capped atomically

- **Module:** backend — `backend/middleware/auth.js`, `backend/tests/emailPinAttemptCap.test.js` (new), `backend/tests/emailPinRateLimit.test.js` (new).
- **Summary:** `POST /api/auth/verify-email` was the only credential endpoint without a limiter, and its 5-attempt per-code cap was read-then-increment, so concurrent guesses could all pass the check and exceed the cap on a 6-digit PIN. The route now has a 30 / 15-minute per-IP limiter (`emailVerifyLimiter`, matching the other credential routes) and increments conditionally inside the UPDATE (`... WHERE verification_attempts < 5`): no row affected → 429, otherwise 400. A correct code still activates the account and resets the counter. No response shape changed.
- **Files:** listed above; docs updated: `SECURITY_RULES.md`, `BACKEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `BUG_AUDIT.md`.
- **Database changes:** none. **Breaking changes:** verify-email now answers 429 once the per-IP bucket (30 / 15 min) is exhausted; previously it never throttled there.

## 2026-11-09 — Verify's lockout counter is atomic

- **Module:** backend — `backend/routes/securityPasscodeRoutes.js`, `backend/tests/passcodeVerifyConcurrency.test.js` (new).
- **Summary:** the verify failure path computed `attempts = row.failed_attempts + 1` from the row read before the bcrypt compare and wrote that absolute value back. Parallel wrong guesses all read the same count and wrote the same number, so concurrent requests could advance the counter once and outrun the 20-attempt lockout. Verify now calls `recordFailedAttempt(pool, userId)` (introduced for change-passcode): one UPDATE performs the increment and the lockout-threshold decision, then the row is read back for the 401/423 response. No absolute count is written anymore.
- **Files:** listed above; docs updated: `SECURITY_RULES.md`, `BACKEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `BUG_AUDIT.md`.
- **Database changes:** none. **Breaking changes:** none — same status codes, messages and `lockedUntil`/`remainingSeconds` fields.

## 2026-11-09 — Change-passcode endpoint honours the passcode lockout

- **Module:** backend — `backend/routes/securityPasscodeRoutes.js`, `backend/utils/passcodeLockout.js`, `backend/tests/passcodeChangeLockout.test.js` (new).
- **Summary:** `PUT /api/account/security-passcode` bcrypt-compared `currentPasscode` with no lockout check and no attempt accounting, so a locked-out attacker could keep guessing through PUT at 10 attempts / 15 minutes while `/verify` refused them. PUT now reads the same lockout state: 423 + `lockedUntil`/`remainingSeconds` before any comparison while locked; an expired lockout is cleared first; a wrong current passcode increments the shared counter and returns 423 on the attempt that reaches 20; a successful change resets the counter and lockout together with the new hash. Accounting uses a new atomic `recordFailedAttempt(db, userId)` in `utils/passcodeLockout.js` (increment and threshold in one SQL statement), and the dev-only bypass still applies (compare only, no counting). The settings UI already displays the server error message, so a locked user sees the lockout text.
- **Files:** listed above; docs updated: `SECURITY_RULES.md`, `BACKEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `BUG_AUDIT.md`.
- **Database changes:** none. **Breaking changes:** `/api/account/security-passcode` (PUT) can now answer 423 while the account is locked; the field-specific 401 shape is unchanged.

## 2026-11-09 — Clearing certificate history requires the account password

- **Module:** backend — `backend/controllers/auditHistoryController.js`, `backend/tests/clearCertificateHistoryGuard.test.js` (new).
- **Summary:** `DELETE /api/employees/:id/certificates` gated a bulk, irreversible delete on `confirmation === 'DELETE'` — a word the UI supplies — while deleting a single record already required the password. A stolen session cookie could therefore wipe an employee's entire certificate ledger. The handler now runs the typed-word intent check, then `verifySessionPassword` before reading any row: missing → 400, incorrect → 401 `INCORRECT_PASSWORD`, valid → clear and audit log. The endpoint still has no frontend caller, so no UI change was made; any future caller must send `{ confirmation: 'DELETE', password }`.
- **Files:** listed above; docs updated: `SECURITY_RULES.md`, `CHANGELOG.md`, `CURRENT_STATE.md`, `BUG_AUDIT.md`.
- **Database changes:** none. **Breaking changes:** the clear-history endpoint now rejects requests that carry the confirmation word but no password (400) or a wrong password (401).

## 2026-11-09 — Password change/reset revokes the account's sessions

- **Module:** backend — `backend/utils/sessionStore.js`, `backend/routes/accountRoutes.js`, `backend/middleware/auth.js`, `backend/tests/sessionRevocation.test.js` (new).
- **Summary:** Changing or resetting a password only rewrote `password_hash`, so a stolen session cookie stayed valid for its full 7-day lifetime — the usual "reset the password to kick the attacker out" remediation did nothing. `sessionStore.js` now exports `destroyUserSessions(userId, { exceptSessionId })`, which scans live `hris_sessions` rows and deletes those whose JSON carries that `passport.user` (skipping malformed rows). `/change-password` revokes every other session and keeps the caller signed in; `/reset-password` revokes all of them. Both log `sessionsRevoked`. The change-password success text now says other devices were signed out; `ResetPassword.jsx` already displays the server message.
- **Files:** listed above; docs updated: `SECURITY_RULES.md`, `BACKEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `BUG_AUDIT.md`.
- **Database changes:** none — the session payload already stored the user id, so the `user_id` column proposed in the audit was not needed. **Breaking changes:** none to request/response shapes; the change-password `message` text changed.

## 2026-11-09 — Certificate deletion parses its request body again

- **Module:** backend — `backend/routes/auditHistoryRoutes.js`, `backend/tests/certificateDeleteBody.test.js` (new).
- **Summary:** `app.js` mounts `auditHistoryRoutes` before the global `express.json()` (the certificate POST needs a 60 MB parser). The two DELETE routes also read JSON — `deleteCertificate` reads `{ password }`, `clearEmployeeCertificates` reads `{ confirmation: 'DELETE' }` — but had no parser of their own, so `req.body` was `undefined` and both always answered 400. Each DELETE now runs `express.json({ limit: '100kb' })` before its controller; the POST keeps its 60 MB parser and the mount order is unchanged. The frontend already sent the bodies (`deleteCertificateRecord`), so no UI change was needed.
- **Files:** listed above; docs updated: `PROJECT_KNOWLEDGE.md`, `BUG_AUDIT.md`, `CHANGELOG.md`.
- **Database changes:** none. **Breaking changes:** none — the DELETE handlers now work as their contracts already described.

## 2026-11-09 — Pending re-registration replaces the stored password

- **Module:** backend — `backend/middleware/auth.js` (`registerForAddress`), `backend/tests/pendingRegistrationPassword.test.js` (new).
- **Summary:** Re-registering an address that was still `pending_verification` used to only re-issue the PIN, leaving the `password_hash` set by the **first** registrant. An attacker knowing only an address could register it with their password, wait for the mailbox owner to enter the PIN they received, and then sign in with the account that the victim had just activated. The pending branch now bcrypt-hashes the newly submitted password and writes it together with the new PIN in one UPDATE, and both the success (200) and failed-delivery (503) messages state that the password was updated. Rate-limited (429) and already-registered (409) paths write nothing. The refresh still counts as a delivered code for the existing 5-code cap / 60-second cooldown.
- **Files:** `backend/middleware/auth.js`, `backend/tests/pendingRegistrationPassword.test.js`; docs updated: `SECURITY_RULES.md`, `BACKEND_GUIDE.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `BUG_AUDIT.md`.
- **Database changes:** none. **Breaking changes:** none to the request/response shape; only the 200/503 `message` text changed for the pending-retry path. Note: a hostile registration arriving after a legitimate one but before verification still determines the activating password — closing that ordering race requires the verify step to set the password (recorded in `PROJECT_KNOWLEDGE.md`).

## 2026-11-09 — Trash Bin purge requires the Security Passcode server-side

- **Module:** backend + frontend — `backend/middleware/requirePasscode.js` (new), `backend/utils/passcodeGuard.js` (new), `backend/utils/passcodeLockout.js` (new), `backend/routes/employeeRoutes.js`, `backend/routes/securityPasscodeRoutes.js`, `backend/tests/purgePasscodeGuard.test.js` (new), `frontend/src/api/recordStateApi.js`, `frontend/src/pages/TrashBin.jsx`, `frontend/src/components/SecurityPasscodeConfirmDialog.jsx`, `frontend/src/components/TrashCleanupDialog.jsx`.
- **Summary:** Permanent deletion was only session-guarded — the dialogs verified the passcode in a separate call, then the purge request itself carried no proof, so a direct request with the session cookie could wipe personnel and their history. `POST /api/employees/state/trash/purge`, `.../purge-selected` and `DELETE /api/employees/:id/permanent` now require `passcode` in the JSON body and re-verify it server-side (bcrypt) before any row is read for deletion: 400 missing, 409 no passcode registered, 401 incorrect, 423 with `lockedUntil`/`remainingSeconds` while locked out. The guard shares the unlock screen's 20-attempt / 15-minute lockout and does the attempt increment in one SQL statement (no lost updates under parallel guesses); a per-user limiter (20 / 15 min, `keyGenerator: req.user.id`) prevents using the endpoint as a passcode oracle. The lockout policy helpers moved to `utils/passcodeLockout.js` (re-exported from the passcode router, so `tests/passcodeLockout.test.js` is unchanged). The frontend forwards the already-confirmed passcode with the purge call and keeps 423 answers in the dialog instead of a generic toast.
- **Files:** listed above; docs updated: `BACKEND_GUIDE.md`, `SECURITY_RULES.md`, `PROJECT_KNOWLEDGE.md`, `CURRENT_STATE.md`, `BUG_AUDIT.md`.
- **Database changes:** none. **Breaking changes:** the three purge endpoints now reject requests without a valid `passcode` (400/401/423); `purgeEmployee`/`purgeTrashSelected`/`purgeTrash` gained a required `passcode` argument.

## 2026-11-09 — COS/JO table headers organized to match the Plantilla page

- **Module:** frontend only — `components/ContractofServiceTable.jsx`.
- **Summary:** Renamed the name column header "Full Name" → "Employee Name" and reordered the active list to follow the Plantilla Employees table order (Employee Name → Position Title → Sex → Date Hired → End of Contract → Employment Status); colgroup and body cells swapped with it. Sort keys unchanged. Archive/Trash keep their date/status columns; "Employment Status" keeps its name (it names a different field than Plantilla's "Status", and the page's Sort menu uses it). Exports intentionally untouched — Plantilla exports also say "Full Name" while its table says "Employee Name". **Follow-ups (same day):** Sex now sits immediately before Employment Status (Plantilla's Sex→Status adjacency) and renders as the same rounded Male/Female pill as the Plantilla table (`employee-badge` classes mirrored into `ContractServiceTable.css`). Archive/Trash Bin Plantilla tables reordered to match the Employees page (Employee Name first, then Plantilla Item Number → Position Title → Operating Unit → Place of Assignment → Previous Assignment) with "Full Name" renamed to "Employee Name" in both `Archive.jsx` and `TrashBin.jsx`.
- **Files:** `frontend/src/components/ContractofServiceTable.jsx`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — App Lock passcode lockout (server-enforced, with countdown)

- **Module:** backend + frontend — `backend/routes/securityPasscodeRoutes.js`, `backend/migrations/migrate_passcode_lockout.js`, `frontend/src/api/securityPasscodeApi.js`, `frontend/src/context/SecurityPasscodeContext.jsx`, `frontend/src/components/SecurityPasscodeScreen.jsx`, `frontend/src/utils/securityPasscode.js`.
- **Summary:** The lockout was previously just a rate-limit message with an active button. Now: `users` gained `security_passcode_failed_attempts` / `security_passcode_locked_until` (idempotent migration, applied + re-run verified). Verify rejects with 423 + `lockedUntil`/`remainingSeconds` while locked — before any bcrypt compare, so locked requests never count and never extend the lockout; 20 failures lock for 15 min (the existing limiter thresholds); success or expiry resets. Unlock screen disables input/eye/submit while locked, blocks Enter/clicks, shows `Try again in mm:ss` ticking every second from the server expiration, and re-checks the server at zero instead of trusting the local timer; the lockout is exposed on `GET /api/account/security-passcode` so refresh restores the countdown. Added an in-flight guard in context `unlock` so only one verification request runs at a time. + **Dev bypass for that testing:** `PASSCODE_LOCKOUT_BYPASS_EMAIL` (env, unset by default) exempts one developer account from lockout counting — the passcode is still compared; startup logs a loud warning while active; must never be deployed. `backend/scripts/resetPasscodeLockout.js <email>` remains the supported explicit reset. Tests: `backend/tests/passcodeLockout.test.js` (pure lockout helpers) + `frontend/tests/securityPasscodeLockout.test.mjs` (countdown format); existing backend suites spot-checked (dbErrorHandling, sessionGuard) pass.
- **Files:** listed above; docs updated: `DATABASE_GUIDE.md`, `BACKEND_GUIDE.md`, `SECURITY_RULES.md`.
- **Database changes:** two new nullable/defaulted columns on `users` (additive, non-destructive). **Breaking changes:** verify now returns 423 (was 429-only via limiter) when locked; `GET /api/account/security-passcode` gained `lockedUntil`/`remainingSeconds`.

## 2026-11-09 — Contract of Service profile loading state matches the employee profile

- **Module:** frontend — Contract of Service profile.
- **Summary:** The page used to swap the whole screen for a bare spinner while the record loaded, so the header and tabs jumped in afterwards. It now renders the same loading shell as the Plantilla employee profile: `ContractServiceProfileHeader` with blank values and disabled actions, the page's own `CONTRACT_PROFILE_TABS` tab bar, and the shared `PageLoader` card in the content slot. No new CSS or components — the employee profile styles are reused. The Export Contract Information trigger now honors `actionsDisabled` like the other header actions, so it lightens exactly like Generate Certificate while the record loads.
- **Files:** `frontend/src/pages/ContractServiceProfile.jsx`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — One dropdown open at a time across the HRIS

- **Module:** frontend — `utils/dropdownManager.js` (new), `hooks/useDropdown.js` (new), all custom dropdown components and menus.
- **Summary:** Added an app-wide dropdown registry so only one custom dropdown can be open anywhere in the app: opening a combo field, listbox, filter/sort menu, export/profile menu, notification action menu or toolbar filter panel automatically closes the previously open one. `useDropdown()` keeps the existing `[isOpen, setIsOpen]` API, so option lists, search, selection, keyboard navigation and styling are unchanged. Unmounting a field (closing its modal/form) clears the open state. Two gap fixes came with it: `ContractServiceAddForm`'s select now dismisses on outside click/Escape, and `ServiceComboField` no longer closes when its portalled list is clicked or scrollbar-scrolled.
- **Files:** `frontend/src/utils/dropdownManager.js`, `frontend/src/hooks/useDropdown.js`, `components/{FormFields,PlantillaComboField,ServiceComboField,SelectDropdown,FilterDropdown,ExportMenu,ProfileHeader,Navbar,EmployeeToolbar,ContractofServiceToolbar,NotificationItem,ContractServiceAddForm,Promote}.jsx`; tests in `frontend/tests/dropdownManager.test.mjs`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — Position Title History drawer made fully opaque

- **Module:** frontend — `styles/pages/PositionHistory.css`.
- **Summary:** The View History side panel is now a solid `#FFFFFF` surface in every theme (it carries its own fixed light tokens so dark-theme text cannot land on white). Removed the overlay's `backdrop-filter: blur(2px)` and the panel's opacity fade; the slide-in animation, width, spacing, radius, shadow and `z-index: 1200` overlay hierarchy are unchanged. The overlay stays slightly dimmed (`rgba(15, 23, 42, 0.32)`).
- **Files:** `frontend/src/styles/pages/PositionHistory.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — Position Title History page (frontend only)

- **Module:** frontend — `pages/PositionHistory.jsx` (new), `utils/positionHistory.js` (new), `styles/pages/PositionHistory.css` (new), `routes/index.jsx`, `components/Sidebar.jsx`.
- **Summary:** Added a `/position-history` page that lists plantilla positions from `GET /employees/organizational-units` (including vacant items), attaches current holders from `GET /employees`, and builds previous-holder timelines from per-employee service records for active + archived employees. Supports title/item/employee searches, operating-unit, employment-status and occupancy filters, summary counts, sortable listing, a holder drawer with current/previous holders, inferred-end labels, vacant periods, incomplete-history notes, and experience-based recommendations (exact → equivalent → related). Employee names link to the existing profile and Service Records tab. No backend, endpoint, schema, or query changes.
- **Files:** listed above; tests in `frontend/tests/positionHistory.test.mjs`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — Remove Suspension button solid red

- **Module:** frontend — `styles/pages/EmployeeProfile.css`.
- **Summary:** Restyled `.profile-btn.profile-remove-suspension-btn` to be permanently solid crimson (`#DC2626` background/border, white text/icon) by default, with `#B91C1C` hover background/border and white text/icon, plus a smooth transition. Disabled state (opacity 0.45) preserved via the existing disabled selector.
- **Files:** `frontend/src/styles/pages/EmployeeProfile.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — Suspension & Delete button hover effects

- **Module:** frontend — `styles/global.css`, `styles/pages/EmployeeProfile.css`.
- **Summary:** Suspension button hover now fills solid crimson (`#DC2626`) with white text/icon and a smooth transition. Delete button hover background changed to darker red (`#B91C1C`) with white text/icon and matching border. Default appearances unchanged.
- **Files:** `frontend/src/styles/global.css`, `frontend/src/styles/pages/EmployeeProfile.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — Export button disabled during profile loading

- **Module:** frontend — `components/ProfileHeader.jsx`.
- **Summary:** Added `disabled={actionsDisabled}` to the Export trigger button so it fades (existing `.profile-export-trigger:disabled` style) and cannot be opened while the profile is busy, matching the other action buttons.
- **Files:** `frontend/src/components/ProfileHeader.jsx`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — Suspension button disabled/loading appearance

- **Module:** frontend — `styles/pages/EmployeeProfile.css`.
- **Summary:** Added `.profile-btn.profile-suspension-btn:disabled` and `.profile-btn.profile-remove-suspension-btn:disabled` to the existing disabled-state selector group (opacity 0.45, not-allowed cursor, pointer-events none, no transform), so the crimson Suspension button fades consistently with Generate/Promote/Step Increment/Archive/Delete while the profile is busy.
- **Files:** `frontend/src/styles/pages/EmployeeProfile.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — Crimson red Suspension action button

- **Module:** frontend — `components/ProfileHeader.jsx`, `styles/global.css`, `styles/pages/EmployeeProfile.css`.
- **Summary:** Restyled the Employee Profile header "Suspension" action button with a reusable `.suspension-action-btn` class (global.css): crimson red (`#DC2626`) border/text, white default background, `#FEF2F2` hover background, `#B91C1C` hover border. Removed the old blue color rules from `EmployeeProfile.css`; grid placement retained.
- **Files:** `frontend/src/components/ProfileHeader.jsx`, `frontend/src/styles/global.css`, `frontend/src/styles/pages/EmployeeProfile.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — Restore Suspension History CSS import

- **Module:** frontend — `components/Suspension.jsx`.
- **Summary:** Restored the missing `import "../styles/components/Suspension.css"` in the Suspension component; the stylesheet had been dropped during the refactor, leaving the history table unstyled. No markup or logic changes.
- **Files:** `frontend/src/components/Suspension.jsx`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — Suspension history UI restore + profile header cleanup

- **Module:** frontend — `components/Suspension.jsx`, `components/ProfileHeader.jsx`, `styles/components/Suspension.css`.
- **Summary:** Restored the Suspension History card/table styling (gradient header, status badges ONGOING/COMPLETED/REMOVED/UPCOMING) and added an `UPCOMING` status badge. Profile header no longer renders the duplicate `UNDER SUSPENSION` badge or repeated `Start/Expected end` dates; the light-red suspended background remains. Status label renamed from `Scheduled` to `Upcoming` to match the spec.
- **Files:** `frontend/src/components/Suspension.jsx`, `frontend/src/components/ProfileHeader.jsx`, `frontend/src/styles/components/Suspension.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — Suspension status inclusive end date + timezone fix

- **Module:** frontend — `components/Suspension.jsx` (`getSuspensionStatus`), `pages/EmployeeProfile.jsx` (`activeSuspension`).
- **Summary:** Suspension status now treats the End Date as inclusive: `ONGOING` while `today <= endDate`, `COMPLETED` only when `today > endDate`. Before-start dates report `Scheduled`. Both call sites now derive "today" via `philippineToday()` (Asia/Manila) instead of browser-local `toLocaleDateString`, so the date cannot shift across timezones.
- **Files:** `frontend/src/components/Suspension.jsx`, `frontend/src/pages/EmployeeProfile.jsx`, `frontend/src/utils/contractExpiration.js` (reused).
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — Add Suspension performance pass (save path)

- **Module:** frontend + backend — `frontend/src/pages/EmployeeProfile.jsx` (`handleSuspensionFormSubmit`), `frontend/src/components/SuspensionForm.jsx`, `backend/controllers/employeeController.js` (`createSuspension`).
- **Summary:** Optimized the Add Suspension save workflow without changing its behavior contract. Frontend now updates local suspension history from the saved record returned by the create/update response instead of refetching the whole suspension ledger after every save; the `refreshKey` bump remains for service-record mirror freshness. Backend `createSuspension` no longer awaits the audit-log insert before sending the response (fire-and-forget, internally error-safe). Add Suspension submit button now shows the shared `.spinner` + "Saving..." label while `isSubmitting` is active; duplicate-submit guard (ref + state), disabled button, modal-close guard, and backend idempotency cache were preserved.
- **Files:** `frontend/src/pages/EmployeeProfile.jsx`, `frontend/src/components/SuspensionForm.jsx`, `backend/controllers/employeeController.js`.
## 2026-11-09 — History Logs page redesign (audit dashboard UI)

- **Module:** frontend only — `pages/History.jsx`, `styles/pages/History.css`.
- **Summary:** Restyled the audit register from the ruled document look to the light dashboard style: fixed light palette (`#F4F6FA` page / white 16px-radius container with `--hp-*` scoped tokens), header subtitle, 44px action buttons (red-tinted Clean Up), tinted stat cards with icon containers, styled activity tabs, standalone filter icon button + 140px severity dropdown, date search by typing (no date pickers: `extractSearchDate` parses "November 7, 2026", "Nov 7, 2026", "2026-11-07", "07/11/2026" (day/month), "7 November 2026" into a Manila day key compared against each entry's parsed timestamp, with any remaining keywords still required to match), date autocomplete dropdown (suggests distinct log days as you type a date fragment, matched against long/short/ISO/day-month variants; selecting fills the search), date/time text search, date/time text search (formatted timestamp added to the search haystack), working Newest/Oldest sort toggle (results-bar button; groups and entries both reverse), "Showing X of Y entries" bar, date-group headers with calendar icon + count badge inside one rounded container, per-entry activity-type icon tones (blue/green/red/purple/orange) via a new `getLogIconTone` helper, right-side System/Employee outlined badge with calendar/clock date-time lines, and replaced numbered pagination with infinite scroll (IntersectionObserver sentinel, 400px prefetch, 10 entries per append; filters reset the count). All handlers (export PDF, refresh, cleanup dialog, tabs, search, severity, expand details, PDF "prints everything filtered") unchanged. Note: the page now uses a fixed light palette regardless of theme.
- **Files:** listed above.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — Electron shell: zoom keys fixed and remembered

- **Module:** desktop only — `desktop/main.js`.
- **Summary:** Added a `before-input-event` handler fixing Ctrl+= (non-shifted Plus) not zooming in — Electron's default menu accelerator only matches the "+" glyph. Ctrl+=/+ zoom in, Ctrl+-/_ out, Ctrl+0 resets to 100%; factor persisted to `%APPDATA%/hr-system-1/zoom.json` and re-applied on launch (clamped 0.5–2). An auto-fit-by-screen-size variant proved too small and was removed; first launch is 100%.
- **Files:** `desktop/main.js`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-09 — Add-button labels and pairing

- **Module:** frontend only.
- **Summary:** Contract page add button relabeled "+ Add Contract Personnel" (was "Add Contract of Service / Job Order"); Plantilla add button relabeled "+ Add Plantilla Personnel" and switched from a text "+" to the same lucide `Plus` icon + flex layout as the Contract button so both render identically. Contract add-form submit button relabeled "Submit"/"Saving…" to match the Plantilla form (styling was already identical).
- **Files:** `pages/ContractofService.jsx`, `pages/Employees.jsx`, `styles/pages/Employees.css`, `components/ContractServiceAddForm.jsx`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-08 — Leave Records tab (frontend mockup)

- **Module:** frontend only — `pages/EmployeeProfile.jsx`, `components/ProfileTabs.jsx`, `components/LeaveRecordsTab.jsx`, `components/LeaveSummaryCards.jsx`, `components/LeaveLedgerTable.jsx`, `components/LeaveYearSection.jsx`, `components/LeaveEntryModal.jsx`, `components/LeaveRecordDetails.jsx`, `components/LeaveChangeHistory.jsx`, `utils/leaveRecordsService.js`, `styles/components/LeaveRecords.css`.
- **Summary:** Added a "Leave Records" tab to the employee profile with VL/SL summary cards, a government-style leave ledger (grouped VL/SL headers, 12-month view, collapsible prior years), three-dot row menu (View/Edit/History), Add Leave Ledger Entry modal with Leave Usage / Credit Adjustment / Balance Correction types, review-before-save step, and mock service with accrual + running balances. No backend changes.
- **Files:** listed above.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-08 — DOTr diagonal stripe accent on global header

- **Module:** frontend only — `components/Navbar.jsx`, `styles/components/Navbar.css`.
- **Summary:** Replicated the provided DOTr accent as an inline SVG (63x40, navy/white/red diagonal) in the shared global header, ~10px before the title. No external asset; appears on every route and Electron.
- **Files:** `frontend/src/components/Navbar.jsx`, `frontend/src/styles/components/Navbar.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-07 — Browser autofill suppression in HRIS forms

- **Module:** frontend only — `components/Addform.jsx`, `components/ContractServiceAddForm.jsx`, `components/AddServiceRecordForm.jsx`, `components/Promote.jsx`, `components/FormFields.jsx`, `components/DatePicker.jsx`, `pages/EmployeeProfile.jsx`.
- **Summary:** Added `autocomplete="off"` to personnel/modal form inputs where browser autofill suggestions are unwanted (personal names, email, contact number, residential address, date of birth). Auth/login/password forms untouched. Reused the shared `Field` component's new `autoComplete` prop (default `"off"`) so all combo fields inherit it; the `DatePicker` text input got `autoComplete="off"`. No styling, validation, layout, or behavior changes.
- **Files:** frontend form components listed above.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-07 — Backend root folder organization

- **Module:** backend only. No application/runtime behavior changed.
- **Summary:** Moved the 10 `migrate_*.js` scripts into `backend/migrations/` (updated their `./config/db` require to `../config/db`) and the one-off import/inspect scripts plus their xlsx data files into `backend/tools/` (updated relative requires/paths). Removed scratch/temp files (`schema_tmp.js`, `tmp_notif_sample.js`) and the stray `server.log` (moved to `logs/` / dropped). `backend/` root now contains only app entry points, config, and standard module folders.
- **Files:** `backend/migrations/*`, `backend/tools/*`, `docs/DATABASE_GUIDE.md` (run command updated to `node migrations/migrate_X.js`).
- **Database changes:** none. **Breaking changes:** migration scripts are now invoked as `node migrations/migrate_X.js` instead of `node migrate_X.js`.

## 2026-11-07 — Employee advanced filter panel: eliminate position flicker

- **Module:** frontend only — `components/EmployeeToolbar.jsx`.
- **Summary:** The advanced filter panel was positioned in a `useEffect` that ran after paint, so it briefly appeared at its default position before jumping to the correct spot beside/below the Filter button. Switched the positioning effect to `useLayoutEffect` (runs synchronously before paint) and gated the panel render on `panelStyle` being computed, so it only appears once its final position is ready. No arbitrary timeouts or delayed rendering. Preserves existing alignment, dimensions, styling, and interaction.
- **Files:** `frontend/src/components/EmployeeToolbar.jsx`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-07 — Employee list filter-state preservation (URL query params)

- **Module:** frontend only — `pages/Employees.jsx`.
- **Summary:** Synced the Employees list filters (search, operating unit, status, place of assignment, sex, suspension, service record, date added, sort) to URL query parameters via `useSearchParams`, so they survive navigation to `/employee/:id` and browser Back, and the list re-fetches fresh data on return. Uses `replace: true` to avoid history spam. Also passed the preserved list URL (`/employees?...`) through router state from `EmployeeTable` so the profile page's Back / post-delete / post-archive navigation returns to the exact filtered list. Pagination is not used on this page, so no page-size/page handling was added.
- **Files:** `frontend/src/pages/Employees.jsx`.
- **Database changes:** none. **Breaking changes:** none (URLs gain optional query params).

## 2026-11-07 — Notification Center (per-recipient lifecycle)

- **Module:** backend + frontend. Backend: `migrate_user_notifications.js`, `utils/notificationService.js`, `controllers/notificationController.js`, `routes/notificationRoutes.js`. Frontend: `api/notificationApi.js`, `hooks/useNotifications.js`, `components/NotificationItem.jsx` + `styles/components/NotificationItem.css`, `pages/NotificationCenterPage.jsx` + `styles/pages/NotificationCenter.css`, `Navbar.jsx` + `styles/components/Navbar.css`, `utils/notificationCenter.js`, `utils/notificationIcons.jsx`, `routes/index.jsx`, `pages/SettingsPage.jsx`.
- **Summary:** Replaced the shared-feed, permanent-delete notification model with a per-recipient lifecycle. Added `user_notifications` (notification_id, user_id UNIQUE pair, read_at, archived_at, FKs ON DELETE CASCADE, indexes; backfilled 30 rows = 6 notifications × 5 active users) via idempotent `migrate_user_notifications.js`, which resolves `users.id`'s exact type from `information_schema` at runtime. `notifications` stays the shared event store; `is_read`/`read_at` are legacy/unused. `createNotification` keeps its INSERT column order (values[3] = description) and fans out recipient rows after a non-duplicate insert. New endpoints: GET `/notifications`, `/notifications/archived`, `/notifications/unread-count` (returns unread + archived), PUT `:id/read`, `:id/unread`, `:id/archive`, `:id/restore`, `PUT /mark-all-read` (active only). Removed `DELETE /notifications/:id` (permanently deleted a shared event for all users). All state ops are keyed on `req.user.id` from `requireSession`, with inline positive-int validation and 400/404 handling. UI: redesigned bell dropdown (title, description, time, read/unread distinction, category icon, three-dot action menu, link to full center) + dedicated Notification Center page at `/notifications` with All/Unread/Archived tabs and counts, per-item mark read/unread/archive/restore, mark-all-read, empty states. Archive preserves the read/unread state and never deletes the shared record. One user's archive never affects another recipient. Notifications are not a Settings category. Date filtering (All Time/Today/Yesterday/This Week/Last Week/This Month/Last Month/Custom range) is applied on the backend against `notifications.created_at` in Asia/Manila time, works with all three tabs, and returns filtered counts; the unread badge stays global.
- **Database changes:** new `user_notifications` table + backfill. **Breaking changes:** `DELETE /api/notifications/:id` removed; `getNotifications`/`getUnreadCount` now per-user (frontend updated). Frontend `deleteNotification` removed from `notificationApi.js`.
- **Tests:** `backend/tests/notificationLifecycle.test.js` (9, all pass); `frontend/tests/notificationCenter.test.mjs` (5, all pass). Existing `birthdayNotificationPronoun` and `mandatoryRetirement` tests still pass (INSERT shape preserved). Frontend suite: 324 tests, 304 pass, 20 pre-existing failures unchanged (tracker B-010).

## 2026-11-07 — Backup & Restore settings page redesign

- **Module:** frontend only — `pages/BackupRecoveryPage.jsx`, `styles/pages/BackupRecovery.css`.
- **Summary:** layout redesign (UI/UX only). Page now follows the settings subpage pattern: single `.settings-content-card` inside the SettingsPage shell (removed the incorrectly nested `.page-shell`, which double-padded), header with title/description + `settings-save-btn` Create Backup action, a cohesive three-stat overview strip replacing floating pills, Backup management as the primary full-width section (tighter table typography, right-aligned numeric/actions columns, hover-raised action buttons), and Restore Logs as a visually secondary section with a compact empty state instead of equal-weight grid partner. Restore/Delete confirmations use ConfirmDialog with `subject` and destructive messaging (restore is now `danger`), and create/delete/restore toast via `utils/toast.js` (`showCreate/showDelete/showSuccess`, keyed so one action can't stack two toasts). All existing mock-data behavior preserved — the page has no real backup/restore API. Responsive: header, overview and sections stack under 700px; tables scroll within their wrappers if needed.
- **Files:** `frontend/src/pages/BackupRecoveryPage.jsx`, `frontend/src/styles/pages/BackupRecovery.css`.
- **Database changes:** none. **Breaking changes:** none.

## 2026-11-07 — Governance extension (session 2)

- **Module:** project infrastructure / AI tooling; no application code or database changes.
- **Summary:** added `docs/CURRENT_STATE.md` (replaces the knowledge-log Handoff as the living status snapshot), `docs/TASK_TRACKER.md`, `docs/CODING_CONVENTIONS.md`, and a retrospective ADR set under `docs/decisions/` (README index + 4 ADRs: MySQL-backed sessions, Philippine timezone pinning, append-only history + soft-delete lifecycle, session-presence authorization). Added `docs/check-docs.mjs` (verifies required docs + relative links; run manually or from agents). Encoded new mandatory rules in AGENTS.md/AI_GUIDEBOOK/WORKFLOW: Git safety (never discard uncommitted user changes, no destructive Git commands), dependency & impact analysis, UI/UX consistency, no-assumptions policy. Removed the README's dead link to the user-deleted `docs/hrism_diagram.svg` and noted the deletion.
- **Files:** `AGENTS.md`, `README.md`, `docs/{CURRENT_STATE,TASK_TRACKER,CODING_CONVENTIONS,CHANGELOG}.md`, `docs/check-docs.mjs`, `docs/decisions/*`, `docs/PROJECT_KNOWLEDGE.md`, `docs/AI_GUIDEBOOK.md`, `docs/WORKFLOW.md`.
- **Database changes:** none.
- **Breaking changes:** none.

## 2026-11-07 — Documentation & AI-agent governance system (session 1)

- **Module:** project infrastructure / AI tooling; no application code or database changes.
- **Summary:** project audit; rewrote root `README.md` with verified stack/setup/commands; created `AGENTS.md` (AI entry point), `docs/AI_GUIDEBOOK.md` and six technical guides (`ARCHITECTURE`, `DATABASE_GUIDE`, `BACKEND_GUIDE`, `FRONTEND_GUIDE`, `SECURITY_RULES`, `WORKFLOW`), plus `PROJECT_KNOWLEDGE.md` and this changelog; corrected `docs/login-email-change-contract.md` status (backend implemented).
- **Files:** `README.md`, `AGENTS.md`, `.gitignore` (scoped `opencode.json` → `/opencode.json`), all files under `docs/`, all files under `.opencode/` (project `opencode.json` with risk-gated permissions, `code-reviewer`/`db-reviewer` subagents, 6 slash commands).
- **Database changes:** none.
- **Breaking changes:** none.

## History before this file

Existing work is tracked in the Git history (`git log --oneline`); the 2026-10-08 functional audit findings are preserved in [AUDIT_REPORT.md](../AUDIT_REPORT.md).

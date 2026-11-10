# Implementation History (Changelog)

> Concise, chronological entries of **meaningful completed changes** — not a duplicate of `git log`. New entries go at the top. For known bugs/gaps see [PROJECT_KNOWLEDGE.md](PROJECT_KNOWLEDGE.md); current status lives in [CURRENT_STATE.md](CURRENT_STATE.md).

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

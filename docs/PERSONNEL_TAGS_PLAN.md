# Personnel tags plan — shared tags for Plantilla Employee and COS/JO tables

> Status: **in progress.** Decisions settled 2026-12-22. Steps 1-5 done (schema on `hris_test` only, backend API + test, frontend tag components, tables/bulk action/filters, profile chips). Next: Step 6 checks (browser test) and Step 7 docs wrap-up. See the session log at the end.
> This file is the handoff tracker for the work. Update the checkboxes and the
> session log at the end of every session, so the next session knows where to
> continue.
> Related: [DATABASE_GUIDE.md](DATABASE_GUIDE.md), [BACKEND_GUIDE.md](BACKEND_GUIDE.md),
> [FRONTEND_GUIDE.md](FRONTEND_GUIDE.md), [SECURITY_RULES.md](SECURITY_RULES.md),
> [ENVIRONMENT_GUIDE.md](ENVIRONMENT_GUIDE.md).

## Goal

Records in Plantilla Employee and COS/JO Personnel are mostly manual input. Users need
a way to mark records and track them later. Bookmarks (yes/no) are not enough.
Add **GitHub-style tags**: users create their own tags with a name and color, apply
many tags to a record, filter by tag, and manage the shared tag list.

## Settled decisions (do not re-decide without the user)

| # | Topic | Decision |
| --- | --- | --- |
| 1 | Scope | One **shared** tag list for both pages: Plantilla Employee and COS/JO Personnel. |
| 2 | What gets tagged | A `personnel` row (`personnel_id`). For COS/JO, the table row is the contract personnel record (`employee_id` = `personnel_id`). |
| 3 | Per record | Many tags are allowed on one record. No cap decided (keep list responsive; see open notes). |
| 4 | Tag fields | `name` (1–30 characters, trimmed, unique, case-insensitive) and `color` (HEX `#RRGGBB`). |
| 5 | Colors | 8 preset colors + **custom color picker**: browser color wheel (`<input type="color">`), HEX text input, paste of `rgb(r,g,b)` converts to HEX, live preview. Default = first preset. |
| 6 | Table display | Fixed-width **Tags column** with up to **3 colored dots** + `+N`. Dots are CSS circles (no icon library). Hover/focus shows a tooltip listing **all** tag names with their dots. Table width never grows, so no horizontal scrollbar. |
| 7 | Profiles | Full named chips near the name, wrap to next line, `+ Add tag` button, click a chip to remove that tag. |
| 8 | Filter | Multi-select tag filter in both pages' toolbars. Match **all** selected tags. |
| 9 | Bulk apply | Existing `BulkActionBar` gets a **Tag** action to apply a tag to checked rows. |
| 10 | Remove tag from a record | Always ask for confirmation first. |
| 11 | Delete tag | Admin/`tags.delete` permission only; asks first; removes it from all records. |
| 12 | Permissions | New permission module `tags` (see Permissions). Any user with `tags.create`/`tags.assign` can create and apply tags. Rename/recolor (`tags.edit`) and delete (`tags.delete`) start as admin-only. |
| 13 | Archive/Trash | Tags stay on archived and trashed records and show again on restore. Never auto-remove tags on archive/trash. |
| 14 | Exports | Tags are **not** added to PDF/XLSX exports. |
| 15 | History/audit | Tag changes do not write employee history entries. |
| 16 | Desktop/Electron | No desktop changes. |

## Data model

New idempotent migration `backend/migrations/migrate_personnel_tags.js` (auto-picked by
`utils/autoMigrate.js`). Match `personnel` charset/collation (utf8mb4). Confirm real
columns before writing (see [DATABASE_GUIDE.md](DATABASE_GUIDE.md)).

```
tags
  tag_id      INT AUTO_INCREMENT PRIMARY KEY
  name        VARCHAR(30) NOT NULL
  color       CHAR(7) NOT NULL DEFAULT '#3B82F6'    -- HEX, normalized uppercase
  created_by  INT NULL  FK -> users(id) ON DELETE SET NULL
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  updated_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  UNIQUE KEY uq_tags_name (name)                     -- case-insensitive (verify collation;
                                                      -- use name_lower UNIQUE if needed)

personnel_tags
  personnel_id INT NOT NULL  FK -> personnel(personnel_id) ON DELETE CASCADE
  tag_id       INT NOT NULL  FK -> tags(tag_id) ON DELETE CASCADE
  assigned_by  INT NULL      FK -> users(id) ON DELETE SET NULL
  assigned_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  PRIMARY KEY (personnel_id, tag_id)
  KEY idx_personnel_tags_tag (tag_id)
```

Notes:
- `ON DELETE CASCADE` on `personnel_id` removes links when a record is purged. Archive
  and trash are soft states (`archived_at`, `trashed_at`), so links stay untouched.
- Deleting a tag cascades its links.
- No lookup/seed rows needed. Fresh installs get the tables from `autoMigrate` on
  backend start; that auto-migrate also runs against `.env.local` (`hris` live data), so
  only start the dev backend when the user agrees, or test with `ENV_FILE=.env.test`.
- Check `backend/scripts/resetData.js`: personnel rows cascade the links. Decide and
  document whether `tags` rows stay (expected: the tag list stays, links go with the
  personnel rows). Never run it without user approval.

## Permissions

Add a module to `backend/utils/permissions.js` `MODULES`:

```js
tags: {
  label: 'Employee Tags',
  description: 'Create tags, apply them to Plantilla Employee and COS/JO records, and manage the tag list.',
  actions: ['view', 'create', 'assign', 'edit', 'delete'],
  pages: [{ label: 'Employee Tags', description: 'View the tag list and picker, create and apply tags, rename/recolor, and delete tags.', actions: ['view', 'create', 'assign', 'edit', 'delete'] }],
},
```

- `ROLE_LEVELS`: `admin: { ..., tags: 'full' }`; `user: { ..., tags: 'custom' }` with
  `view`, `create`, `assign` true and `edit`, `delete` false (level helpers cover
  view/create only; set user's custom map explicitly, verify `mergePermissions`).
- Verify `UserPermissionsPage.jsx` and `RequirePermission.jsx` show the new module
  without code changes.
- Read: tag data is included in employee/contract list and detail responses only when
  the user has `tags.view`. Mutation routes require `tags.create` / `tags.assign` /
  `tags.edit` / `tags.delete`.

## Backend API

New `backend/routes/tagRoutes.js`, `backend/controllers/tagController.js`, mounted
`app.use('/api', tagRoutes)` in `backend/app.js`. Validation in the controller/routes
using the existing `{ error }` / `{ error, fields }` conventions.

| Method | Path | Permission | Body | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/tags` | `tags.view` | — | All tags, sorted by name. |
| POST | `/api/tags` | `tags.create` | `{ name, color }` | 201 `{ tag }`; 409 on duplicate name (ignore case); 400 on bad name/color. |
| PUT | `/api/tags/:id` | `tags.edit` | `{ name, color }` | Rename/recolor; 409 duplicate; 404 unknown. |
| DELETE | `/api/tags/:id` | `tags.delete` | — | Deletes tag + links (cascade). |
| POST | `/api/tags/:id/assign` | `tags.assign` | `{ personnel_ids: [...] }` | Add links (ignore existing); verify ids exist; cap batch size (e.g. 500). |
| DELETE | `/api/tags/:id/assign` | `tags.assign` | `{ personnel_ids: [...] }` | Remove links. DELETE-with-body has precedent in the codebase. |

Validation rules:
- `name`: string, trim, 1–30 chars after trim, reject empty; duplicate check is
  case-insensitive.
- `color`: normalize to `#RRGGBB` (uppercase). Accept only 6-digit HEX; reject other
  formats on the server (the frontend converts `rgb(...)` before sending).

List/detail changes (helper `backend/utils/personnelTags.js`):
- `getTagsByPersonnelIds(ids)` → `Map<personnel_id, [{ tag_id, name, color }]>` sorted by
  name, in one query; attach `tags` array to each row (additive field).
- Add to: `GET /api/employees`, `GET /api/employees/contract`, archived/trash state list
  endpoints (`recordStateController`), `GET /api/employees/:id`,
  `GET /api/employees/contract/:id`. Skip when the user lacks `tags.view`.
- Filter: `GET /api/employees` accepts a tag filter (list of tag ids) that requires
  **all** selected tags (match-all). Check how `filters` is parsed in the controller and
  mirror the existing pattern. COS/JO page filters are client-side over loaded rows
  (`ContractofService.jsx` `filteredContracts`); apply the match-all filter there in the
  same place (note: same pagination behavior as its other filters).

## Frontend

New files:
- `frontend/src/api/tagApi.js` — `getTags`, `createTag`, `updateTag`, `deleteTag`,
  `assignTag(tagId, personnelIds)`, `unassignTag(tagId, personnelIds)`.
- `frontend/src/context/TagContext.jsx` (provider inside the authenticated layout, like
  `AccountContext`/`ThemeContext`) — one shared tag list, refresh after create/edit/delete,
  exposes permission flags (`canCreate`, `canAssign`, `canEdit`, `canDelete` from the
  existing permission mechanism).
- `frontend/src/components/tags/`:
  - `TagDots.jsx` — fixed-width button cell; shows first 3 dots by name + `+N`; hover and
    focus open a tooltip (portal, follows app tooltip style) listing every tag as dot +
    name; clicking opens `TagPicker`. Accessible label lists the names.
  - `TagPicker.jsx` — popover anchored to the dots cell, the profile `+ Add tag` button,
    or the bulk action button. Lists tags with color dot + checkbox (toggle on applies at
    once; toggle off opens `ConfirmDialog` first). Contains a "New tag" form (name with
    30-char counter, `TagColorPicker`) when `canCreate`, and a "Manage tags" button when
    `canEdit`/`canDelete`. Loading/empty/error states handled; errors shown by `ToastHost`.
  - `TagChips.jsx` — profile chips (color dot + name, click asks to remove) + `+ Add tag`.
  - `TagManager.jsx` — modal listing all tags with rename, recolor (inline
    `TagColorPicker`), and delete (confirm; warns it removes the tag from all records).
    Shown only with `tags.edit`/`tags.delete`.
  - `TagColorPicker.jsx` — 8 preset swatches, custom color wheel (`<input type="color">`),
    HEX field (accepts `#RRGGBB`; converts pasted `rgb(r, g, b)`), live dot + sample chip.
    Presets must read in light and dark theme. Every dot gets a thin outline (theme border
    token) so very light/dark colors stay visible. No `force-light-theme`.
- `frontend/src/styles/components/Tags.css` — theme tokens only.

Edits:
- `backend/...` see above.
- `frontend/src/components/employees/EmployeeTable.jsx` and
  `frontend/src/components/contracts/ContractofServiceTable.jsx` — add the fixed-width
  **Tags** column (near the name), render `TagDots`. Also render in archive/trash modes
  since the tables are reused there. Check table grid/colspan/checkbox header alignment
  and responsive CSS; confirm no horizontal scrollbar at common widths.
- `frontend/src/pages/Employees.jsx` and `frontend/src/pages/ContractofService.jsx`:
  - Load tags into the context used by rows; update row `tags` locally after assign/
    unassign; reload list after tag delete if needed.
  - Add **Tag** action to `BulkActionBar` (opens `TagPicker` applying to `selectedIds`).
  - Add tag filter state, pass through the existing filter pipeline and active-filter
    chips (match all selected tags).
- `frontend/src/components/employees/EmployeeToolbar.jsx` and
  `frontend/src/components/contracts/ContractofServiceToolbar.jsx` — add a Tags group to
  the existing `FilterDropdown` (multi-select, colored dot + name) and the active filter
  chips.
- `frontend/src/components/employees/ProfileHeader.jsx` and
  `frontend/src/components/contracts/ContractServiceProfileHeader.jsx` — show
  `TagChips` near the name; update profile `tags` after changes.
- `frontend/src/components/employees/EmployeeRow.jsx` if the cell is rendered there
  (check where columns are produced before editing).

Do not: add exports/tag columns to PDF/XLSX, write history entries, add tag search or
sorting, add a Settings page for tags, or touch unrelated screens.

## Steps in order

- [x] **1. Database migration**
  - [x] Inspect `personnel`, `users`, and `personnel_tags`-free schema on `hris_test`
        (state env/DB target before running anything). `personnel.personnel_id` and
        `users.id` are INT; collation `utf8mb4_0900_ai_ci`; MySQL 8.0.46; `hris_test`.
  - [x] Write `backend/migrations/migrate_personnel_tags.js` (idempotent: `CREATE TABLE IF
        NOT EXISTS`; safe to re-run).
  - [x] Run against `hris_test` (direct run + second run), confirm tables/FKs/indexes and
        case-insensitive duplicate-name rejection. `hris_test` was synced directly;
        repeat the `hris_test` refresh after the migration is applied to live `hris`.
  - [x] Confirm `autoMigrate` picks the file up: `runPendingMigrations()` on `hris_test`
        ran `migrate_personnel_tags.js` and recorded it in `schema_migrations`. Fresh-install
        path uses the same migration order (all pending run when a new DB is empty).
        **Not yet applied to live `hris`** — it will apply on the next backend start
        against `.env.local` (or run manually with user approval).

- [x] **2. Backend permissions and API**
  - [x] Add `tags` module + role defaults in `backend/utils/permissions.js` (admin `full`;
        user action map `{ view, create, assign }`; `defaultPermissions` handles a map default).
  - [x] `personnelTags.js` helper (tags for ids, single record, has-tags-view check, `attachTags`).
  - [x] `tagController.js` + `tagRoutes.js` (CRUD + assign/unassign, validation, 400/403/
        404/409 conventions).
  - [x] Mount `/api/tags` in `backend/app.js`.
  - [x] Attach `tags` to employee/contract list + detail + archive/trash rows (only with `tags.view`).
  - [x] Add match-all tag filter to `GET /api/employees` (`tags` query = comma-joined tag ids).
        COS/JO stays a browser-side filter over loaded rows (frontend step 4).
  - [x] Check `resetData.js`: deleting `personnel` cascades `personnel_tags`; the `tags` list
        stays. Documented in `BACKEND_GUIDE.md` / `DATABASE_GUIDE.md`.

- [x] **3. Frontend foundation**
  - [x] `tagApi.js`, `TagContext` (with permission flags); `TagProvider` mounted in
        `layout/mainlayout.jsx` inside `AccountProvider`.
  - [x] `TagDot`, `TagColorPicker`, `TagPicker`, `TagDots`, `TagChips`, `TagManager`, `Tags.css`.
  - [x] `utils/tagColor.js` + `frontend/tests/tagColor.test.mjs` (4/4).
  - [x] `npx eslint` on all new/changed frontend files: clean; `npm run build` in `frontend/`: passed.
  - Note: these components are not placed on any page yet (Step 4/5). No browser check yet.

- [x] **4. Tables, bulk action, filters**
  - [x] Tags column in both active tables (`EmployeeTable` column key `tags`; `ContractofServiceTable`
        active-only header/cell, 72px fixed width, max 3 dots + `+N`). Archive/trash columns are
        deliberately unchanged in v1 (their APIs still return `tags`, and tags stay on the record).
        Employee active col widths trimmed so the 72px Tags column fits the 900px minimum; contract
        active table percentages total 77% + fixed columns, so the new column still fits.
  - [x] Bulk **Tag** action in both pages (`BulkActionBar` opens `TagPicker` for the checked rows;
        disabled without `tags.assign`; picker checkboxes show the intersection of selected rows).
  - [x] Tag filter group + active filter chips in both toolbars (match all). Employees sends
        `tags` to `GET /api/employees` and syncs it in the URL/filterKey (`tags` param); COS/JO
        filters client-side and keeps `tagFilter` in `listState` for profile return.
  - [x] Single-row remove confirmation (TagPicker), row update after assign/unassign, quiet
        re-read on tag rename/delete (`listVersion`).

- [x] **5. Profiles**
  - [x] Tag chips + `+ Add tag` on Plantilla and COS/JO profile headers, placed in the
        center area of the header card (between the name block and the action buttons) so
        they add no new header row; they wrap inside that center column and stack below
        the name at 1280px and narrower.
  - [x] Chips are read-only on archived/trashed profiles (`TagChips` `readOnly` prop).
  - [x] Profile saves refetch the record, whose endpoint re-attaches tags, so tags stay
        intact after edit/save.

- [ ] **6. Tests and checks**
  - [x] Backend DB test `backend/tests/personnelTags.test.js`: CRUD, validation (name 1–30,
        duplicate case-insensitive, bad HEX), role permission defaults (user create/assign,
        admin edit/delete), assign/unassign, list includes tags, match-all filter, cascade on
        tag delete and personnel hard delete. Run with
        `ENV_FILE=.env.test node tests/personnelTags.test.js` — passed 2/2. (Archived/trash
        rows keeping tags is by design: no archive code touches `personnel_tags`; checked
        by reading, not by a separate test.)
  - [ ] Nearby regression tests that touch employee list/contract list/record state.
  - [ ] `cd frontend && npm run build`; `npm run lint` in `frontend/` if practical.
  - [ ] UI check in the dev app (backend + Vite, against `hris_test`): create tag, assign
        one row, bulk assign, hover tooltip with many tags, filter all-match, profile chips,
        remove confirm, edit/delete tag permissions. Not done in a browser = report as not
        verified.

- [ ] **7. Docs and wrap-up**
  - [ ] Update [DATABASE_GUIDE.md](DATABASE_GUIDE.md) (2 tables, FKs/indexes, lifecycle),
        [BACKEND_GUIDE.md](BACKEND_GUIDE.md) (routes/permissions), [FRONTEND_GUIDE.md](FRONTEND_GUIDE.md)
        (components, table column, filter), [SECURITY_RULES.md](SECURITY_RULES.md) (tags
        permissions), [PROJECT_KNOWLEDGE.md](PROJECT_KNOWLEDGE.md), [CURRENT_STATE.md](CURRENT_STATE.md),
        [CHANGELOG.md](CHANGELOG.md), [TASK_TRACKER.md](TASK_TRACKER.md).
  - [ ] Optional: add ADR-006 "Shared personnel tags with per-module permission" and list
        it in `docs/decisions/README.md` if the architecture change merits one.
  - [ ] Update this plan: tick boxes, write the session log entry, state remaining work.
  - [ ] Run `node docs/check-docs.mjs`.

## Known limits and notes

- The table shows only 3 dots + `+N`; all names are in the hover tooltip and the picker.
- Custom colors can be close to each other or low contrast; the dot outline keeps them
  visible, and the name is always in the tooltip/chips.
- COS/JO page filtering works client-side over the loaded page (same as its current
  filters); tag filtering follows that pattern.
- No bulk "remove tag from many" action in v1; unassign is per record after confirmation.
- No tag search inside the picker in v1; add it if the tag list grows large.
- No cap on tags per record; keep the tooltip list scrollable if it gets long.

## Session log (add one row at the end of every session)

| Date | Session summary | Next step |
| --- | --- | --- |
| 2026-12-22 | Discussed and settled all design decisions with the user. Wrote this plan file. No code changed, no schema changed, working tree clean before this file. | Step 1: database migration. |
| 2026-12-22 (session 1) | **Step 1 done on `hris_test` only.** Added `backend/migrations/migrate_personnel_tags.js` (creates `tags` and `personnel_tags`, indexes, FKs, unique name). Ran on `hris_test` with `ENV_FILE=.env.test`: tables/FKs/indexes verified, re-run is idempotent, duplicate name with different case rejected (`ER_DUP_ENTRY`) and rolled back. `autoMigrate` run on `hris_test` applied the file and recorded it in `schema_migrations` (also applied older pending `migrate_user_status_pending_approval.js` on the test schema). Updated `DATABASE_GUIDE.md` and `CHANGELOG.md`. Migration is **not** applied to live `hris` yet. No backend routes or frontend changes yet. | Step 2: backend permissions (`tags` module) and `/api/tags` API, tags in list/detail responses, tag filter. |
| 2026-12-22 (session 2) | **Step 2 done (backend).** Added `tags` permission module + role defaults (`backend/utils/permissions.js`), `utils/personnelTags.js`, `controllers/tagController.js`, `routes/tagRoutes.js`, mounted in `app.js`; tags attached to employee/contract list, detail, archive/trash rows when `tags.view`; match-all `tags` filter on `GET /api/employees`; `resetData.js` checked (cascade keeps tag list). Updated `BACKEND_GUIDE.md`, `SECURITY_RULES.md`, `CHANGELOG.md`. Checks: `node --check` on touched files; `backend/tests/personnelTags.test.js` 2/2 on `hris_test`; `permissionCoverage.test.js` 4/4; `dashboardPermission`, `historicalRecord`, `purgeTrashSelected`, `contractProfileSave` pass. `trashListState.test.js` fails (2 tests) from a pre-existing test-stub gap (`readListParam` missing from its stub `employeeController`) — unrelated to tags, not fixed. Frontend `npm test` has 11 pre-existing unrelated failures (leave/plantilla/settings tests). No frontend tag code yet. | Step 3: frontend foundation (`tagApi.js`, `TagContext`, `TagColorPicker`, `TagPicker`, `TagDots`, `TagChips`, `TagManager`, `Tags.css`), then Step 4 tables/bulk/filter. |
| 2026-12-22 (session 3) | **Step 3 done (frontend foundation).** Added `api/tagApi.js`, `context/tags.js`, `context/TagContext.jsx` (`TagProvider` mounted in `layout/mainlayout.jsx` inside `AccountProvider`), `components/tags/{TagDot,TagColorPicker,TagDots,TagPicker,TagChips,TagManager}.jsx`, `styles/components/Tags.css`, `utils/tagColor.js`, `frontend/tests/tagColor.test.mjs`. Updated `FRONTEND_GUIDE.md`, `CHANGELOG.md`. Checks: `tagColor.test.mjs` 4/4, `permissionGate`/`permissionPages` 10/10; `npx eslint` on the new/changed files clean (fixed `set-state-in-effect` by promise-deferred reload and render-time prop sync); `cd frontend && npm run build` passed. Nothing wired to tables/profiles yet; no browser check; nothing committed. | Step 4: tables, bulk action, filters (`EmployeeTable`, `ContractofServiceTable`, `EmployeeToolbar`, `ContractofServiceToolbar`, `Employees.jsx`, `ContractofService.jsx`, archive/trash reuse). |
| 2026-12-22 (session 5) | **Step 5 done (profile chips) + fixes.** Wired `TagChips` into `ProfileHeader.jsx` (Plantilla) and `ContractServiceProfileHeader.jsx` (COS/JO) in a new `.profile-header-tags` center column between the name block and the actions (`EmployeeProfile.css`; left section no longer stretches). Chips read-only on historical profiles (`TagChips` `readOnly`). Pages pass `employee.tags` and update state on change. Row tags now re-sort A-Z (case-insensitive, `tag_id` tie-break) immediately after assign; backend already returns tags ordered A-Z. Earlier in the day: tag filter key fix (`activeFilters.tags`), advanced Reset clears tags, modern `Tags.css`, Tags column moved first. `npm run build` passed. **Not verified:** no browser/UI check; nothing committed. | Step 6: browser checks on `hris_test`; Step 7 docs wrap-up. |
| 2026-12-22 (session 4) | **Step 4 done (tables, bulk action, filters).** Wired tags into `Employees.jsx` + `EmployeeTable`/`EmployeeRow`/`EmployeeToolbar` and `ContractofService.jsx` + `ContractofServiceTable`/`ContractofServiceToolbar`: 72px Tags column (only when `tags.view`; active lists only — archive/trash reuse deferred, their APIs already attach tags), row `TagDots` opening `TagPicker`, row state update on assign/unassign, confirm before remove (inside picker), bulk Tag action (disabled without `tags.assign`), Tags filter group in the advanced panel + active chips + reset/clear, match-all filtering (Employees via server `tags` query + URL `tags` param + `filterKey`; COS/JO client-side + `listState`), quiet list refresh when `listVersion` changes. CSS: `Employees.css` active col widths trimmed and `col-tags` added; `ContractServiceTable.css` `col-tags`/tags cell; `Tags.css` `.tag-cell-wrap`. Updated `FRONTEND_GUIDE.md`, `CHANGELOG.md`. Checks: `npm run build` passed, `tagColor.test.mjs` 4/4; `npx eslint` on touched files shows only pre-existing errors (unused vars / existing setState-in-effect / self-assign in unchanged lines), no errors from new code. **Post-step fixes:** moved the Tags column to the first data column after the checkbox, restyled `Tags.css` (modern look), and fixed the Employees tag filter sending `tagFilter` instead of the server's `tags` query key (`activeFilters.tags`); build passed after each fix. **Not verified:** no browser/UI check, no archive/trash tags column, nothing committed. | Step 5: profile chips (`ProfileHeader.jsx`, `ContractServiceProfileHeader.jsx`); then Step 6 browser checks and Step 7 docs wrap-up. |
| 2026-12-22 (session 6) | **Tags UI polish, Position Management new title, release prep.** Added tag search + "Uncheck all" to `TagPicker` (confirm dialog, clears every checked tag); added search, "New tag" form, and "Delete all tags" (passcode prompt via `ServiceRecordAuthDialog`, then confirm; `deleteAllTags` in `TagContext`) to `TagManager`; fixed the `New tag` button shrinking in the picker body (`flex-shrink: 0`); reduced the gap between tag dots and row numbers in both active tables; moved the Service Record selection bar to the shared floating `BulkActionBar`. `POST /api/positions` now accepts `newPositionTitle` + `newPositionCode` (creates the `positions` row in the same transaction; duplicate title 409) and `PositionCreateModal` has a "New position title" mode; frontend `validateNewPositionTitle`. Tags permissions are in Roles and Permissions (`tags` module: standard user create/assign, admin edit/delete; existing users get defaults automatically, no migration). Release notes drafted in `release-notes-1.7.0.md` (tags shared between users, tags in Roles and Permissions, fixes, release-day checklist). Checks: position create tests backend 10/10 + frontend 10/10, frontend build passed. **Not verified:** browser UI, tags DB test re-run, live `hris` migration; nothing committed. | Release day: bump version (1.6.16 -> 1.7.0), build, fill installer hashes, publish. |

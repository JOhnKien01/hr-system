# Database Guide

> Source-level facts verified against migration scripts, `config/db.js`, and controller SQL (2026-11-30). Live `information_schema` row counts/triggers are **[unverified]** in this audit. Read **before** any database-related change.

- **Technology:** MySQL 8 (local office server by default; Aiven remote supported via `DB_SSL_CA`). Connection: `mysql2/promise` pool in `backend/config/db.js`.
- **Naming/casing:** backend speaks snake_case column names; lookups reference integer IDs (FK columns `*_id`).

## Timezone rules (Critical)

- Every pool connection runs `SET time_zone = '+08:00'` on creation (`config/db.js`), and the pool pins `timezone: '+08:00'` so the wire always carries Philippine wall-clock values. `DATE` columns are returned as plain `YYYY-MM-DD` strings (`dateStrings: ['DATE']`) — no JS `Date` objects cross a query boundary. The app assumes Asia/Manila (UTC+8, no DST). **Never** bind a JS `Date` as a query parameter or convert business dates through local time. `testConnection()` loudly errors if the pin did not take.

## Migration and rollback procedures

- **Mechanism:** each `backend/migrations/migrate_*.js` is a standalone, self-terminating Node script run manually (`node migrations/migrate_X.js` from the `backend/` directory). **There is no runner and no tracking table** — idempotency is achieved by pre-checking `information_schema` (tables/columns/statistics) or `CREATE TABLE IF NOT EXISTS`, then `ALTER TABLE ... ADD COLUMN` guarded by the same checks. Follow exactly that pattern for any schema change; keep historical migrations untouched.
- **Rollback:** none automated. A rollback = a new migration script reverting the change; destructive reverts need explicit user authorization.
- Migrations must actually be run on each schema — a source-level test that only reads the migration file does not prove the table exists. `position_history_manual` was created on 2026-11-28 after its unapplied migration made the position-detail endpoint 500.

## Separate test schema (`hris_test`)

- Created 2026-11-25 as a **schema-only copy** of the live `hris` database on the same MySQL server: 39 base tables and both insert triggers **[unverified in this audit]**, with only non-personal reference/config rows copied (`area_code`, `area_type_code`, `contract_employment_types`, `eligibility`, `employment_statuses`, `operating_unit`, `organizational_units`, `place_assignment`, `position_level`, `positions`, `ppa_attribution`, `retirement_settings`, `plantilla_information` — 150 items **[row count unverified]**). `personnel`, `official_employment`, `service_record`, `users`, audit trails, sessions and certificates are **empty**. No live row was modified.
- `backend/.env.test` is a gitignored copy of `.env.local` with `DB_NAME=hris_test`. Every DB-backed test harness now loads `process.env.ENV_FILE || '.env.local'`, so run integrations with `ENV_FILE=.env.test node tests/<file>.test.js` from `backend/`. `.env.local` and `.env.aiven` stay pointed at live data; ignore rules in the root and `backend/.gitignore` cover `.env`, `.env.*`, `.env.local`, `.env.test` and `.env.aiven` while keeping both `.env.example` templates tracked.
- Tests must create their own employees/service records in this schema and clean them up; auth e2e needs a seeded user because `users` and `hris_sessions` are empty. Always verify `DB_NAME` before running `resetData.js` or `batchSeed.js` — they are destructive/additive against whichever schema the env selects.
- **Sync rule (mandatory):** after any migration applied to `hris`, any new table/trigger, or any change to reference/config data (positions, plantilla items, org units, employment statuses, code tables, retirement settings, etc.), refresh `hris_test` **before** running DB-backed tests. Compare `information_schema.TABLES`, `TRIGGERS` and the row counts of the 13 reference tables; add any newly introduced reference table to the copy set. Recreate/copy schema + triggers + reference rows only — never copy `personnel`, employment, service records, leave, audit, users, sessions, certificates or notifications into the test schema. Refreshing recreates the disposable test schema; an agent still needs explicit authorization before doing it.

## Schema overview

Legend: FK = `FOREIGN KEY`; U = `UNIQUE`. Several base tables (including `users`, `audit_log`, `system_log` and `pending_email_changes`) predate the repo and have no in-repo creation migration — verify live columns before relying on one.

### Personnel domain

| Table | Responsibility | Notable structure |
| --- | --- | --- |
| `personnel` | One row per employee (official + contract) | Name (incl. nullable `suffix_name` - added by `migrate_personnel_suffix_name.js` - and nullable `maiden_last_name`/`maiden_first_name`/`maiden_middle_name`; the old single `maiden_name` column was dropped by `migrate_personnel_drop_maiden_name.js` and is now derived from those three parts in the API's employee queries), DOB, nullable `birthplace` (added by `migrate_personnel_birthplace.js`), sex, citizenship, civil status, TIN, contact; `archived_at`, `trashed_at` soft-state; `mandatory_retirement_effective_date` (indexed) |
| `official_employment` | Plantilla employment data for official staff | FK → personnel; references plantilla |
| `contract_employment` | Contract employment (COS/JO) per employee | FK → personnel; type FK → `contract_employment_types` |
| `contract_information` | Legacy/current contract period details | FK → contract employment |
| `contract_service_record` | **Append-only** contract periods (created by `migrate_contract_service_record.js`, backfilled from `contract_information`) | FK → contract_employment **ON DELETE CASCADE**; FK → contract_employment_types |
| `service_record` | Service history (appointments, promotions, step-ups, mirrored suspension rows) | `separation_cause` closes a row; `voided_at`/`voided_by`/`void_reason` mark an erroneous entry (NULL = active); the flagged Original Appointment is protected from voiding in code (legacy no-flag rows fall back to the earliest row while other rows exist); no DB constraint enforces this; `plantilla_id` (nullable, FK → `plantilla_information` ON DELETE SET NULL, `migrate_service_record_plantilla.js`) records the item an appointment occupied — written for new appointments and backfilled on the row a promotion closes, so a void can restore the pre-promotion item; untouched historical rows stay NULL |
| `service_record_audit` | Immutable correction/void trail (created by `migrate_service_record_corrections.js`) | `action` (`corrected`/`voided`), `old_values`/`new_values` JSON, `reason`, `performed_by`, `performed_at`; indexes on record, personnel and time |
| `position_history_manual` | Manually entered **previous** holders for a plantilla item (created by `migrate_position_history_manual.js`, applied to `hris` and `hris_test` 2026-11-28) | No personnel FK — these are not employees; FK → `plantilla_information` **ON DELETE CASCADE**; `deleted_at` soft-delete, date-order check, index `(plantilla_id, deleted_at)`. Read by `GET /positions/history/:plantillaId`; if this table is absent the detail endpoint returns 500 |
| `service_record_separation` | One end-of-service entry per official employment (created by `migrate_service_record_separation.js`, idempotent) | UNIQUE FK → `official_employment` **ON DELETE CASCADE**; `separation_date`/`separation_reason` (one separation remark only — the `remarks` column was dropped by `migrate_service_record_separation_drop_remarks.js`); deliberately separate from `service_record.separation_cause`, which only closes an individual appointment row |
| `contact_information` | Per-personnel contact rows | FK → personnel |
| `personnel_eligibility` | Civil-service eligibility entries | FK → personnel |
| `personnel_suspension` | Suspensions (with mirrored service-record rows) | FK → personnel; `removed_at` (soft removal) plus nullable `removal_action` ENUM(`COMPLETED`, `LIFTED`) added by `migrate_suspension_removal_action.js` — written only on soft-remove, NULL on rows removed by older clients; nullable `status` ENUM(`ACTIVE`, `SERVED`, `LIFTED`) + `removed_on` DATE added by `migrate_suspension_status.js` — written on create, by the hourly suspension-end sweep (SERVED, `removed_on` = the end date) and by the manual remove route (LIFTED/SERVED + the actual removal date); NULL on legacy live rows until the sweep records them |
| `employee_leave_accounts` | One VL and one SL account per plantilla employee (created by `migrate_leave_ledger.js`) | UNIQUE `(personnel_id, leave_type)` — the duplicate-account guard; FK → personnel (RESTRICT). Accounts are created on plantilla creation and by the backfill/accrual job |
| `employee_leave_ledger` | **Append-only** leave transactions (accruals, leave usage, adjustments) — the source of truth for balances | FK → account **ON DELETE CASCADE**; `transaction_type` ENUM `ACCRUAL`/`LEAVE_DEDUCTION`/`ADJUSTMENT`; signed `earned` plus `absence_with_pay`/`absence_without_pay`; `period` CHAR(7) `YYYY-MM`; stored generated `accrual_period` (period only for `ACCRUAL`, else NULL) + UNIQUE `(leave_account_id, accrual_period)` = one accrual per account per month; `entry_group_id` groups the VL+SL rows of one UI entry; `corrects_ledger_id` FK → self **SET NULL**; five informational PARTICULARS day columns `vl_fl_days`/`sl_days`/`spl_days`/`wl_days`/`others_days` (DECIMAL(10,3) NULL, added by `migrate_leave_ledger_particulars.js`) — never part of the balance formula |
| `employee_leave_ledger_audit` | Immutable trail of **in-place line edits** (created by `migrate_leave_ledger_audit.js`) — the values before/after each edit, the reason and the actor | `leave_ledger_id` + `personnel_id`; `action` (`edited`), `old_values`/`new_values` JSON, `reason`, `performed_by`, `performed_at`; indexes on ledger, personnel and time |
| `leave_type_entitlements` | Configurable annual day allowances for leave categories without their own ledger account — FL/ML, SPL, Wellness (created/seeded by `migrate_leave_entitlements.js`) | `leave_code` UNIQUE; `days_column` maps the category to a whitelisted PARTICULARS column (`vl_fl_days`/`spl_days`/`wl_days`); `annual_days` DECIMAL(10,3) default 0; `updated_by`/`updated_at`. Edited under Settings → Leave Entitlements, read by the ledger's `annualOverview`; never used by the VL/SL balance formula |
| `plantilla_information` | Position items (SG, step budget) | FK `fk_plantilla_org_unit` → `organizational_units(id)` **ON DELETE SET NULL**; one active occupant per item enforced in code (`plantillaGuard`, FOR UPDATE lock + 409) |
| `organizational_units` | Unit overview for dashboard | `unit_code` UNIQUE |
| Lookup tables | `positions`, `operating_unit`, `place_assignment`, `area_type_code`, `position_level`, `ppa_attribution`, `employment_statuses`, `eligibility` | The runtime API is read-only (`GET /api/employees/dropdowns`; no lookup write API); the tables are ordinary DB tables |

### Platform domain

| Table | Responsibility | Notable structure |
| --- | --- | --- |
| `users` | Accounts | email UNIQUE-ish, bcrypt `password_hash`, `role` (always `'user'`; **no RBAC enforcement anywhere**), status active; `preferences` JSON; passcode columns (`security_passcode_hash`, `automatic_lock_enabled`, `automatic_lock_minutes`, plus progressive lockout `security_passcode_failed_attempts`, `security_passcode_locked_until`, `security_passcode_lock_level` (TINYINT, escalation 0–5) and `security_passcode_last_lock_duration_seconds` (SMALLINT UNSIGNED; 30/60/300/900/1800) — see `migrate_passcode_lockout.js` and `migrate_passcode_progressive_lockout.js`); `email_verified`; dedicated password-change OTP/auth state (`password_change_otp_hash` = HMAC verifier, `password_change_otp_expires_at` (5 min), `password_change_otp_attempts`, `password_change_otp_last_sent_at`, `password_change_otp_locked_until`, `password_change_otp_request_count`, `password_change_otp_request_window_start`, plus `password_change_auth_hash` and `password_change_auth_expires_at` for the single-use post-verification token; added by `migrate_password_change_otp.js` and `migrate_password_change_otp_auth.js`) — deliberately separate from the registration `verification_*` columns so the two flows cannot overwrite each other |
| `hris_sessions` | express-session store (auto-created at runtime by `utils/sessionStore.js`) | `session_id` PK, `data` MEDIUMTEXT, `expires` DATETIME + index; 15-min sweeper (also stores short-lived OAuth state/nonce for Google sign-in/link flows) |
| `pending_email_changes` | One-time email-change tokens (**no migration in repo** — assumed pre-existing) | user_id, new_email, token_hash, expires_at, ON DUPLICATE KEY UPDATE |
| `audit_log` | Personnel change history (native app-writes via `utils/auditLogger.js`) | personnel FK, module/action/severity helpers exported for the History page |
| `system_log` | System events written by server code via `utils/auditLogger.js` (e.g. the login row from `POST /auth/login`, email-change events, maintenance runs); no client-facing write endpoint | server-written log table |
| `certificate_history` | Generated certificates: metadata + stored-file reference | FK → personnel **ON DELETE SET NULL** + `employee_name` snapshot; `reference_number` UNIQUE; `request_key` UNIQUE globally (idempotency key — the controller looks it up **scoped by `personnel_id`**, and a key owned by another employee returns 409 `REQUEST_KEY_CONFLICT`); `stored_name` is a sha256-derived name (`[0-9a-f]{40}.<ext>`) so distinct keys cannot collide |
| `notifications` | Notification feed (shared event store) | `related_personnel_id` FK **SET NULL**, `dedup_key` UNIQUE, legacy `is_read`/`read_at` (unused since 2026-11; kept), indexes (created_at, is_read, type, related) |
| `user_notifications` | Per-recipient notification state (Notification Center) | PK `user_notification_id`; UNIQUE `(notification_id, user_id)`; `read_at` (NULL = unread), `archived_at` (NULL = active); FKs `notification_id` → `notifications` ON DELETE CASCADE, `user_id` → `users` ON DELETE CASCADE; indexes `(user_id, archived_at, read_at)`, `(notification_id)`; backfilled one row per active user per notification by `migrate_user_notifications.js` |
| `hr_maintenance_executions` / `hr_maintenance_execution_details` | Maintenance-run bookkeeping | `execution_id` VARCHAR PK; details FK CASCADE to executions, personnel FK SET NULL |
| `retirement_settings` | Single-row config (enforced via `id TINYINT` + seed `ON DUPLICATE KEY UPDATE id=id`) | enabled, grace_period_days 0–30, execution_time, timezone, updated_by |

## Entity relationships (verified FKs)

```
personnel ─┬─< official_employment
           ├─< contract_employment ─< contract_service_record; contract_information is legacy/current period detail
           ├─< contact_information
           ├─< personnel_eligibility
           ├─< personnel_suspension
           ├─< service_record
           ├─< employee_leave_accounts ─< employee_leave_ledger ──> employee_leave_ledger (corrects_ledger_id, SET NULL)
           └─< certificate_history (SET NULL, name snapshot kept)
plantilla_information >── organizational_units (SET NULL)
plantilla_information >── position_history_manual (CASCADE, manual previous holders only)
notifications >── personnel (SET NULL)
user_notifications >── notifications (CASCADE), users (CASCADE)
hr_maintenance_execution_details >── hr_maintenance_executions (CASCADE), personnel (SET NULL)
```

## Constraints, indexes, triggers

- FK behaviors in use: `CASCADE` (contract service records + maintenance details), `SET NULL` (unattributed references), default `RESTRICT` elsewhere. **No triggers or stored procedures are defined in the repo.** [Unverified whether the live DB carries any historically.]
- Indexes added by migrations: `service_record.idx_service_record_plantilla` (plantilla_id), `notifications` (created_at, is_read, type, related_personnel_id), `user_notifications` (uq (notification_id, user_id), (user_id, archived_at, read_at), (notification_id)), `hr_maintenance_execution_details` (3), `certificate_history` (personnel_id, generated_at), personnel mandatory-retirement date, 2 keys on `contract_service_record` (per employment; FK column), `hris_sessions.expires`, `employee_leave_accounts` (uq (personnel_id, leave_type), personnel_id), `employee_leave_ledger` (uq (leave_account_id, accrual_period), (leave_account_id, period), entry_group_id, corrects_ledger_id), home-grown UNIQUEs listed above. **[Exact indexes/triggers were not re-queried against the live DB in this audit.]**

## Historical record handling (Critical)

- Service records, contract periods, audit/system logs and certificate history are **append-only** for employment events: promotions/step-ups/suspensions *close* the previous record (set `separation_cause` + `date_to`) and append a new row. Never hard-DELETE service history through the API. An erroneous or duplicate service-record entry is **voided** (`voided_at`/`voided_by`/`void_reason`) via `POST /api/employees/:id/service-record/:srId/void`; the DELETE route answers 405. A data correction is allowed through `PUT` only with a required `reason`, and writes the old/new values, actor and timestamp into `service_record_audit`; active-record date overlaps are rejected (409). Physical deletes are limited to employee purge cascades and suspension mirror cleanup; leave-ledger line corrections are audited in place (see below).
- Delete semantics are layered: `archived_at` → `trashed_at` → hard purge (`recordStateController`). The direct soft delete (`DELETE /employees/:id`) sets `deleted_at` and clears `archived_at`, so an archived record still appears in the Trash list (`archived_at IS NULL`) instead of matching neither list. Purge is a real DELETE (FK-safe child-first); only users with explicit confirmation reach it, and certificate deletes additionally re-verify the account password (`verifySessionPassword`).
- Leave ledger rows are **append-only** too: balances are always recomputed by summing the account's rows, and a correction appends an `ADJUSTMENT` row (`corrects_ledger_id` → the corrected row, `earned` signed) instead of updating or deleting anything. Accruals stop at `service_record_separation.separation_date` (or, for archived/trashed staff, the last service-record end date); a separated employee keeps every account and row. Physical deletes occur on employee purge (ledger rows cascade from the account) and suspension mirror cleanup; line edits are audited in place below.
- The five PARTICULARS day columns are descriptive only: balances are never derived from them, and a grouped VL+SL entry keeps the same five values on both lines.
- **One exception: a manually entered line may be edited in place.** A typo is fixed with `PUT /api/employees/:id/leave-ledger/:entryId` (a `reason` is required); the values before the edit are preserved in `employee_leave_ledger_audit`, so the previous numbers are never lost and the change history shows them. An optional numeric `ledgerId` body field targets one line of a VL+SL entry that shares an `entry_group_id`; the group id still scopes the write to that employee's entry. Monthly accrual rows are NOT editable (their period is what makes the accrual idempotent) — post an adjustment for those.
- Notifications are never deleted by users: archiving sets `user_notifications.archived_at` for that recipient only; the shared `notifications` row and every other recipient's state are untouched. `notifications.is_read`/`read_at` are legacy (unused) — read state now lives in `user_notifications.read_at`.

## Data integrity rules

- `plantillaGuard.js`: one active official per plantilla item, enforced with a `SELECT ... FOR UPDATE` inside the caller's transaction + 409 `PlantillaConflictError`. Archived/trashed/deleted personnel never occupy an item.
- Duplicate protection relies on DB UNIQUEs + code checks: duplicate TIN → 409 `DuplicateTinError`; email uniqueness; `dedup_key` prevents re-notifications; `request_key` makes certificate generation idempotent (scoped to the employee in code); email-verification PIN attempts capped (`users.verification_attempts` ≥ 5 → 429).
- Mirroring: suspension create/update writes a matching service-record mirror row (cause contains "suspen" method); soft-remove deletes that mirror in the same transaction, and `scripts/reconcileSuspensionMirrors.js` repairs drift. The Service Record's suspension rows are rendered from `personnel_suspension` (via `GET /suspensions`), not from the mirror, so a Served or Lifted suspension stays in the employee's history after its mirror is removed.
- Query reads: parameterized statements everywhere; transactions for any multi-write operation with rollback on error.

## Destructive operations (Critical — require explicit authorization)

- `backend/scripts/resetData.js` / `npm run reset[|:all|:dry]` — deletes all rows child-first in one transaction (`service_record`, `official_employment`, `contract_service_record`, `contract_employment`, `contract_information`, `contact_information`, `personnel_eligibility`, `personnel_suspension`, `employee_leave_accounts` (its ledger cascades), `personnel`, `audit_log`), preserving reference/config tables; does **not** touch users, notifications, certificates, sessions. **Never run without explicit user approval.**
- `migrate_remove_export_logs.js` — destructive by design (drops removed `export_log*` tables). Do not add similar drop-scripts without approval.
- `migrate_remove_lookup_audit.js` — one-time approved cleanup after the unused lookup write API was removed: drops `lookup_audit`, refuses to run if the table holds any rows (audit data is never dropped silently), and is a no-op when the table is absent.
- `batchSeed.js` is additive-only (posts through the real bulk API with `--dry-run` support); seed data still writes to the **real** database — use `seed:dry` or explicit authorization first.

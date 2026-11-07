# ADR-003: Append-only history + archive→trash→purge soft-delete lifecycle

- **Date:** decided before this repo's history; recorded 2026-11-07
- **Status:** Accepted

## Context

HR records are legally/operationally historical: a promotion or step increment must not erase the appointment it replaced; contracts keep their full period chain; the audit trail must survive record changes. But users also need record hygiene (remove, restore, permanence decisions). Business labels in `separation_cause` ("Promotion", "Step Increment…", retirement) show user-aware closures.

## Decision

Two-layer integrity model (verified in `controllers/employeeController.js`, `recordStateController.js`, `utils/contractServiceRecord.js`, `migrate_contract_service_record.js`):

1. **Append-only business history.** `service_record` and `contract_service_record` sequences are created by *closing* the current row (set `date_to`/`separation_cause`) and inserting a new one; nothing overwrites a closed record's identity. `audit_log`/`system_log` are written fire-and-forget by `utils/auditLogger.js`. `contract_service_record` also backfilled history from `contract_information`.
2. **Soft-delete lifecycle.** personnel records move `archived_at` → `trashed_at` → hard purge, enforced by `recordStateController`, with bulk operations, a purge *preview*, and password re-verification for destructive certificate deletes (`verifySessionPassword`). External keys use `ON DELETE SET NULL` + name snapshots (`certificate_history.employee_name`) so history decouples gracefully.

## Alternatives considered

- **Overwrite-in-place (mutable records):** rejected — loses the appointment/step chain the HR domain requires.
- **Full event-sourcing:** rejected — unnecessary; closure columns + append give the required history with simple queries.
- **Immediate hard delete:** rejected — destructive-by-default across a UI used by HR staff.

## Consequences

- Integrity rules: never UPDATE closed business rows' history, never hard-delete outside the purge path, DELETE cascades deliberately limited (`contract_service_record` FK CASCADE; most references SET NULL).
- Queries need to respect lifecycle flags; `plantillaGuard.js` explicitly excludes archived/trashed/deleted personnel from occupancy.
- Destructive `scripts/resetData.js` is the only sanctioned bulk wipe and is permission-gated and approval-required.

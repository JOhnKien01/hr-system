# ADR-002: Pin every DB session and DATE handling to Asia/Manila (+08:00)

- **Date:** decided before this repo's history; recorded 2026-11-07
- **Status:** Accepted

## Context

The office MySQL runs in `Asia/Manila` while cloud MySQL hosts (Aiven) may run UTC; the deployment's time_zone tables are not loaded, so named zones cannot be used. An earlier bug shifted timestamps 8 hours (login at 09:36 read as 09:36Z) and DATETIME construction via JS `Date` objects drifted business dates a day (e.g. `2011-06-01 → May 31`) because the wire format differs per host.

## Decision

`backend/config/db.js` pins the pool to `timezone: '+08:00'` (Manila is fixed UTC+8, no DST) and runs `SET time_zone = '+08:00'` on every new connection, so the wire always carries Philippine wall-clock values on any host. DATE columns return as plain strings (`dateStrings: ['DATE']`), and no JS `Date` object is ever bound as a query parameter. `testConnection()` logs `db_session_timezone_mismatch` loudly if the pin doesn't take. Frontend complements this with `hooks/usePhilippineToday.js` (no date library).

## Alternatives considered

- **UTC everywhere + convert in the UI:** rejected — business semantics (service record dates, contract grace periods, retirement effective dates) are wall-clock Philippine dates; double conversion reintroduced the drift.
- **Named time zones (`SET time_zone = 'Asia/Manila'`):** rejected — the DB lacks loaded tz tables.
- **Per-host config:** rejected — moving the app between office MySQL and Aiven must not rewire date logic.

## Consequences

- Zero timezone-dependent behavior differences between hosts; business dates render consistently.
- Any new code must follow the rules (string dates, `+08:00`, no `Date` bindings for business dates) or silently re-introduce the shift bug; the guidebook makes this a 🔴 rule.

# ADR-001: Sessions persisted in MySQL rather than memory

- **Date:** decided before this repo's history; recorded 2026-11-07
- **Status:** Accepted

## Context

The HRIS runs on a shared office backend that restarts during maintenance and updates. Express' default `MemoryStore` loses every session when the process exits, so a restart would sign out every user — experienced as "the system logs me out by itself." The deployment is LAN-only, one office machine, MySQL already present.

## Decision

Persist sessions in MySQL via the custom store in `backend/utils/sessionStore.js` (`hris_sessions` table: `session_id` PK, `data` MEDIUMTEXT, `expires` DATETIME + index), with a 15-minute expired-row sweeper. The store is created automatically at runtime; the session cookie remains httpOnly with 7-day maxAge. (`app.js` refuses to start without `SESSION_SECRET`.)

## Alternatives considered

- **MemoryStore (Express default):** rejected — restarts sign everyone out.
- **Redis / file store:** rejected — adds an infrastructure dependency the office deployment doesn't run.
- **JWTs client-side:** rejected — httpOnly-cookie session semantics were already the security model (no XSS-readable token).

## Consequences

- Restarts keep users logged in; sessions survive backend redeployments.
- Session lifecycle depends on MySQL availability (`hris_sessions` has no repo migration — it's created by the store on first run).
- Row-sweep query runs every 15 minutes; long-lived sessions are stored as serialized MEDIUMTEXT.

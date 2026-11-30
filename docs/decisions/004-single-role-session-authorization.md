# ADR-004: Session-presence authorization without role enforcement

- **Date:** current behavior recorded 2026-11-07
- **Status:** Accepted (revisit when RBAC is requested)

## Context

The schema carries a `users.role` column and tests fixture `'admin'` roles, but the runtime code has **no role-based middleware**: registration always writes `role='user'`, and every protected endpoint is guarded by `requireSession` (passport session) plus per-route limiters and confirmations. Deployed to one HR office over a trusted LAN. Operational rules live in [SECURITY_RULES.md](../SECURITY_RULES.md) §Authorization.
## Decision

Authorization remains session-presence: `requireSession` for all non-public routes (per-router or per-route), retained server-side revocation (`deserializeUser` rejects non-active users), address-level rate limiting, current-password/passcode re-verification for destructive actions. **No `requireAdmin` semantics are invented** — agents must not layer fake RBAC on the dormant `role` column.

## Alternatives considered

- **Real RBAC (`role` based middleware):** rejected for now — no endpoint set is measured against roles; introducing it silently was rejected as fabrication.
- **Token-based API auth (JWT/bearer):** rejected — httpOnly cookie sessions are already the contract front and back.

## Consequences

- Every user can do everything a session permits; trust rests on LAN deployment + per-user passcode/confirmations.
- If RBAC is ever needed, it is a new designed feature (ADR then required), not a sprayable `role` check.

# Architecture Decision Records (ADRs)

Significant architectural decisions are recorded here — framework choices, database architecture, API design, authentication, deployment, major structural changes. **No ADRs for trivial implementation details.** If an agent makes a significant architectural decision (with user approval), add an ADR in the same change and list it below.

## Format

Each ADR is a Markdown file named `NNNN-short-title.md` and contains: **Title, Date, Status (Proposed / Accepted / Superseded by ADR-NNNN), Context (problem + facts), Decision, Alternatives considered, Consequences (including trade-offs).**

## How decisions here were recorded

ADRs numbered below were written retrospectively from verified code and code comments during the 2026-11-07 governance initialization — the decisions predate their ADR. New decisions are written contemporaneously.

## Index

| ADR | Title | Status |
| --- | --- | --- |
| [001-mysql-backed-sessions.md](001-mysql-backed-sessions.md) | Sessions persisted in MySQL rather than memory | Accepted |
| [002-philippine-timezone-pinning.md](002-philippine-timezone-pinning.md) | Pin every DB session and DATE handling to Asia/Manila (+08:00) | Accepted |
| [003-append-only-history-and-soft-delete.md](003-append-only-history-and-soft-delete.md) | Append-only service history + archive→trash→purge soft-delete lifecycle | Accepted |
| [004-single-role-session-authorization.md](004-single-role-session-authorization.md) | Session-presence authorization without role enforcement | Accepted |
| [005-preferences-architecture.md](005-preferences-architecture.md) | Central preference schema and generic preferences provider | Proposed |

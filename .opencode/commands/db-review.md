---
description: Database change review (read-only subagent)
agent: db-reviewer
subagent: true
---

Review the database-related changes (or: $ARGUMENTS if given) against `docs/DATABASE_GUIDE.md`: destructive-operation safety, append-only history preservation, migration-script pattern compliance, SQL safety/parameterization, and schema assumptions about tables without in-repo migrations (`users`, `audit_log`, `system_log`, `pending_email_changes`). Report in severity order with a final verdict.

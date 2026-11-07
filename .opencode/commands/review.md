---
description: Code review of changes (read-only subagent)
agent: code-reviewer
subagent: true
---

Review the current changes (or: $ARGUMENTS if given) — use `git diff` context via reading the working tree, not edits. Apply the full `code-reviewer` checklist: security (🔴), data integrity (🔴), regressions, convention fit. Report in severity order with file/line references and a final verdict.

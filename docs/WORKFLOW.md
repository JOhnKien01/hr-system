# AI Development Workflow

> Required process for every non-trivial change. See [AI_GUIDEBOOK.md](AI_GUIDEBOOK.md) §16 for the definition of done.

## 1. Understand the requested change

Restate the goal in one sentence before coding. If the request is vague ("build me X"), confirm the smallest version that does the core job before touching code.

## 2. Inspect the affected modules and dependencies

- Check `git status` first and preserve uncommitted user changes (see [AGENTS.md](../AGENTS.md) §Git safety).
- Identify which layer(s) the change hits: frontend page/component/util ↔ api module ↔ backend route/validator/controller ↔ schema.
- Read the matching guide first: [BACKEND_GUIDE.md](BACKEND_GUIDE.md), [FRONTEND_GUIDE.md](FRONTEND_GUIDE.md), [DATABASE_GUIDE.md](DATABASE_GUIDE.md), [SECURITY_RULES.md](SECURITY_RULES.md), [CODING_CONVENTIONS.md](CODING_CONVENTIONS.md).
- DB-related? Query or read the real schema (`information_schema` against the configured database) — do not assume columns.
- Auth/credentials? Read [SECURITY_RULES.md](SECURITY_RULES.md) and never modify guards, hashes, token logic, or rate limiters without explicit need.

## 3. Identify existing implementations

Search for a reusable implementation before writing one: backend `controllers/`, `utils/`, exported helpers; frontend `components/`, `utils/`, `hooks/`, `api/`. Import, don't duplicate. If nothing fits, decide the least new code that works — skip optional flexibility nobody asked for and keep the codebase's existing layering.

## 4. Plan the changes (with dependency & impact analysis)

State: files to touch, callers/fixtures affected, what stays untouched, risks (data, security, regressions). Impact analysis before shared-code changes ([AGENTS.md](../AGENTS.md) §Dependency and impact analysis): grep references to affected functions/components/tables/endpoints, list dependent features and possible regressions, and consider database integrity and historical-data implications before planning the full cross-module change. For anything structural (schema, API contract, new module), surface the plan to the user before large-scale generation; significant architecture decisions also get an ADR ([decisions/README.md](decisions/README.md)).

## 5. Implement the smallest complete change

Follow the conventions of the file you edit; keep changes small and focused; explain significant architectural decisions in the report. Do not refactor untouched code opportunistically.

## 6. Run relevant tests and validations

Before running anything, confirm the runtime and data target ([ENVIRONMENT_GUIDE.md](ENVIRONMENT_GUIDE.md) §Before you run a command). Do not use the installed app, the `HRIS-Backend` service, or a production database to verify a development change.

- Frontend: `cd frontend && npm test` (static, frontend-only).
- Backend: `ENV_FILE=.env.test node tests/<relevant-file>.test.js` from `backend/` — DB-backed tests target the disposable `hris_test` schema. `npm run test:db` runs the whole suite against it; plain `node ...` and plain `npm test` deliberately load `.env.local`/live data. Prefer the focused file(s) covering your change.
- Before DB-backed tests, refresh `hris_test` if `hris` gained schema or reference data since the last copy (mandatory sync rule in [DATABASE_GUIDE.md](DATABASE_GUIDE.md)). Refresh is test-schema-only but still needs explicit authorization when an agent performs it.
- Lint: `cd frontend && npm run lint`.
- Manual smoke: start backend (`npm run dev`) + frontend (`npm run dev`) in the development environment and exercise the path you changed when tests can't cover it. Never smoke-test against an installed deployment unless that deployment is the task.

## 7. Inspect the final changes for regressions

Diff review (`git diff` / `git status`) of every touched file, checking neighboring functionality that shares the code path. Special attention: snake_case/camelCase payload mapping across update endpoints, and anything touching service-record writes.

## 8. Update documentation when necessary

Anything that changed architecture, schema, routes, config, env vars, or workflows → update the matching file in `docs/` (and `backend/.env.example` for new env vars) in the same change. Documentation follows the implementation; keep one source of truth and cross-link.

Then the mandatory synchronization steps (details in [AGENTS.md](../AGENTS.md) §Documentation maintenance):

- New reusable discovery, decision, known bug, or workaround → prepend to the matching section of [PROJECT_KNOWLEDGE.md](PROJECT_KNOWLEDGE.md).
- Meaningful completed change → new entry directly below the `ENTRY ANCHOR` comment at the top of [CHANGELOG.md](CHANGELOG.md). That anchor is the file's only edit point (it is also the designated merge-conflict spot — on conflict keep both entries, newest date first, and never drop a co-worker's entry).
- If a substantial task used the Handoff section, refresh it (state → recently completed → outstanding issues → relevant files).
- If nothing needed updating, that conclusion must be justified in the final report, not skipped silently.

## 9. Report

The final report states:

- Files modified/created, and the implementation approach.
- Tests/commands actually run and their real results — including any pre-existing failures, plus `node docs/check-docs.mjs` for doc-affecting changes.
- Known limitations, incomplete work, and `[unverified]` claims.
- Documentation updated (guides, PROJECT_KNOWLEDGE, CHANGELOG, CURRENT_STATE/TASK_TRACKER where applicable), and destructive/irreversible operations requested (not executed) for approval.

The work is left **uncommitted** in the working tree unless the user explicitly asked for a commit; commit-request and message rules are in [AGENTS.md](../AGENTS.md) §Git safety.
## Anti-patterns (explicitly prohibited)

- Generating whole files from memory of "typical Express/React apps" without reading this project's equivalents.
- Adding a dependency for a few lines, a wrapper nobody asked for, or a second implementation of an existing utility.
- Skipping tests because "it's a small change."
- Committing, staging, stashing, tagging or creating branches without the user explicitly asking for it.
- Mutating the database directly (SQL scripts against the live DB) instead of a migration script.
- Claiming verification that never ran.

# AGENTS.md — AI Agent Instructions (Entry Point)

**Project:** Human Resource Information System (HRIS) for the Department of Transportation (DOTr).
**Stack:** React 19 + Vite (frontend) · Node.js + Express 5 (backend, CommonJS) · MySQL 8 (database).

At the start of every task, read this file plus the specific guide for the area you will touch:

| Document | Use it for |
| --- | --- |
| [docs/AI_GUIDEBOOK.md](docs/AI_GUIDEBOOK.md) | Central operating manual — coding conventions, priorities, task workflow, definition of done |
| [docs/ENVIRONMENT_GUIDE.md](docs/ENVIRONMENT_GUIDE.md) | Runtimes, verified commands, env/DB targets, Electron/service boundaries — **read before running anything** |
| [docs/BUILD_GUIDE.md](docs/BUILD_GUIDE.md) | Rebuilding the desktop app and installer, payload checks, post-install verification — **read before packaging** |
| [docs/RELEASE_NOTES_GUIDE.md](docs/RELEASE_NOTES_GUIDE.md) | Writing GitHub release messages in plain language for end users — **read before publishing a release** |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System architecture, modules, data flow |
| [docs/DATABASE_GUIDE.md](docs/DATABASE_GUIDE.md) | Schema, tables, migrations, soft-delete lifecycle — **read before any DB-related change** |
| [docs/BACKEND_GUIDE.md](docs/BACKEND_GUIDE.md) | API structure, routes, validation, error handling |
| [docs/FRONTEND_GUIDE.md](docs/FRONTEND_GUIDE.md) | Routing, state, API layer, forms, testing |
| [docs/SECURITY_RULES.md](docs/SECURITY_RULES.md) | Authentication, authorization, secrets — **read before touching auth or credentials** |
| [docs/WORKFLOW.md](docs/WORKFLOW.md) | Required task execution workflow |
| [docs/CODING_CONVENTIONS.md](docs/CODING_CONVENTIONS.md) | Naming, structure, formatting, reusable patterns |
| [docs/decisions/README.md](docs/decisions/README.md) | Architecture Decision Records (index) |
| [docs/PROJECT_KNOWLEDGE.md](docs/PROJECT_KNOWLEDGE.md) | Knowledge log: findings, known bugs, workarounds |
| [docs/CURRENT_STATE.md](docs/CURRENT_STATE.md) | Status snapshot, outstanding issues, warnings |
| [docs/TASK_TRACKER.md](docs/TASK_TRACKER.md) | Meaningful tasks and their statuses |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | Implementation history of meaningful completed changes |
| [README.md](README.md) | Setup, install, run, and test commands |

## Environments and execution safety (CRITICAL)

This repository has several distinct runtimes. They are **not interchangeable**: a dev server, a
packaged desktop build, the installed `HRIS-Backend` Windows service, and the production database.
Details, verified commands, and troubleshooting: [docs/ENVIRONMENT_GUIDE.md](docs/ENVIRONMENT_GUIDE.md).

| Environment | Intended use | Default agent behavior |
| --- | --- | --- |
| Frontend dev (`frontend/`, Vite `:5173`) | UI work, browser testing | Run it |
| Backend dev (`backend/`, `npm run dev`) | API work, integration checks | Run it |
| Electron dev (`electron .` from the repo) | Desktop-shell work | Use it, not the installed app |
| Build / test | Build and test verification | Use `ENV_FILE=.env.test` for DB-backed tests |
| Packaged build (`release/`) | Packaging verification | Only when packaging is the task |
| Installed app / `HRIS-Backend` service | Production | Only when explicitly requested |
| Production database | Real office data | Never during ordinary development |

- 🔴 **Never start, stop, restart, reinstall, uninstall, or reconfigure the `HRIS-Backend` NSSM
  service, the installed app under `C:\Program Files\DOTr HRIS`, `C:\ProgramData\HRIS`, or the
  installed MySQL service** unless the user explicitly asks for that operation. Stopping a dev
  server never requires touching them.
- 🔴 **Verify the active database before any command that reads or writes data.** `ENV_FILE`
  selects the env file relative to `backend/`; unset means `backend/.env.local` → local `hris`,
  which holds live office data, not a sandbox. `.env.test` is the disposable `hris_test`. The
  MySQL port does not identify the instance.
- 🔴 **Backend startup applies pending migrations automatically** (`utils/autoMigrate.js`), so
  starting the dev backend against a live database alters it. `npm run seed` writes through the
  API, and `npm run reset*` deletes personnel data from the selected database.
- 🟠 Frontend changes use the frontend dev server; backend changes use the backend dev server;
  full-stack work runs both (`npm run dev` also opens Electron). Do not switch to the packaged or
  installed app because a dev port is busy or a dev command fails.
- 🟠 A packaged app is **attach-only** to `HRIS-Backend` and never spawns a backend. Never start a
  second backend by hand on a machine running the service (duplicate schedulers).
- 🟠 Run `npm run package:dir` / `npm run installer:build` only when packaging or releasing is the
  task; they write `release/` and `installer/output/` and fail if the installed service is running
  from the build folder. Never commit their output.
- 🟡 If the intended runtime, env file, or database target cannot be identified, stop and ask.
  Never change production credentials or config to make development work.

## Installed global skills

The following global agent skills are installed and available automatically (do not reinstall per project):
`web-design-guidelines`, `webapp-testing`, `documentation-and-adrs`, `deployment-pipeline-design`, `design-taste-frontend`, `find-skills`, `mysql`, `playwright-best-practices`, `tdd`, `testing-best-practices`. Use them when relevant to the task.

## Automatic Skill Selection (MANDATORY)

Before acting on any task, skills are not optional — they are required whenever a task matches one:

1. Review the available skills and their descriptions.
2. Determine which skills are required or clearly applicable to the user's request (e.g. MySQL work → `mysql`, UI review → `web-design-guidelines`/`design-taste-frontend`, testing → `webapp-testing`/`playwright-best-practices`/`testing-best-practices`/`tdd`, docs/ADRs → `documentation-and-adrs`, CI/CD → `deployment-pipeline-design`, skill discovery → `find-skills`).
3. **Always invoke every required/applicable skill using the native skill tool before planning or implementing.** Do not skip a skill just because the task seems small or familiar.
4. Read and follow the skill's complete instructions before planning or implementing.
5. If multiple skills apply, load all of them.
6. Do not require the user to manually invoke `/skill:<name>` when a task clearly matches an installed skill — invoke it yourself.
7. Do not load unrelated skills just because they are available.
8. If no skill applies, proceed normally.

Skill selection and invocation must happen before performing the requested work. Treat a missed required skill as a process failure, not a shortcut.

## General conduct

- Inspect the relevant existing code **before** making changes. Understand the current implementation before proposing a replacement.
- Follow the established architecture: routes → controllers on the backend; pages → components → context/api → utils on the frontend.
- Prefer modifying existing implementations over creating duplicate systems.
- Avoid unnecessary dependencies and architectural changes. Check for an existing reusable function, utility, or component first.
- Never fabricate project functionality, database tables/columns, or API endpoints. Document only what exists.
- Never silently remove existing features.

## Development discipline

- Do not generate entire implementations blindly — trace their dependencies (imports, schema columns, API contracts) first.
- Prefer small, focused, maintainable changes. Explain significant architectural decisions in your report.
- Keep business logic in backend controllers/services and out of presentation code, where the existing architecture supports it.

## Database protection (CRITICAL)

- Before any database command, state the env file that will load (`ENV_FILE` unset ⇒ `.env.local`),   its `DB_HOST`/`DB_PORT`/`DB_NAME`, and whether the target is `hris_test`, local live `hris`, or the installed production database. Never print credentials. See [docs/ENVIRONMENT_GUIDE.md](docs/ENVIRONMENT_GUIDE.md) §Database safety.
- Inspect the real schema (see [docs/DATABASE_GUIDE.md](docs/DATABASE_GUIDE.md), or query `information_schema` against the configured DB) before modifying database-related code.
- Preserve existing relationships, foreign keys, constraints, indexes, and triggers.
- Never overwrite historical records — service records, contract service records, audit/system logs, and certificate history are append-only by design. Employment changes (promotions, step increments, renewals) append a new record and close the previous one. Service-record corrections are allowed only with a stored reason plus before/after audit (`service_record_audit`), and an erroneous entry is **voided** (`voided_at`), never physically deleted.
- Structural changes go through the idempotent `backend/migrations/migrate_*.js` script pattern — never ad-hoc `ALTER TABLE` in feature code.
- After any migration or reference-data change in the live/local `hris` schema, refresh the disposable `hris_test` copy before running DB-backed tests; never copy employee-owned rows into it (see [docs/DATABASE_GUIDE.md](docs/DATABASE_GUIDE.md)).
- Never run destructive database operations without explicit user authorization. In particular, `backend/scripts/resetData.js` (`npm run reset*`) wipes application data.
- A change that works with sample data is not proven safe for production data.

## Security (CRITICAL)

- Never expose credentials, tokens, or secrets in code, logs, reports, or commits. Real env files (`backend/.env.local`, `backend/.env.test`, `frontend/.env`) are gitignored — never track them.
- Preserve the session-cookie authentication (passport + MySQL-backed sessions) and all `requireSession` guards. Never bypass server-side permission checks.
- Validate input on the server even when the frontend validates (see `backend/middleware/validators.js` + `validate.js`, and inline checks in auth routes).
- Continue using the established response conventions: errors as `{ error }`, validation failures as `{ error, fields }`.

## Verification

- Run the relevant tests after implementing (frontend: `npm test`; backend: `npm run test:db` for DB-backed suites or `ENV_FILE=.env.test node tests/<file>.test.js` for one file — plain backend `npm test` and plain `node tests/...` load `.env.local`/live data. See [docs/WORKFLOW.md](docs/WORKFLOW.md)).
- Check for regressions in neighboring functionality before claiming completion.
- Do not claim something works without having run it. Report failed tests, incomplete work, and known limitations honestly.

## Documentation maintenance

- When architecture, the database schema, API routes, configuration, or important workflows change, update the corresponding document under `docs/` in the same change.
- Keep documentation consistent with the implementation. Do not document removed functionality as active.
- **Documentation synchronization (mandatory, every task):**
  1. Review all modified files and identify affected documentation (`DATABASE_GUIDE` ← schema, `BACKEND_GUIDE` ← routes, `FRONTEND_GUIDE` ← components/routing, `ARCHITECTURE` ← structure, `ENVIRONMENT_GUIDE` ← runtimes/commands/env/DB targets, `README` ← deps/env/commands, `SECURITY_RULES` ← auth/permission behavior, `WORKFLOW` ← procedures).
  2. Record a reusable discovery or decision (architectural behavior, constraint, known bug, workaround, non-obvious pitfall) in `docs/PROJECT_KNOWLEDGE.md`, and refresh its **Handoff** section at the end of substantial tasks.
  3. Record each meaningful completed change in `docs/CHANGELOG.md` (date, module, summary, key files, DB/breaking changes).
  4. Verify the documentation matches the final implementation, then state in the report which docs were updated — or explicitly why none were.
  - Never document unimplemented functionality; never assume planned features exist; never copy code wholesale into Markdown or create a file per feature. Source code is authoritative; documentation is the navigation layer.

## Git safety (CRITICAL)

- 🔴 Inspect `git status` before modifying files. **Never discard, overwrite, or restore over existing uncommitted user changes** — treat them as the user's work: leave them untouched and flagged in your report.
- 🔴 Never run destructive Git commands (`reset --hard`, `clean`, `checkout --` on user-modified files) without explicit authorization. Do not automatically commit, push, or reset; review modified files before finishing (editable permission rules already gate this — see [AI_GUIDEBOOK.md](docs/AI_GUIDEBOOK.md) §14).
- 🔴 **Never auto-commit or auto-push.** Agents must not commit or push changes on their own initiative — only when the user explicitly requests it. "Finish the task", "implement it", "fix it" and "make the changes" are NOT a request to commit.
- 🔴 **Never create a commit unless the user explicitly asks for it.** "Finish the task", "implement it", "fix it" and "make the changes" are NOT a request to commit. Leave the work in the working tree and report what changed; the user stages and commits (or asks the agent to) when they want it. The same applies to `git add`, `git stash`, `git tag`, branch creation and any history rewrite — wait for an explicit instruction.
- 🔴 When the user does ask for a commit, use a **Conventional Commits** message: `feat:`, `fix:`, `docs:`, `refactor:`, `perf:`, `test:`, `build:`, `chore:`, `style:`, `revert:` — optionally with a scope, e.g. `fix(leave): ...`. Keep the subject line in the imperative mood, under ~72 characters, and add a body only when it explains *why*. Never commit secrets, credentials or `.env` files, and never include unrelated changes in the same commit.
- 🟠 Avoid unrelated changes; a change to docs/tooling must not touch application files.
- 🟠 Branch workflow uses PRs (`backend` and `frontend` branches merged by PR, per git history).

## Dependency and impact analysis

🟠 Before changing shared functionality: identify affected modules/files, grep for references to the touched functions, components, tables, and endpoints, list dependent features and possible regressions (special attention to update-endpoint field casing and service-record writes), and plan the complete change across dependent modules. No shared component, table, API, or utility is ever treated as isolated.

## UI/UX consistency

🟠 Frontend changes reuse the established dialogs, tables, inputs, dropdowns, and ToastHost notifications — no native `alert`/`confirm`/`prompt` — handle loading/empty/error/success/disabled states, and leave unrelated screens untouched (component inventory: [docs/FRONTEND_GUIDE.md](docs/FRONTEND_GUIDE.md), conventions: [docs/CODING_CONVENTIONS.md](docs/CODING_CONVENTIONS.md)).

---
*Configure rules: permissions and agent/commands definitions live in `.opencode/` (committed) — see [docs/AI_GUIDEBOOK.md](docs/AI_GUIDEBOOK.md) §14. Root `opencode.json` is machine-local and gitignored.*
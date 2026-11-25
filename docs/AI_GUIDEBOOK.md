# AI Guidebook — Operating Manual for AI Agents

> **Read this file together with the root [AGENTS.md](../AGENTS.md), which is the instruction entry point.**
> This manual describes *how* to work in this repository. Every statement is based on the actual codebase (audited 2026-11-07). Where a described behavior is not fully verified, it is marked **[unverified]**.

**Rule priority used throughout this project:**

- 🔴 **Critical** — security, data integrity, destructive operations. Never violated, never negotiated.
- 🟠 **Mandatory** — architecture and established conventions. Follow unless the user explicitly requests a deviation and accepts the consequences.
- 🟡 **Recommended** — maintainability, optimization, code quality. Use judgment.

---

## 1. Project identity and objectives

The **HRIS (Human Resource Information System)** is a LAN-deployed web application for the Department of Transportation (DOTr) HR office. It manages personnel records end-to-end:

- Official employees (plantilla/position-based) and Contract of Service (COS/JO) employees.
- Service records with an append-only history (promotions, step increments, suspensions).
- Record lifecycle: active → archive → trash → purge (soft-delete before hard-delete).
- Certificates (COE/COS documents generated from PDF templates and stored with history).
- Retirement monitoring (mandatory + optional), contract end/separation automation, birthday and suspension-end notifications.
- Session-based authentication with email verification by PIN, password reset, security passcode app-lock.
- Audit trail (History page merging `audit_log` + `system_log`) and export tooling (PDF/XLSX/CSV on the frontend only).

## 2. Mandatory operating principles

1. 🟠 Inspect first, change second. Read the affected module, its callers, and the referenced schema before writing code.
2. 🟠 Match the existing style of the file you edit — this codebase has no formatter config in CI; the surrounding code *is* the standard.
3. 🟠 Reuse before creating: check `backend/utils/`, `backend/controllers/` exports, `frontend/src/utils/` (50 utilities), `frontend/src/hooks/`, and `frontend/src/components/` before writing anything new.
4. 🔴 The database and the audit trail are the project's most valuable assets — see §6.
5. 🔴 Server-side truth: frontend validation is convenience only. Every trust boundary is re-validated in backend route handlers or `middleware/validators.js`.
6. 🟠 Philippine context (Asia/Manila, UTC+8 fixed offset) applies to all dates/times. Never introduce UTC conversions that shift business dates. Backend pins the MySQL session timezone; frontend uses `usePhilippineToday()`.
7. 🟡 **No-assumptions policy:** never invent tables, columns, endpoints, functions, or settings; distinguish verified facts from assumptions (mark `[unverified]`); ask for clarification when ambiguity affects security, data integrity, or architecture; never silently replace the requested approach with an unrelated alternative; never claim something is implemented without verifying it. No Electron/desktop packaging exists in this project — do not introduce or document it unless the user requests it.

## 3. Architecture and boundaries

Full detail: [ARCHITECTURE.md](ARCHITECTURE.md). Summary of the boundaries:

- **Frontend never talks to MySQL.** It calls `/api/*` through `fetch` wrappers in `frontend/src/api/` with `credentials: 'include'`.
- **The session cookie is the only auth token.** httpOnly, MySQL-backed (`hris_sessions` table via `utils/sessionStore.js`). No JWT, no bearer token.
- **Backend layers:** `middleware/auth.js` (also contains the auth router) → `routes/*.js` (guard + validation wiring) → `controllers/*.js` (business logic + SQL) → `config/db.js` pool. Cross-cutting: `middleware/requestLogger.js`, `middleware/validators.js`, `utils/logger.js` (correlation ids via AsyncLocalStorage).
- **Background jobs** run server-side only (`server.js` starts six hourly schedulers + `services/hrMaintenanceService.js`). Never implement scheduling in frontend timers.
- **File storage:** certificate files live in `backend/storage/certificates/` (gitignored) via `utils/recordFileStore.js`; the DB stores name/size/sha256 only. Nothing is served statically.

## 4. Directory and module responsibilities

Backend (`backend/`, CommonJS, `"type": "commonjs"`):

| Path | Responsibility |
| --- | --- |
| `server.js` | Process entry: env load, DB connection check, starts schedulers |
| `app.js` | Express app assembly: CORS, session, routes, error handler |
| `config/db.js` | mysql2 pool, timezone pinning, query instrumentation |
| `middleware/auth.js` | Auth router (register/login/logout/reset) + `requireSession` + password validators |
| `routes/*.js` | Endpoint wiring: guards, express-validator chains |
| `controllers/*.js` | Business logic and SQL. `employeeController.js` is the core (~3500 lines) |
| `middleware/validators.js` | express-validator rules derived from the schema |
| `middleware/validate.js` | `handleValidationErrors` → 400 `{error, fields}` |
| `services/`, `utils/` | Maintenance service, jobs, mailer, logging, archiving, guards |
| `migrate_*.js` | **Standalone idempotent migration scripts** — run manually with `node` |
| `scripts/` | Operational scripts (`resetData.js` ⚠️ destructive, `batchSeed.js`, helpers) |
| `tests/` | Standalone Node test scripts, run manually |

Frontend (`frontend/`, ESM, Vite):

| Path | Responsibility |
| --- | --- |
| `src/main.jsx`, `src/App.jsx` | Bootstrap; `RefreshProvider`, draft purge, `ToastHost` |
| `src/routes/` | `createBrowserRouter` route map + `protectedroute`/`publicroute` guards |
| `src/layout/mainlayout.jsx` | Providers (Theme/Account/SecurityPasscode) + Navbar/Sidebar shell |
| `src/pages/` (23 files) | One page component per route; large pages keep section logic inline |
| `src/components/` (~84 files) | Reusable UI: tables, modals, form fields, dropdowns, export, certificates |
| `src/context/`, `src/contexts/` | AccountContext, ThemeContext, SecurityPasscodeContext, RefreshContext (refresh bus) |
| `src/api/` (12 files) | One module per backend area; each sets `API_URL` from `VITE_API_URL` (default `/api`) |
| `src/utils/` (50 files) | Shared logic incl. `logger.js` (`apiFetch`), `fetchWithTimeout.js`, `validation.js`, export/PDF/XLSX generation |
| `src/hooks/` | `useDraft`, `useConfirmCountdown`, `usePhilippineToday` |
| `src/styles/` | Plain CSS; `global.css` imports `styles/components/*`, `styles/pages/*`, `styles/layout/*` |
| `tests/` | 48 `node:test` ESM tests (`npm test`) |

## 5. Coding conventions — see [CODING_CONVENTIONS.md](CODING_CONVENTIONS.md)

🟠 The concise style reference (naming, file organization, function structure, formatting, error-handling, reusable patterns) lives in **[CODING_CONVENTIONS.md](CODING_CONVENTIONS.md)** — filtered from the real codebase; when a touched file contradicts it, follow the file and flag the drift in [PROJECT_KNOWLEDGE.md](PROJECT_KNOWLEDGE.md). Key reminders:

🟠 Backend SQL: parameterized queries only; never string-concatenate user input into SQL. Log via `createLogger(name)` — never `console.log` in library code, never log parameter values (they can contain personal data; `config/db.js` logs only the value count).

🟠 Frontend: function components, plain React contexts (no state library), `apiFetch` for all fetches, ESLint flat-config presets, plain CSS files per component/page (no Tailwind, no CSS-in-JS).

🟠 Naming: pages PascalCase (.jsx); utils/api modules camelCase (.js); styles CSS files named after their component; backend files camelCase. Tests are `<topic>.test.js` (backend) / `<topic>.test.mjs` (frontend).

🟡 Comments in this repo explain the *why* (often several sentences) — keep that style; don't add restating comments.

## 6. Database modification policies — see [DATABASE_GUIDE.md](DATABASE_GUIDE.md)

🔴 **Critical rules (summarized; full detail in the guide):**

- Inspect the real schema (`information_schema`, a live `.env.local` DB, or test fixtures) before DB code changes. Table names/columns actually used: `personnel`, `official_employment`, `contract_employment`, `contract_information`, `contract_service_record`, `contract_employment_types`, `contact_information`, `personnel_eligibility`, `personnel_suspension`, `service_record`, `plantilla_information`, `organizational_units`, `users`, `audit_log`, `system_log`, `notifications`, `hr_maintenance_executions(+_details)`, `certificate_history`, `retirement_settings`, `hris_sessions`, `pending_email_changes`. ⚠️ `users`, `audit_log`, `system_log`, and `pending_email_changes` have **no in-repo migration** — assumed pre-existing; verify against the live DB before mapping new columns onto them.
- Preserve FKs/constraints/indexes. Soft-state columns `archived_at` / `trashed_at` drive the lifecycle; deletion is always soft first.
- Append-only records (service records, `contract_service_record`, logs, certificate history): close old rows, never UPDATE their destination/cause history or DELETE them.
- Schema changes = new idempotent `backend/migrate_*.js` script (pre-checks `information_schema`, mirrors existing scripts' style). Run manually. There is no migration runner or tracking table.
- 🔴 Never run `scripts/resetData.js` (`npm run reset*`) outside explicit authorization — it deletes personnel data.
- 🔴 Destructive SQL (DROP/TRUNCATE/UPDATE with broad WHERE/DELETE) requires an explicit plan and user approval in the task report.

## 7. Backend development rules — see [BACKEND_GUIDE.md](BACKEND_GUIDE.md)

- 🟠 New endpoints: add the route in the matching `routes/*.js` file with `requireSession` + validator chain, handler in the matching controller. Follow the existing error shapes and audit-logging calls (`utils/auditLogger.js`).
- 🟠 Rate-limited, credential-adjacent endpoints get their own `express-rate-limit` instance (LAN shares one public IP — do not copy the per-IP buckets blindly; `securityPasscodeRoutes.js` shows the per-user `keyGenerator` pattern).
- 🟠 Multi-write operations run inside a transaction and roll back on failure. One-row-per-plantilla occupancy is enforced by `utils/plantillaGuard.js` (`PlantillaConflictError`).
- 🟠 Send mail only through `utils/mailer.js`; token/PIN plaintext never touches DB or logs (sha256 hashes for registration/reset, HMAC-SHA256 verifiers keyed by `SESSION_SECRET` for the password-change OTP and its auth token).
- 🟡 Known dead code (do not build on it, cleaning it up is a separate approved task): `controllers/authsController.js`, the unrouted `deleteSuspension` export in `employeeController.js`.

## 8. Frontend development rules — see [FRONTEND_GUIDE.md](FRONTEND_GUIDE.md)

- 🟠 Pages route through `src/routes/index.jsx`; add new routes with `protectedroute` wrapping. Reuse `MainLayout` and the existing contexts.
- 🟠 All API calls go through a module in `src/api/` using `apiFetch` (never raw `fetch` — you would lose credentials/headers/logging/timeout).
- 🟠 Forms use `components/FormFields.jsx` + `utils/validation.js` (`validateForm` → `{fields, isValid}`, `buildPayload`, `mapServerFieldErrors`). Draft autosave via `hooks/useDraft.js` where the pattern already exists.
- 🟠 Snake_case/camelCase: backend speaks snake_case for personnel fields; frontend normalizes. When touching an API contract, check both sides (see [BACKEND_GUIDE.md](BACKEND_GUIDE.md) §"Field casing").
- 🟠 Feedback states use the stock components: `EmptyState`, `LoadStateMessage`, `PageLoader`, `ToastHost`, `ConfirmDialog` (+ `useConfirmCountdown`).
- 🟠 PDF/XLSX generation is frontend-only (pdf-lib templates on DOTr letterheads from `public/templates/`, SheetJS xlsx). Adding backend export endpoints is a new feature, not a refactor.

## 9. Authentication and authorization requirements — see [SECURITY_RULES.md](SECURITY_RULES.md)

🔴 Summarized here; full detail in the guide: session cookie via passport; `requireSession` on every non-public route; passwords bcrypt (≥8 chars, upper/lower/digit/special sets); email verification PIN and reset/change tokens are sha256 hashes (single-use, TTL-limited); the password-change OTP and its post-verification auth token are HMAC-SHA256 verifiers keyed by `SESSION_SECRET` (5-min TTL, single-use, session-bound); rate limiters on credential routes; the security passcode is per-user bcrypt. Registration always writes `role='user'`. ⚠️ There is **no role-based middleware** (`admin` role exists in the schema but nothing enforces it) — do not invent `requireAdmin` semantics; treat authorization as session-presence and keep it that way unless the user requests real RBAC.

## 10. Validation and error-handling conventions — see [BACKEND_GUIDE.md](BACKEND_GUIDE.md)

🟠 Validation chains in `middleware/validators.js` mounted before `handleValidationErrors`; failures return 400 `{error, fields}`. Auth/account/certificate routes validate inline and keep the same shape. The final `errorHandler` returns sanitized 500 `{error: 'Internal server error'}` — **[partially unverified]** a few controllers (`notificationController`, `activityLogController`) still leak `err.message` in 500 bodies; don't propagate that pattern into new code.

## 11. Testing requirements — see [WORKFLOW.md](WORKFLOW.md)

🟠 Tests: frontend `npm test` (node:test, 48 files); backend standalone scripts `ENV_FILE=.env.test node tests/<file>.test.js` (no npm script — the package.json stub prints an error). DB-backed tests use the disposable `hris_test` schema via `backend/.env.test`; plain `node ...` deliberately targets `.env.local`/live data. Refresh `hris_test` after any `hris` schema/reference-data change before running DB-backed tests (see [DATABASE_GUIDE.md](DATABASE_GUIDE.md)); never copy employee-owned rows into it. New backend business logic gets a small test in `backend/tests/` following the existing style; critical frontend helpers get a `tests/*.test.mjs` importing the module directly.

## 12. Git and version-control practices

- 🔴 **Never create a commit unless the user explicitly asks for one.** "Implement it", "fix it", "make the change" and "finish the task" are not a request to commit. Leave the work in the working tree and report what changed; the user stages and commits, or asks the agent to, when they want it. The same applies to `git add`, `git stash`, `git tag`, branch creation and any history rewrite — wait for an explicit instruction.
- 🟠 **Commit messages use Conventional Commits** — `feat:`, `fix:`, `docs:`, `refactor:`, `perf:`, `test:`, `build:`, `chore:`, `style:`, `revert:`, optionally with a scope (`fix(leave):`, `feat(auth):`). Subject line in the imperative mood, roughly 72 characters or fewer; add a body only when it explains *why*. One logical change per commit — never mix unrelated files.
- 🟠 Branch workflow uses PRs (`backend` and `frontend` branches merged by PR, per git history).
- 🔴 Never commit: `backend/.env.local`, `backend/.env.test`, `backend/.env.aiven`, `frontend/.env`, `backend/storage/`, logs, worktree primaries. The `.env.example` files are the templates to update when new env vars appear.
- 🔴 Never discard or overwrite the user's uncommitted changes (see [AGENTS.md](../AGENTS.md) §Git safety — includes running `git status` first and no destructive Git commands without authorization).
- 🟠 Root `opencode.json` is machine-local (per `.gitignore`); shared agent config lives in `.opencode/` (committed) — see §14.

## 13. Documentation maintenance

🟠 Update the matching `docs/` file in the same change as schema/API/workflow/config changes (mapping: schema → `DATABASE_GUIDE.md`, routes → `BACKEND_GUIDE.md`, components/routing → `FRONTEND_GUIDE.md`, structure → `ARCHITECTURE.md`, deps/env/commands → `README.md`, auth/permission behavior → `SECURITY_RULES.md`, procedures → `WORKFLOW.md`). Keep AGENTS.md the entry point; add detail to the specific guide, not duplicated into multiple files. Cross-link with relative paths. Mark unverified behavior explicitly.

🟠 Two living knowledge files must be kept current (full procedure in [AGENTS.md](../AGENTS.md) §Documentation maintenance):

- [PROJECT_KNOWLEDGE.md](PROJECT_KNOWLEDGE.md) — reusable discoveries, decisions, known bugs, workarounds + the **Handoff** section refreshed at the end of substantial tasks (current state, outstanding issues, relevant files, warnings).
- [CHANGELOG.md](CHANGELOG.md) — one concise chronological entry per meaningful completed change; not a git-log duplicate.

🔴 Documentation accuracy: never document unimplemented functionality, never assume a planned feature exists, verify claims against the code, and never record credentials or sensitive personal data.

🟠 Automation aid: `node docs/check-docs.mjs` verifies required docs exist and relative links resolve (run it after doc edits; it cannot judge semantic accuracy — the agent still owns that). Significant architectural decisions get an ADR in [decisions/README.md](decisions/README.md) (index: framework, database, API, auth, deployment, structural changes; not for trivia). Project status changes also update [CURRENT_STATE.md](CURRENT_STATE.md); task statuses update [TASK_TRACKER.md](TASK_TRACKER.md).

## 14. AI agent configuration (`.opencode/`, OpenCode V2)

Supported by the installed OpenCode (v2.2.6, config schema `https://opencode.ai/config.json`): project config in `.opencode/opencode.json(c)`, file-based agents in `.opencode/agents/*.md`, slash commands in `.opencode/commands/*.md`, permission rules (`permissions` array), plus plugin-based hooks. **What exists here:**

| Setting | Location | Effect |
| --- | --- | --- |
| Permission rules | `.opencode/opencode.json` | Allows routine read/test/git-inspect commands without prompts; `ask` for `git push`, `git reset --hard`, `git clean`, and destructive `npm run reset*` / `node scripts/resetData.js*`; base policy denies nothing, `.env` reads still `ask` (default) |
| `code-reviewer` subagent | `.opencode/agents/code-reviewer.md` | Read-only reviewer (edit/shell denied) |
| `db-reviewer` subagent | `.opencode/agents/db-reviewer.md` | Read-only DB/migration change reviewer |
| `/inspect`, `/plan-feature`, `/review`, `/db-review`, `/test`, `/update-docs` | `.opencode/commands/*.md` | Reusable prompts for inspection, planning, review, testing, doc sync |

**Deliberately not configured:** custom plugin hooks (hooks exist only via OpenCode plugin packages; no local plugin is needed — use the `postman`/`ponytail` plugin ecosystem or add a `.opencode/plugins/*` package if a hard lifecycle requirement appears), frontend/backend specialist subagents (the primary agent + the guides cover them; more agents = more sprawl), custom formatters (no prettier installed). Root `opencode.json` stays local and gitignored — it holds machine-specific provider config.

## 15. Task execution workflow — see [WORKFLOW.md](WORKFLOW.md)

Required steps: understand → inspect → find existing implementations → plan → implement the smallest complete change → run tests → regression-check → update docs → report honestly.

## 16. Definition of done

- [ ] All affected areas were inspected before coding, and the change reuses existing patterns.
- [ ] Implementation complete including callers/tests the change breaks — not just the happy path.
- [ ] 🔴 No secrets committed; no destructive operation executed without authorization; historical records intact.
- [ ] Relevant tests executed; results reported truthfully (including pre-existing failures, e.g. the currently failing `frontend/tests/tinValidation.test.mjs`).
- [ ] Regression check done on neighboring functionality touched.
- [ ] Documentation synchronized per [AGENTS.md](../AGENTS.md): affected guides updated, [PROJECT_KNOWLEDGE.md](PROJECT_KNOWLEDGE.md) received any reusable discovery/decision (and [CURRENT_STATE.md](CURRENT_STATE.md) refreshed for status changes, [TASK_TRACKER.md](TASK_TRACKER.md) for task statuses), [CHANGELOG.md](CHANGELOG.md) has the entry.
- [ ] `node docs/check-docs.mjs` passes (required files present, links resolve).
- [ ] Documentation updated when facts changed; report lists modified files, tests run, and limitations.

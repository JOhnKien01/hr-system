# Human Resource Information System (HRIS)

Web-based employee information management for the **Department of Transportation (DOTr)** — official and contract personnel records, service history, contract lifecycle, certificates, retirement monitoring, and audit trail. Deployed on an office LAN, developed by the DOTr OJT team.

Backend: Node.js + Express 5 · Frontend: React 19 + Vite · Database: MySQL 8

## System Requirements

**Installed Windows setups — server PC and client PCs**

- **OS:** Windows 10 version 1809 (build 10.0.17763) or newer, Windows 11, or Windows Server 2019+ — **64-bit only**.
- **Not supported:** Windows 7, 8, 8.1, 32-bit Windows, Linux, macOS.
- **Rights:** Administrator during setup (server and client).
- **Hardware (recommended):** server PC 8 GB RAM and 3 GB free disk; client PC 4 GB RAM and 1 GB free disk.
- **Included in the setup:** MySQL 8.4.13.1, Visual C++ 2015–2022 x64 runtime, Tailscale 1.106.6, Node runtime. No separate installs are needed.
- **Network:** server and clients on the same LAN/hotspot or Tailscale tailnet. The server PC must be on and awake while clients use the app. Ports: TCP 5000 and UDP 41234 on the server, UDP 41234 on clients.
- **Email:** a working SMTP account in the server config (for verification PINs, password codes and reminders).

Full details: [docs/SYSTEM_REQUIREMENTS.md](docs/SYSTEM_REQUIREMENTS.md)

## Features

- **Employee management** — CRUD for official (plantilla-based) and Contract of Service (COS/JO) personnel, bulk creation, search/filter/sort.
- **Service records** — append-only history: appointments, promotions, step increments, suspensions (earliest-record protection enforced). Corrections require a reason and are recorded before/after in `service_record_audit`; erroneous or duplicate entries are voided, never physically deleted.
- **Record lifecycle** — archive → trash → purge, with bulk operations and historical profile views.
- **Contracts** — profile, renewal/non-renewal decisions, append-only contract periods, server-side separation automation.
- **Certificates** — COE/COS generation from DOTr letterhead PDF templates, stored history with authenticated downloads.
- **Retirement monitoring** — mandatory-retirement automation + optional-retirement heads-ups; configurable settings page.
- **Notifications & maintenance** — birthday, suspension-end, contract-end notifications; centralized maintenance service with execution records.
- **Account security** — email verification by PIN, password reset, login-email change, per-user security passcode app-lock, MySQL-backed sessions.
- **Audit trail** — History page merging personnel audit logs and system logs, with scoped purge.
- **Exports** — PDF/XLSX/CSV generated client-side from DOTr letterhead templates.
- 2 UI themes (Light and Blue), dashboard with charts and organizational-unit overview.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, react-router-dom 7, Vite 8, lucide-react, chart.js, pdf-lib/SheetJS (client-side exports), plain CSS (Light and Blue themes) |
| Backend | Node.js 20+, Express 5, express-session + passport (MySQL session store), bcryptjs, express-validator, express-rate-limit, nodemailer, mysql2 |
| Database | MySQL 8 (local office server) |

## Project structure

```
hr-system-1/
├── backend/                 Express API (CommonJS)
│   ├── server.js            Entry point: env, DB check, hourly schedulers
│   ├── app.js               Express assembly (CORS, session, routes, error handler)
│   ├── config/db.js         mysql2 pool (timezone-pinned, instrumented)
│   ├── middleware/          auth (router + guards), validators, validate, requestLogger
│   ├── routes/              employee, lookup, activity log, account, passcode, certificates, notifications
│   ├── controllers/         Business logic and SQL
│   ├── services/            hrMaintenanceService (central sweep)
│   ├── utils/               Jobs, mailer, logging, archiving, session store, guards
│   ├── migrations/          Standalone idempotent migration scripts (run with node)
│   ├── scripts/             Operational scripts (resetData ⚠️ destructive, batchSeed, helpers)
│   └── tests/               61 standalone Node test scripts (63 files total)
├── frontend/                React SPA (ESM)
│   ├── src/routes/          Route map + protected/public guards
│   ├── src/pages/           30 page components
│   ├── src/components/      102 JSX components (incl. organizational-unit/ and position-history/)
│   ├── src/api/             15 API/realtime modules over apiFetch
│   ├── src/context/         Account, Theme, SecurityPasscode, Refresh and Realtime providers
│   ├── src/utils/           62 shared utilities (validation, dates, exports, doc generation)
│   ├── src/hooks/           9 shared hooks (incl. useDraft, useConfirmCountdown, usePhilippineToday)
│   ├── src/styles/          Plain CSS per component/page
│   └── tests/               107 node:test ESM test files
└── docs/                    Architecture, guides, and audit documents (see below)
```

## Installation

Prerequisites: Node.js 20+, npm, MySQL 8.

For the installed Windows setups (server PC and client PCs), see [docs/SYSTEM_REQUIREMENTS.md](docs/SYSTEM_REQUIREMENTS.md).

```bash
git clone <repository-url>
cd hr-system-1

# Backend dependencies
cd backend
npm install

# Frontend dependencies
cd ../frontend
npm install
```

## Environment configuration

Copy the template and fill it in — real env files are **never** committed:

```bash
cp backend/.env.example backend/.env.local
```

Env files (gitignored; `ENV_FILE` selects one when running from `backend/`):

| File | Purpose |
| --- | --- |
| `backend/.env.local` | default / local development — `DB_NAME=hris` (live schema) |
| `backend/.env.test` | DB-backed tests — `DB_NAME=hris_test` (disposable schema copy) |
| `frontend/.env` | frontend Vite config (non-secret `VITE_*` only) |

- **Keep `hris_test` in sync:** after any migration or reference-data change in `hris` (new plantilla item, position, org unit, status, code row, etc.), refresh the test schema before running DB-backed tests. It holds reference rows only — never copy employee records into it. See [docs/DATABASE_GUIDE.md](docs/DATABASE_GUIDE.md).

`backend/.env.local` (values below are examples):

```env
PORT=5000

DB_HOST=localhost
DB_PORT=3306
DB_NAME=hris
DB_USER=root
DB_PASSWORD=yourpassword

# Mandatory — the server refuses to start without it
SESSION_SECRET=<openssl rand -hex 32>

APP_FRONTEND_PORT=5173          # optional APP_* overrides: see README notes below
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=465
EMAIL_USER=your.address@gmail.com
EMAIL_APP_PASSWORD=<16-char Gmail app password>

# Optional — route the automatic reminder emails (birthdays, contract end,
# suspension end, retirement) to a shared mailbox instead of every active
# account. Comma-separated.
# NOTIFICATION_EMAIL_RECIPIENTS=hr@dotr.gov.ph
```

- **LAN reset links:** nothing to configure for a plain LAN setup — the backend auto-detects the host address (`utils/lanAddress.js`, `utils/appUrl.js`). Overrides: `APP_LAN_ADDRESS`, `APP_BASE_URL`, `APP_ALLOWED_ORIGINS`, `APP_RESET_PATH`.
- **Installed production:** the setup writes `C:\ProgramData\HRIS\config\.env` from the local MySQL settings in `db-settings.json`. The installed app uses local MySQL only; the old Aiven env and `DB_SSL_CA` support were removed. `.env.local` points at live local data; `.env.test` points at the disposable `hris_test` schema.
- **Frontend → backend:** `frontend/.env` `VITE_API_PROXY_TARGET=http://<backend-host>:5000` (default `http://localhost:5000`).
- Optional logging/network knobs: `LOG_LEVEL`, `LOG_FORMAT`, `LOG_FILE`, `CORS_ORIGINS`, `SESSION_COOKIE_SECURE`, `FORCE_PUBLIC_DNS`, per-job `*_INTERVAL_MS`.
- Full variable list actually consumed by the code: [docs/BACKEND_GUIDE.md](docs/BACKEND_GUIDE.md), [docs/SECURITY_RULES.md](docs/SECURITY_RULES.md).

## Database setup and migrations

1. Create the database from your `DB_NAME` (e.g. `hris`). The `users`, `audit_log`, `system_log`, plantilla and lookup tables predate this repository — an existing office database is expected. [Unverified: no in-repo script bootstraps them.]
2. Apply the key setup migrations below (the directory also contains feature-specific scripts). Each is standalone and idempotent — safe to re-run. Run them from `backend/`; the scripts live in `backend/migrations/`:

```bash
cd backend
node migrations/migrate_user_preferences.js
node migrations/migrate_security_passcode.js
node migrations/migrate_passcode_lockout.js   # required: passcode verify fails without these columns
node migrations/migrate_organizational_units.js
node migrations/migrate_notifications.js
node migrations/migrate_user_notifications.js
node migrations/migrate_retirement_settings.js
node migrations/migrate_export_settings.js
node migrations/migrate_export_settings_leave_record.js
node migrations/migrate_mandatory_retirement.js
node migrations/migrate_contract_service_record.js
node migrations/migrate_service_record_corrections.js
node migrations/migrate_service_record_plantilla.js   # required: Position Title History detail needs this column
node migrations/migrate_audit_history.js
```

(`migrate_remove_export_logs.js` is destructive by design — see [docs/DATABASE_GUIDE.md](docs/DATABASE_GUIDE.md); do not run it as part of setup. `migrate_remove_lookup_audit.js` is a one-time cleanup for the removed lookup write API: it drops the unused, empty `lookup_audit` table and refuses to run if rows exist — also not part of setup. `hris_sessions` is created automatically by the session store on first run; note that no in-repo migration creates `pending_email_changes` used by the login-email change flow.)

3. Optional helpers: `npm run seed` (additive synthetic employees via the real API; `seed:dry` to preview) — writes to the real database.

## Development and execution commands

| Command | What it does |
| --- | --- |
| `cd backend && npm run dev` | Backend with nodemon (http://localhost:5000) |
| `cd backend && npm start` | Backend without reload |
| `cd frontend && npm run dev` | Vite dev server (http://localhost:5173, LAN-accessible) |
| `cd frontend && npm run build` | Production build (`vite build`) |
| `cd frontend && npm run lint` | ESLint |
| `cd frontend && npm test` | Frontend node:test suite |
| `node tests/<file>.test.js` (in `backend/`) | Run one backend test file |
| `npm run seed` / `seed:dry` | Additive synthetic employee data |
| `npm run reset` / `reset:all` / `reset:dry` | ⚠️ **Deletes all personnel data** — confirm each run |

Application address: frontend at `http://localhost:5173` (matches API origins via the Vite `/api` proxy to `:5000`). LAN portrait: see the reset-link section above.

These commands start the **development** stack only. The installed app, the `HRIS-Backend` service, and the installer are separate runtimes — see [docs/ENVIRONMENT_GUIDE.md](docs/ENVIRONMENT_GUIDE.md) before touching them.

## Testing

- **Frontend:** `npm test` — 124 `node:test` ESM files in `frontend/tests/` as of 2026-12-08, importing `src/` modules directly; 628 tests passed in the 2026-11-30 audit and 791 in the 2026-12-05 handoff (counts move); the last full run recorded in `docs/PROJECT_KNOWLEDGE.md` is authoritative.
- **Backend:** 71 standalone test scripts in `backend/tests/` (2026-12-08) run individually; integration files should use `ENV_FILE=.env.test node tests/<file>.test.js` so fixtures go to `hris_test` (see [docs/DATABASE_GUIDE.md](docs/DATABASE_GUIDE.md)); plain `node ...` deliberately targets `.env.local`/live data. `auth.e2e.js` generates its own temporary account and cleans it up; its in-file SMTP sink captures the real PIN (no seeded account needed).
- New code ships with a focused test in the matching style.

## Important development considerations

- **Philippine time everywhere** — the DB session is pinned to `+08:00`; DATE columns arrive as strings. Don't introduce JS `Date`-based conversions of business dates.
- **Soft deletes** — archive/trash before purge; history records are append-only (close and append, never overwrite). Service-record corrections/voids are audited instead of overwriting or deleting.
- **Server-side validation is the trust boundary** — frontend validation is convenience.
- **Role-based authorization exists.** `users.role` is `enum('user','admin','hr_officer','staff')`; `requirePermission(module, action)` (`backend/middleware/permissions.js`) merges the role defaults with per-user `user_permissions` overrides (`backend/utils/permissions.js`) and returns 403 when the effective set lacks the permission. `requireAdmin` guards the admin and backup routers. Guards are layered with `requireSession`, rate limiters and passcode/password rechecks — do not add a route that skips them.
- Database schema changes go through an idempotent `backend/migrations/migrate_*.js` script.

## Documentation

| Document | Content |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Operating rules for AI coding agents (entry point) |
| [docs/ENVIRONMENT_GUIDE.md](docs/ENVIRONMENT_GUIDE.md) | Dev/test/desktop/installed runtimes, verified commands, env and database targets |
| [docs/BUILD_GUIDE.md](docs/BUILD_GUIDE.md) | Rebuilding the desktop app and installer, payload checks, post-install verification |
| [docs/AI_GUIDEBOOK.md](docs/AI_GUIDEBOOK.md) | Central operating manual for AI agents |
| [docs/CODING_CONVENTIONS.md](docs/CODING_CONVENTIONS.md) | Naming, file organization, reusable patterns |
| [docs/decisions/README.md](docs/decisions/README.md) | Architecture Decision Records |
| [docs/PROJECT_KNOWLEDGE.md](docs/PROJECT_KNOWLEDGE.md) | Knowledge log (findings, known bugs, workarounds) |
| [docs/CURRENT_STATE.md](docs/CURRENT_STATE.md) | Current status snapshot |
| [docs/TASK_TRACKER.md](docs/TASK_TRACKER.md) | Task statuses |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | Implementation history |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System architecture, modules, data flow |
| [docs/DATABASE_GUIDE.md](docs/DATABASE_GUIDE.md) | Schema, migrations, integrity, destructive operations |
| [docs/BACKEND_GUIDE.md](docs/BACKEND_GUIDE.md) | API routes, validation, error conventions |
| [docs/FRONTEND_GUIDE.md](docs/FRONTEND_GUIDE.md) | Routing, state, API layer, forms, testing |
| [docs/SECURITY_RULES.md](docs/SECURITY_RULES.md) | Auth, secrets, database safety |
| [docs/TAILSCALE_GUIDE.md](docs/TAILSCALE_GUIDE.md) | Planned Tailscale private-network path; keep hotspot/discovery as fallback |
| [docs/WORKFLOW.md](docs/WORKFLOW.md) | Required task workflow for AI agents |
| [docs/superpowers/specs/](docs/superpowers/specs/) | Design specs (e.g. certificate history delete) |

*(The former `docs/hrism_diagram.svg` database diagram was removed from the working tree; it remains recoverable from git history.)*
| [docs/login-email-change-contract.md](docs/login-email-change-contract.md) | Login-email change frontend/backend contract |
| [AUDIT_REPORT.md](AUDIT_REPORT.md) | End-to-end functional audit (2026-10-08; several findings may predate current fixes — treat as historical) |

## Development team

Developed for the Department of Transportation (DOTr) OJT program.

- John Kien Pilar (Frontend)
- Jerick Chris Omilig (Backend)

---

Intended for educational and institutional purposes; unauthorized commercial use is prohibited without project-owner permission.

# Environment Guide — Development, Test, Desktop, and Installed Production

> Read this before running anything. It is the authoritative list of this project's runtimes, the
> commands that start them, and the boundaries between them. [AGENTS.md](../AGENTS.md) holds the
> short rules; this file holds the detail. Packaging and installation mechanics live in
> [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md); database history and integrity rules live in
> [DATABASE_GUIDE.md](DATABASE_GUIDE.md).
>
> Every command and path below was checked against `package.json` (root, `backend/`, `frontend/`),
> `backend/server.js`, `backend/config/db.js`, `backend/utils/autoMigrate.js`, `desktop/main.js`,
> `frontend/vite.config.js`, and `installer/`. Runtime behavior was read from source, not exercised
> against an installed production machine during this audit.

## 1. The environments

| # | Environment | What runs | Data it touches | Agent default |
| --- | --- | --- | --- | --- |
| 1 | Frontend dev | Vite dev server, `frontend/` only | none directly; proxies `/api` to a backend | ✅ use for UI work |
| 2 | Backend dev | `nodemon server.js`, `backend/` | the database selected by `ENV_FILE` (default `.env.local` → local `hris`) | ✅ use for API work |
| 3 | Desktop dev (Electron) | `electron .` from the repo, unpackaged | attaches to or spawns a dev backend using the default backend env | ✅ use for desktop-shell work |
| 4 | Build / test | frontend build, backend test scripts | `hris_test` only when `ENV_FILE=.env.test` is set | ✅ verify here |
| 5 | Packaged app (`release/win-unpacked`) | unpackaged-but-packaged build, attach-only | installed service + its database | ⛔ only when packaging is the task |
| 6 | Installed app (`C:\Program Files\DOTr HRIS`) | released `.exe` + `HRIS-Backend` service | `C:\ProgramData\HRIS\config\.env` → the live `hris` database | ⛔ only when explicitly requested |
| 7 | NSSM service (`HRIS-Backend`) | production backend, auto-start | the same live database | ⛔ never start/stop/modify automatically |
| 8 | Production DB | Local MySQL (`MySQL84` or an existing `MySQL*` service) | real personnel data | ⛔ never during ordinary testing |

**Environments do not substitute for each other.** Never "just use" the installed app, the service,
or the production database because the dev stack is inconvenient, misconfigured, or already
occupied on a port. Fix the dev stack instead, or stop and ask.

## 2. Verified commands

Only these scripts exist. Do not invent flags or assume a script is harmless from its name.

### Root (`package.json`)

| Command | Effect |
| --- | --- |
| `npm run dev` | `concurrently -k`: backend dev + frontend dev + `electron .` — the full **desktop dev stack** |
| `npm run desktop` | `electron .` only (expects backend on `:5000` and Vite on `:5173`) |
| `npm run build:frontend` | `vite build` → `frontend/dist` |
| `npm run package:dir` | `build:frontend` + `electron-builder --dir` → `release/win-unpacked` |
| `npm run check:version` | verifies `package.json` version matches `installer/hris.iss` |
| `npm run verify:build` | `node installer/verify-build.js pre|payload|setup` — payload/build checks (see [BUILD_GUIDE.md](BUILD_GUIDE.md)) |
| `npm run installer:build` | `check:version` + `verify:build pre` + `package:dir` + `verify:build payload` + sign + Inno Setup compile → `installer/output/server` + `verify:build setup` |
| `npm run installer:build:client` | client setup: `check:version` + `verify:build client-pre` + `package:client` + `verify:build client-payload` + sign + `hris-client.iss` → `installer/output/client/public` (or `.../private` when `installer/config/tailscale-client.json` exists) + `verify:build client-setup` |
| `npm run installer:build:all` | server build, then client build |

### Backend (`backend/package.json`, run from `backend/`)

| Command | Effect |
| --- | --- |
| `npm run dev` | `nodemon server.js`; loads `backend/.env.local` unless `ENV_FILE` is set |
| `npm start` | `node server.js`, same env selection |
| `npm test` | `node --test "tests/**/*.test.js"` — runs **all** test files, and DB-backed ones use the default `.env.local` |
| `npm run test:db` | same suite with `ENV_FILE=.env.test` (POSIX `VAR=value` syntax; see §3) |
| `ENV_FILE=.env.test node tests/<file>.test.js` | one isolated DB-backed test file |
| `npm run reset` / `reset:all` / `reset:dry` | ⚠️ **destructive** personnel-data reset on the selected database |
| `npm run seed` / `seed:dry` | additive synthetic employee data via the running API |

### Frontend (`frontend/package.json`, run from `frontend/`)

| Command | Effect |
| --- | --- |
| `npm run dev` | Vite on **5173**, `strictPort`, LAN-accessible, proxies `/api` and `/ws` |
| `npm run build` | `vite build` → `frontend/dist` |
| `npm run lint` | ESLint |
| `npm test` | `node --test "tests/**/*.test.mjs"` (static/frontend-only) |
| `npm run preview` | serve the built output locally |

`backend/npm run dev` does not start the frontend, and `frontend/npm run dev` does not start the
backend. For browser UI work, start both. `npm run dev` at the root does both **and** opens the
Electron shell.

## 3. How configuration is selected

Backend env files are gitignored and live in `backend/`. Selection is by `ENV_FILE`, resolved
**relative to `backend/`** (absolute paths also work):

```
require('dotenv').config({ path: path.resolve(__dirname, process.env.ENV_FILE || '.env.local') })
```

| File | Target | Notes |
| --- | --- | --- |
| `backend/.env.local` | local MySQL, `DB_NAME=hris` | default for every backend run and DB-backed test that does not set `ENV_FILE`. This schema holds **live office data**, not a sandbox |
| `backend/.env.test` | local MySQL, `DB_NAME=hris_test` | disposable schema; reference rows only. Gitignored, so it may be missing on a fresh clone |
| `frontend/.env` | Vite `VITE_*` values | public at build time; never put a secret here |
| `C:\ProgramData\HRIS\config\.env` | installed production database | generated by the installer, read by the `HRIS-Backend` service through `ENV_FILE` |

- The backend does **not** read `C:\ProgramData\HRIS\...` in development, and an installed app does
  **not** read `backend/.env.local`. Do not copy one into the other.
- `ENV_FILE=.env.test node ...` is POSIX syntax. In PowerShell set
  `$env:ENV_FILE='.env.test'` first; `npm run test:db` uses the POSIX form and therefore assumes a
  POSIX-style shell (Git Bash) or a POSIX platform.
- `frontend/.env` `VITE_API_PROXY_TARGET` (default `http://localhost:5000`) decides where Vite
  forwards `/api`. It does not select a database.
- Electron reads `BACKEND_PORT`/`PORT` (default 5000), `HRIS_SERVER_URL` (client mode), and
  `GOOGLE_REDIRECT_URIS` from its own process environment. It does not choose a database.

## 4. Database safety

**The MySQL port proves nothing.** Several instances can listen on `3306` (a dev server, `MySQL84`
created by the installer, or an existing `MySQL80`). Identify the target by
`DB_HOST` + `DB_PORT` + `DB_NAME` in the env file actually loaded, and confirm the server before
any write.

Before any command that can read, migrate, seed, reset, or delete:

1. State which env file will be loaded (`ENV_FILE` unset ⇒ `.env.local`) and its `DB_HOST`,
   `DB_PORT`, `DB_NAME`, `DB_USER`. Never print the password.
2. Classify the target: `hris_test` (disposable), local `hris` (live local data), or installed
   production.
3. Stop unless the operation is permitted for that target. Destructive operations (`reset*`,
   `DROP`, `TRUNCATE`, broad `DELETE`/`UPDATE`, test-schema recreation) need explicit user
   authorization even on a development copy.

Hard facts that make this non-negotiable:

- **`server.js` applies pending migrations on every startup** (`runPendingMigrations()`), before
  serving. Starting a dev backend pointed at a live database therefore changes that database.
- `npm run seed` writes synthetic employees through the real API into whatever database that API
  uses.
- `npm run reset*` deletes personnel data in the selected database; there is no environment guard.
- `hris_test` is isolated only by `ENV_FILE=.env.test`. Refresh it after any `hris` schema or
  reference-data change, copying schema/triggers/reference rows only — never employee-owned rows.
  See [DATABASE_GUIDE.md](DATABASE_GUIDE.md) §Separate test schema.
- Never change a production credential to make a dev connection work, and never "temporarily"
  point `.env.local` at production to reproduce a bug.

## 5. Electron modes

`desktop/main.js` behaves differently depending on packaging:

| Mode | Trigger | Backend behavior | UI source |
| --- | --- | --- | --- |
| Dev | `app.isPackaged === false` | reuses a ready backend on `127.0.0.1:5000`; otherwise spawns `backend/server.js` with the inherited environment | `http://localhost:5173` (Vite must be running) |
| Packaged admin | installed/packaged build | **attach-only**: checks the `HRIS-Backend` Windows service via `sc query` and `/api/health`; never spawns a backend | `http://localhost:<PORT>` served by Express from `frontend/dist` |
| Client | `HRIS_SERVER_URL` set, or UDP discovery on `41234` | no local backend | the remote server URL |

Consequences:

- A packaged app that shows "backend service is not running" is telling the truth; do not "fix" it
  by launching `node server.js` by hand or by starting a second backend. Two backends double-run
  schedulers (reminders, accrual, retirement).
- `npm run desktop` without the dev servers is expected to fail on the Vite check or spawn a
  backend. Use `npm run dev` for the complete dev stack.
- Development must use the dev Electron mode; testing packaged behavior means
  `release/win-unpacked` or an installed build, only when that is the task.

## 6. Installed production restrictions

Treat these as production infrastructure. **Do not perform any of them automatically** — only when
the user explicitly requests the operation:

- stop, start, restart, reinstall, or remove the `HRIS-Backend` service (`nssm`, `sc`, `services.msc`);
- replace or edit files under `C:\Program Files\DOTr HRIS` (including `resources\backend`);
- change service executable path, arguments, environment (`ENV_FILE`, `ELECTRON_RUN_AS_NODE`), or
  log/rotation settings;
- edit `C:\ProgramData\HRIS\config\.env`, logs, or backups;
- modify, restart, or reconfigure MySQL (`MySQL84` or an existing `MySQL*`) or its data directory;
- run the installer over an installed machine, or run `package:dir` on a machine where the service
  is running from that folder (it fails with `EBUSY`; stopping the service to unblock it is itself
  a production action).

Stopping the dev backend never requires stopping the service. They are separate processes with
separate configs. Installer verification (`check-install.ps1`, logs) is read-only unless `-Repair`
is used; do not run `-Repair` unreviewed.

## 7. Build, packaging, installation

- **Build verification** (default, safe): `npm run build:frontend` or `npm run check:version`.
- **Packaging** (`package:dir`, `installer:build`) writes `release/` and `installer/output/{server,client}/`, both
  gitignored. `installer:build` invokes a hardcoded Inno Setup path, requires the gitignored MySQL
  MSI, and produces a release artifact. Run it only when packaging/releasing is the task; never
  commit the output.
- **Installation** copies files, provisions/reuses MySQL, and registers the service. It is a
  production change and requires explicit authorization. Mechanics and verification checklist:
  [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) §3–§7.
- A packaged build reads runtime files from its own `resources` folder. A file that exists in the
  repo but not in `extraResources` works in dev and crashes installed — see
  [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) §2.

## 8. Before you run a command

1. Which component am I exercising: frontend, backend, desktop shell, package, installer?
2. Which runtime should that be: dev, test, packaged, installed?
3. Which env file and database will this process load? (`ENV_FILE` unset ⇒ `.env.local` ⇒ local live `hris`.)
4. Does the command start, stop, replace, or restart a Windows service or an installed file?
5. Does it write, migrate, seed, reset, or delete data — and is that target permitted?

If any answer is unclear, stop and ask. Do not guess, and do not switch to production to make a
test pass.

### Symptom → likely environment mismatch

| Symptom | Likely cause |
| --- | --- |
| Backend starts then exits; migration error in the log | dev backend pointed at the wrong database via `ENV_FILE` |
| `SESSION_SECRET is required ...` | env file missing or `ENV_FILE` points at a non-existent file |
| Login works in one window but not another; 401 everywhere | frontend and backend are using different env files/origins; Vite proxy target wrong |
| Tests mutate real records | DB-backed test run without `ENV_FILE=.env.test` |
| `ECONNREFUSED` on `/api` | backend not running on the port Vite proxies to (`VITE_API_PROXY_TARGET`) |
| Packaged app says the backend service is not running | `HRIS-Backend` stopped or its `.env`/DB is wrong — do **not** spawn a second backend |
| `EBUSY ... rmdir release\win-unpacked` | the installed service is running from that folder |
| Two sets of reminders/notifications | a second backend was started manually alongside the service |

## 9. Related documents

- [AGENTS.md](../AGENTS.md) — short, binding agent rules (entry point).
- [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) — packaging, installer phases, service operation.
- [DATABASE_GUIDE.md](DATABASE_GUIDE.md) — schema, migrations, `hris_test` sync, destructive operations.
- [SECURITY_RULES.md](SECURITY_RULES.md) §Environment variables — env files and secret handling.
- [WORKFLOW.md](WORKFLOW.md) — the task workflow and test commands.
- [PRODUCTION_PLAN.md](PRODUCTION_PLAN.md) — production backlog and decisions.

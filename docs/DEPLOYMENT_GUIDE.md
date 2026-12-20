# Deployment Guide — Windows server install

> **Terminology (use these words consistently):**
> - **Packaging** — turning the repo into a runnable app folder (`release/win-unpacked`).
> - **Deployment** — installing that folder on a Windows machine, as a service, with config.
> - **Release** — a versioned installer file (`DOTr-HRIS-Setup-<version>.exe`) produced by packaging + compiling.
> - **Production** / **server PC** — the machine that runs the backend for everyone else; **client** — a machine that only opens the UI.
>
> The backlog of decisions and unfinished items lives in [PRODUCTION_PLAN.md](PRODUCTION_PLAN.md).
> This file is the *how it works now* record. Read it before changing anything under
> `desktop/`, the `build` block in `package.json`, `backend/app.js` static serving, or `installer/`.

## 1. Runtime model

```
Windows boot
  └─ MySQL service (existing MySQL*, or MySQL84 created by the setup)
       └─ HRIS-Backend (Windows service, installed by us — nssm)
            └─ "DOTr HRIS.exe" resources\backend\server.js   (Electron binary used as Node)
                 ├─ Express API on http://127.0.0.1:5000/api
                 ├─ serves the built UI (frontend/dist) on http://127.0.0.1:5000/
                 └─ schedulers (reminders, retirement, contract end, maintenance, ...)

User opens the desktop shortcut
  └─ "DOTr HRIS.exe" (Electron window)
       └─ loads http://127.0.0.1:5000  → same origin as the API
```

Two consequences that every future change must preserve:

1. **The backend owns the process; the window is only a client.** Closing the UI must not stop
   the service or its schedulers.
2. **The window and the API share one origin.** The UI is served by Express, not loaded from
   `file://`. Loading `frontend/dist/index.html` over `file://` breaks `/api` (it resolves to
   `file:///api`) and makes requests cross-origin with `Origin: null`, which
   `backend/utils/origins.js` rejects. Do not reintroduce `loadFile()` for the app window.

Client machines run the same build in **client mode** (`HRIS_SERVER_URL`, or UDP auto-discovery on
port 41234) and skip the backend entirely — see [PRODUCTION_PLAN.md](PRODUCTION_PLAN.md) § Client Mode.
The server setup now bundles and installs Tailscale as a private network path; the hotspot/LAN
broadcast and client discovery stay as the fallback — see [TAILSCALE_GUIDE.md](TAILSCALE_GUIDE.md).

## 2. What exists (file map)

| Path | Role |
| --- | --- |
| `package.json` → `build` | electron-builder config: `files`, `extraResources`, icon, output `release/` |
| `package.json` → `package:dir` | build the frontend, then unpacked app folder |
| `package.json` → `installer:build` | `package:dir` + compile `installer/hris.iss` |
| `desktop/main.js` | Electron shell: splash, service health check, window, client discovery |
| `backend/app.js` | serves `frontend/dist` + SPA fallback when the folder exists |
| `backend/utils/backupService.js` | `BACKUP_DIR` env override (install dir is read-only) |
| `installer/hris.iss` | Inno Setup script (install/uninstall) |
| `installer/scripts/setup-database.ps1` | detects MySQL; installs/initializes/creates the DB when none exists |
| `installer/scripts/init-config.ps1` | creates `ProgramData\HRIS\{config,Logs,Backups}` + generates `.env` once; on later runs appends new plain template keys to an existing `.env`; writes `config\config-version.json` and `Logs\init-config.log`; restricts the config folder to SYSTEM + Administrators |
| `installer/scripts/install-service.ps1` | registers/restarts the NSSM service, waits for `/api/health` |
| `installer/scripts/uninstall-service.ps1` | stops + removes the HRIS-Backend service before files are deleted |
| `installer/scripts/uninstall-database.ps1` | uninstall only: stops + deletes the `MySQL84` service and uninstalls the bundled MySQL Server 8.4 MSI; leaves a pre-existing MySQL* server and the HRIS data directory alone |
| `installer/scripts/setup-tailscale.ps1` | installs the bundled Tailscale MSI silently, ensures the Tailscale service starts at boot, sets Unattended Mode (server: locks the Tailscale `UnattendedMode` policy so it stays connected after logout/reboot with no user signed in); leaves an existing Tailscale sign-in unchanged; client setup joins with an embedded/sidecar auth key |
| `installer/scripts/uninstall-tailscale.ps1` | uninstall only: removes Tailscale when `tailscale-installed-by-hris.json` says the HRIS setup installed it |
| `installer/tailscale/tailscale-setup-1.106.6-amd64.msi` | Tailscale payload (gitignored ~170 MB); the script refuses to compile without it |
| `installer/config/.env.template` | **tracked** production env template — placeholders (`__SESSION_SECRET__`, `__BACKUP_KEY__`, `__DB_*__`, `__MYSQLDUMP_PATH__`) and empty keys only, never a real credential |
| `installer/build-env-template.js` | writes the **untracked** `installer/config/.env.bundle` (the template plus the fixed Google/SMTP values from `installer/config/.env.fixed` or `backend/.env.local`) — this is the file the setup ships as `{app}\config\.env.template` |
| `installer/config/.env.fixed` | optional untracked override file for the fixed deployment values (Google sign-in, SMTP); wins over `backend/.env.local` |
| `installer/mysql/mysql-8.4.x-winx64.msi` | MySQL Server payload (gitignored ~130 MB); the script refuses to compile without it |
| `installer/tools/nssm.exe` | service manager (tracked in git; the build fails fast if it is missing) |
| `installer/tools/vc_redist.x64.exe` | Microsoft Visual C++ 2015-2022 x64 runtime (tracked, ~25 MB, `https://aka.ms/vs/17/release/vc_redist.x64.exe`). `setup-database.ps1` installs it before the MySQL step, because MySQL 8.4 aborts with `1603` on a machine without it |
| `installer/output/` | compiled installers (gitignored) |
| `release/` | electron-builder output (gitignored) |

`shared/tableIII.json` is required at runtime by `backend/utils/tableIII.js`
(`require('../../shared/tableIII.json')`); it is shipped as an `extraResources` entry. A new
runtime file outside `backend/` must be added there too, or the packaged backend crashes with
`Cannot find module`.

## 3. The pipeline, phase by phase (build → install)

Everything below is sequential. `npm run installer:build` runs phases 2–4 in one command; each
phase is also listed separately so a failure can be isolated and re-run.

**Always follow [BUILD_GUIDE.md](BUILD_GUIDE.md)** for a rebuild. Do not skip the payload
checks or compile `hris.iss` alone from an old `release/win-unpacked`.

| Phase | What | Command | Gate — do not continue unless |
| --- | --- | --- | --- |
| 0 | Prerequisites on the build machine | see § 3.0 | Node 20+, Inno Setup 6, `nssm.exe`, MySQL MSI present |
| 1 | Install dependencies | `npm ci` + `npm ci --prefix backend` + `npm ci --prefix frontend` | no errors; three `node_modules` exist |
| 2 | Build the UI | `npm run build:frontend` | `frontend/dist/index.html` exists |
| 3 | Package the app | `npm run package:dir` then `node installer/verify-build.js payload` | `release\win-unpacked\DOTr HRIS.exe` exists, `verify-build.js payload` passes (app.asar version, backend/node_modules present) |
| 4 | Compile the installer | `ISCC.exe installer\hris.iss` then `node installer/verify-build.js setup` | `installer\output\DOTr-HRIS-Setup-<version>.exe` exists and passes the setup check |
| 5 | Install on the server PC | run the setup `.exe` (admin) | exit 0, service Running, `/api/health` 200 |
| 6 | Database provisioning | automatic, inside phase 5 | `.env` has DB settings; DB reachable |
| 7 | Verify | § 7 checklist | every tick passes |
| 8 | Upgrade / remove | § 5 | old config kept; HRIS services and the HRIS-installed MySQL removed on uninstall |

### 3.0 Phase 0 — prerequisites (once per build machine)

- **Node 20+** and npm.
- **Inno Setup 6** → `C:\Program Files (x86)\Inno Setup 6\ISCC.exe` (the `installer:build`
  script hardcodes this path).
- **`installer/tools/nssm.exe`** — tracked in git; the installer build aborts with a clear
  error if it is missing (see § 9).
- **`installer/tools/vc_redist.x64.exe`** — tracked in git; the installer build aborts if it is
  missing. It is the Visual C++ 2015-2022 x64 runtime that MySQL 8.4 needs.
- **`installer/mysql/mysql-8.4.x-winx64.msi`** — gitignored (~130 MB). The script **refuses to
  compile** without it, so a setup that cannot provision a database is never built.
- **`installer/tailscale/tailscale-setup-1.106.6-amd64.msi`** — gitignored (~170 MB). The script
  **refuses to compile** without it, so the server setup always carries Tailscale.

### 3.1 Phase 1 — dependencies

```powershell
npm ci
npm ci --prefix backend
npm ci --prefix frontend
```

Do not skip `backend`/`frontend`: they are separate `package.json` files, and `package:dir` ships
`backend/node_modules` as-is.

### 3.2 Phase 2 — build the frontend

```powershell
npm run build:frontend      # = npm run build --prefix frontend
```

Output is `frontend/dist`. That folder is what the packaged Express serves — a stale or missing
build is shipped as-is, so rebuild after any frontend change.

### 3.3 Phase 3 — package the app (~1–3 min)

```powershell
npm run package:dir         # = build:frontend + electron-builder --dir
```

Output:

```
release\win-unpacked\DOTr HRIS.exe        double-clickable app
release\win-unpacked\resources\...        asar (desktop shell) + extraResources
```

`extraResources` carries `frontend/dist`, `backend`, `backend/node_modules` and `shared`. If you
add a runtime file outside those paths, add it here too (§ 2).

**Fails if the installed service is running:** `EBUSY ... rmdir release\win-unpacked`. Stop the
service first (see § 6), or build on a machine where the app is not installed.

### 3.4 Phase 4 — compile the installer (~2–3 min, mostly compression)

```powershell
& 'C:\Program Files (x86)\Inno Setup 6\ISCC.exe' installer\hris.iss
```

Output: `installer\output\DOTr-HRIS-Setup-<version>.exe` (≈246 MB with the MySQL payload).
`<version>` comes from `#define AppVersion` in `installer/hris.iss` — bump it per release,
together with the root `package.json` version.

Shortcut for phases 2–4:

```powershell
npm run installer:build
```

### 3.5 Phase 5 — install on the server PC

Copy the setup `.exe` to the target machine and run it (administrator). Unattended:

```powershell
.\DOTr-HRIS-Setup-1.0.0.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG=C:\Temp\hris-install.log
```

What it does is detailed in § 4. The install is complete only when:

```powershell
(Get-Service HRIS-Backend).Status                  # Running
curl.exe -s http://127.0.0.1:5000/api/health       # {"ok":true}
```

Setup now runs this same verification itself at the end (and shows an error box listing every
`[FAIL]` line when something is wrong). You can repeat it at any time from **Start Menu → DOTr HRIS
→ Check installation**, which also tries to re-register a missing/stopped `HRIS-Backend` service.
The full report is in `C:\ProgramData\HRIS\Logs\install-check.txt`.

If health never comes up, read `C:\ProgramData\HRIS\config\setup-database.log` (warnings about the
database step) and `Logs\backend-err.log` (the backend's own error; usually an empty or wrong
`DB_PASSWORD` in `.env` when an existing MySQL was reused).

### 3.6 Phase 6 — database

Automatic during phase 5. `setup-database.ps1` runs on every install/upgrade, but reuses the
password from `db-settings.json`/`.env` and skips the schema import when `hris` already has a
`users` table; `init-config.ps1` writes `.env` only when it does not exist yet, and when it does
exist it appends any new plain keys from `config\.env.template` without touching existing values.

- **No `MySQL*` service** → silent MSI (binaries only), data dir `C:\ProgramData\HRIS\MySQL\Data`,
  service `MySQL84` registered as `mysqld --install --datadir=...` (no `my.ini` is generated —
  the server runs on its compiled defaults), random root password, `hris` database created,
  settings written into `.env`. If anything already answers on `127.0.0.1:3306`, setup stops
  *before* running the MSI: the readiness probe and the `ALTER USER` would otherwise hit that
  other server.
- **A `MySQL*` service exists** → left untouched (no password change, no datadir change). The
  script detects the port that server listens on (its `--defaults-file`/`my.ini`, then the value
  recorded by an earlier setup, then 3306–3309; a `SELECT 1` login confirms it, or the first port
  that accepts a TCP connection), records that port in `db-settings.json`/`DB_PORT`, and passes
  `--protocol=TCP --host=127.0.0.1 --port=N` to every `mysql.exe` call. It then locates
  `mysql.exe` (default install dirs, the service's own binary path, then `PATH`), verifies root
  login with the password from `db-settings.json`/`.env`, and imports `schema.sql` and `seed.sql`
  only when the `hris` `users` table is missing. When login fails, the reason is
  appended to `config\setup-database.log`, the stored password is kept in `.env`, and the install
  continues — the backend health check is what surfaces the problem to the operator.

When a `MySQL*` service exists, the wizard also shows one **MySQL database** page right after
"Select Destination Location": the server port (prefilled with the port read from the service) and
the root password (masked, with a "the root account has no password" checkbox). Clicking Next runs
`scripts\set-db-settings.ps1` hidden, which finds `mysql.exe`, runs `SELECT 1` as root against that
port, and on success writes `config\db-settings.json` (the port and password that
`setup-database.ps1`/`init-config.ps1` turn into `DB_PORT`/`DB_PASSWORD`). A rejected login shows
the reason and stays on the page; an empty password field keeps the value a previous setup saved.
The page is skipped on silent installs and on machines without a MySQL service. The host and the
database name are fixed (`localhost`, `hris`) and are not asked for.

`setup-database.ps1` imports the bundled `mysql\schema.sql` and `mysql\seed.sql` into the new
`hris` database (idempotently — a present `users` table stops the import), so the first start has
the full schema and reference data. It then creates the application's own MySQL account:
`hris`@`localhost` with rights on `hris.*` only, verified with a `SELECT 1` login before anything
is written. `db-settings.json` keeps the root password (setup needs it on the next run) plus
`AppUser`/`AppPassword`, and `init-config.ps1` writes the latter into `DB_USER`/`DB_PASSWORD`. An
upgrade keeps the existing application account while it still logs in; if it cannot be created,
the application stays on `root` and the reason is logged to `config\setup-database.log`.

Reference lookups (area types, contract employment types, employment statuses, position levels)
are applied by `backend/migrations/migrate_reference_lookups.js` on the first backend start after
an upgrade, because `seed.sql` only runs for a brand new database. See
[DATABASE_GUIDE.md](DATABASE_GUIDE.md) § Migration and rollback procedures. **First login:** on a database with no active account and no
administrator, the first registration becomes an active administrator without the email PIN —
that path exists for a build that ships no mail credentials (check `EMAIL_USER` in `.env` if the
setup was built without them). Every later registration uses the normal emailed 6-digit PIN, so
the mail credentials must be present in `.env` before adding staff accounts.
If an existing database has active accounts but no administrator (an upgrade from a build that
only wrote `role='user'`), promote one account once:

```powershell
$env:ELECTRON_RUN_AS_NODE=1; $env:ENV_FILE='C:\ProgramData\HRIS\config\.env'
& 'C:\Program Files\DOTr HRIS\DOTr HRIS.exe' resources\backend\scripts\promoteAdmin.js user@example.com
```

### 3.7 Phase 7 — verify

Use the checklist in § 7. Do not hand a machine over before health, service status and one login
through `http://127.0.0.1:5000` pass.

### 3.8 Phase 8 — upgrade and remove

Run the new setup over the existing install; `ProgramData\HRIS\config\.env`, logs and backups are
kept, the service is replaced, MySQL is not re-provisioned. An in-app update writes
`Logs\update.log` and `Logs\update-setup.log` (see § 7). Removal keeps `ProgramData` and the
database. See § 5.

### 3.9 Fixed deployment settings (Google sign-in, SMTP)

Some values are the same on every device: the Google OAuth client, the SMTP account and the
notification recipients. They are not typed into `C:\ProgramData\HRIS\config\.env` by hand.

1. Put them in `installer/config/.env.fixed` (untracked, gitignored) — or leave them only in
   `backend/.env.local`; the fixed file wins when both exist.
2. `npm run installer:build` runs `node installer/build-env-template.js`, which copies the
   whitelist (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URIS`, `EMAIL_HOST`,
   `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_APP_PASSWORD`, `NOTIFICATION_EMAIL_RECIPIENTS`) into
   `installer/config/.env.bundle` and prints the key **names** it bundled. `ISCC` refuses to
   compile without that file.
3. The setup installs the bundle as `{app}\config\.env.template`; `init-config.ps1` writes it to
   `C:\ProgramData\HRIS\config\.env` on a new machine, and on an upgrade fills only keys that are
   present but empty.
4. `check-install.ps1` warns when `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are empty, so a build
   without them is visible in `Logs\install-check.txt` instead of on the login page.

Never commit `.env.fixed` or `.env.bundle`. Machine-specific values (`DB_*`, `PORT`,
`SESSION_SECRET`, `BACKUP_ENCRYPTION_KEY`, `BACKUP_DIR`, `LOG_FILE`, `MYSQLDUMP_PATH`) must not be
bundled — `init-config.ps1` and `setup-database.ps1` generate them on the target machine.

---

## 4. What the installer does

`installer/hris.iss`:

- **Copies** `release/win-unpacked/*` → `{app}` (`C:\Program Files\DOTr HRIS`), plus
  `tools\nssm.exe`, `scripts\*.ps1`, `config\.env.template`.
- **Before** copying files (`PrepareToInstall`): if a previous install or `HRIS-Backend` service
  exists, runs `uninstall-service.ps1`. The script stops and removes the service (NSSM would
  otherwise restart the executable and keep it locked), waits until the service is gone, then
  force-stops the desktop window — its close handler shows a confirmation dialog that would block
  setup. If the service survives, setup aborts with an actionable message instead of retrying.
  `CloseApplications=no` keeps Inno's Restart Manager out of this, since it only sends `WM_CLOSE`.
- **Deletes** `{app}\resources` and `{app}\locales` first (`[InstallDelete]`), so files removed
  between versions do not linger.
- **After** copying (`[Run]`, post-install):
  1. `init-config.ps1` → `setup-database.ps1`:
     - **MySQL already present** (any service named `MySQL*`) → it is left completely alone: no
       second copy, no password change, no datadir change. The script verifies root login with the
       stored password and imports the bundled schema only when `hris` has no `users` table. If the
       login fails, the reason goes to `config\setup-database.log`, `.env` keeps the stored value
       to correct, and the backend health check fails visibly.
     - **No MySQL** → the bundled MSI is installed silently (`/qn`, binaries only), a data
       directory is initialized under `C:\ProgramData\HRIS\MySQL\Data`, the `MySQL84` service is
       registered with `mysqld --install --datadir=...` (no `my.ini`; compiled server defaults), a
       random 24-character root password is set, and the `hris` database is created. The generated
       password goes into `.env`, so app and database agree from the first start. A server already
       answering on `127.0.0.1:3306` aborts setup before the MSI runs, because the checks that
       follow would otherwise target that foreign instance.
  2. `init-config.ps1` — creates `C:\ProgramData\HRIS\{config,Logs,Backups}` and, **only if
     `.env` is absent**, writes it from the template with the database settings from step 1, a
     random 32-byte `SESSION_SECRET` (64 hex chars), a random 32-byte `BACKUP_ENCRYPTION_KEY`
     (base64), absolute `BACKUP_DIR` / `LOG_FILE`, and the detected `MYSQLDUMP_PATH`.
     An existing `.env` is **never** overwritten — replacing the session secret would sign every
     user out, and the database password must survive upgrades. It also means an upgrade never
     re-provisions MySQL. The template it reads is the build's generated `.env.bundle`, so the
     fixed deployment settings (Google sign-in, SMTP) arrive on a new machine without a hand
     edit. On an upgrade, a key that is present in the existing `.env` but **empty** takes the
     bundle value; any value already set is kept (see § 3.9).
     On every run it also writes `config\config-version.json` (format version, app version,
     timestamp, what the run did, keys added and keys that still need a value) and rewrites
     `APP_VERSION` from the installed executable, so `/api/health` and Settings → Configuration
     name the build actually on disk. Finally it locks the config folder: inherited entries are
     removed and only `SYSTEM` (the service account) and `Administrators` keep access, because
     the file holds the database password and both secrets. A failure there is recorded in
     `Logs\init-config.log` and does not stop the install.
  3. `install-service.ps1` — verifies any previous `HRIS-Backend` is really gone, installs it
     against `{app}`, sets `ELECTRON_RUN_AS_NODE=1` + `ENV_FILE=C:\ProgramData\HRIS\config\.env`,
     `SERVICE_AUTO_START`, `DependOnService <a running MySQL* service>` (so a freshly installed
     `MySQL84` is honoured), log files under `C:\ProgramData\HRIS\Logs`, restart on crash (5 s),
     then waits up to 45 s for `Running` and up to 90 s for `/api/health`.
  4. If the service or health check fails, the script throws and exits non-zero. Inno's `[Run]`
     does not roll back on a non-zero exit, and it **ignores the exit code entirely**, which used
     to end in a silent "Finish" with no backend. After the `[Run]` steps, `[Code]`
     (`CurStepChanged(ssPostInstall)`) runs `scripts\check-install.ps1 -Repair`, which verifies
     the payload files, `.env` keys, MySQL reachability/service, the `HRIS-Backend` registration
     (and its binary path), its `Running` state, and `/api/health`; it retries
     `install-service.ps1` when the service is missing or stopped, writes
     `Logs\install-check.txt`, and returns non-zero on failure. Setup then shows an error box with
     every `[FAIL]` line (skipped for silent installs, where the report file is the record). When
     nothing answers on the database port, the report also carries the tail of
     `config\setup-database.log`, so the reason the database step stopped is in the same place as
     the symptom.
- **Re-running the check:** Start Menu → DOTr HRIS → Check installation
  (`{app}\scripts\check-install.cmd`) opens an elevated console, runs the same script with
  `-Repair`, and leaves the window open with the result.
- **Operator feedback:** the scripts run hidden. The wizard status line names each step
  ("Preparing the database...", "Starting the backend service...", "Verifying the installation...");
  `Logs\install-check.txt` is the verification report, `Logs\install-service.log` is the
  service-install transcript, `Logs\backend-out.log` / `backend-err.log` are the service output,
  `config\mysql-install.log` is the MySQL MSI log, and `config\setup-database.log` is written only
  when the database step aborts or warns (e.g. an existing MySQL rejected the stored root
  password). An in-app update also writes `Logs\update.log` (app: check, download, checksum,
  install launch) and `Logs\update-setup.log` (full Inno Setup log from `/LOG`).
- **Uninstall** (`[UninstallRun]`, before file removal): runs `uninstall-service.ps1` (stop +
  `nssm remove`, wait, force-close the app), then `uninstall-database.ps1`, which stops and
  deletes the `MySQL84` service that the setup registered and uninstalls the bundled MySQL Server
  8.4 program (`msiexec /x`). A MySQL server that was already on the computer (for example
  `MySQL80`) is not touched. It writes `Logs\uninstall-database.log` (and
  `Logs\mysql-uninstall.log` for the MSI). `C:\ProgramData\HRIS` (config, logs, backups and the
  MySQL data directory) is kept, so the next setup reuses the data directory. Uninstall then
  deletes `{app}` and removes shortcuts, silently.

Installing and uninstalling both require administrator rights (`PrivilegesRequired=admin`).

## 5. Install / upgrade / remove

**Install or upgrade** — run the release `.exe`. For unattended installs:

```powershell
.\DOTr-HRIS-Setup-1.0.0.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG=C:\Temp\hris-install.log
```

Upgrades keep `ProgramData\HRIS\config\.env`, logs and backups. The running app is force-closed
during an upgrade, so save any in-progress form before running setup. Plain keys added to
`config\.env.template` by a release are appended to the existing `.env`; existing values are never
changed, and a key whose template value is a `__PLACEHOLDER__` is skipped and flagged with a
`# WARNING` comment for the operator. Downgrades are refused: the setup reads the installed
executable's version and stops before touching files if the installed version is newer.

**Remove** — any of:

- Settings → Apps → Installed apps → DOTr HRIS → Uninstall
- `& 'C:\Program Files\DOTr HRIS\unins000.exe'` (admin)
- Re-run the setup file and choose Remove

To remove **every** trace afterwards (including the HRIS database): the uninstaller removes the
`HRIS-Backend` and `MySQL84` services and the bundled MySQL Server 8.4 program, but keeps the
data. Delete `C:\ProgramData\HRIS` after the uninstall:
`Remove-Item 'C:\ProgramData\HRIS' -Recurse -Force`. The uninstaller never touches application
data.

## 6. Operating the server

| Task | Command / location |
| --- | --- |
| Health check | `Invoke-WebRequest http://127.0.0.1:5000/api/health` → `{"ok":true}` |
| UI | `http://127.0.0.1:5000` (other machines: `http://<server-ip>:5000`) |
| Service status | `Get-Service HRIS-Backend` |
| Database service (only if the setup installed one) | `Get-Service MySQL84`; data in `C:\ProgramData\HRIS\MySQL\Data`; root password in `.env`; log `ProgramData\HRIS\Logs\mysql-error.log` |
| Start / stop / restart | `& 'C:\Program Files\DOTr HRIS\tools\nssm.exe' start\|stop\|restart HRIS-Backend` (admin) |
| App logs | `C:\ProgramData\HRIS\Logs\backend-out.log`, `backend-err.log` (emptied at each backend start; capped at 10 MB per run) |
| Backend app log | `C:\ProgramData\HRIS\Logs\backend.log` (via `LOG_FILE`; replaced at each backend start, so it shows only the current run) |
| Configuration | `C:\ProgramData\HRIS\config\.env` — edit as administrator, then **restart the service** (the folder is readable only by SYSTEM and Administrators) |
| Configuration status | Settings → System → Configuration in the app (admin only): build, env-file path, database state, last migration, `config-version.json` marker, service state, and **Test database connection** |
| Installation check | Start Menu → `DOTr HRIS (Check installation)`, or `powershell -NoProfile -ExecutionPolicy Bypass -File 'C:\Program Files\DOTr HRIS\scripts\check-install.ps1' -Repair` (admin); report: `Logs\install-check.txt` |
| Install logs | `Logs\install-check.txt` (verification), `Logs\install-service.log` (service), `config\setup-database.log` (database warnings/aborts), `config\mysql-install.log` (MSI), `Logs\backend-out.log` / `backend-err.log` (backend) |
| Update logs | `Logs\update.log` (app check/download/checksum/install launch), `Logs\update-setup.log` (Inno Setup log from an in-app update) |
| Backups | `C:\ProgramData\HRIS\Backups` (via `BACKUP_DIR`) |
| Port | `PORT=` in `.env`; clients learn the URL from the UDP broadcast, but the firewall rule and the installer assume 5000 |

The port is deliberately fixed. If 5000 is taken in production that is a real conflict: the app
shows "The DOTr HRIS backend service is not running" instead of silently moving to another port,
because the firewall rule, the service and every client point at 5000.

## 7. Verification (what was actually run — 2026-12-09)

Run on a Windows 11 machine with MySQL 8, using a clone and a throwaway database
(`hris_deploy_test`), not on a clean VM:

- ✅ `npm run package:dir` → `release/win-unpacked/DOTr HRIS.exe`, login window, bundled backend answers `/api/health`.
- ✅ Service install: `Running` + `AUTO_START`, `DependOnService MySQL80`, logs written, schedulers started.
- ✅ UI closed → `/api/health` still 200, service still Running (background runtime requirement).
- ✅ Packaged app never spawns a second backend: pointed at a dead port, it stays on the splash with an error and starts no child process.
- ✅ `npm run installer:build` → setup includes the MySQL payload (246 MB).
- ✅ Silent install to `Program Files`: install exit 0, service Running from the install dir, health 200, Start Menu + Public Desktop shortcuts, `nodemon`/`tests`/`scripts` absent from the package, `shared/tableIII.json` present.
- ✅ Existing `.env` untouched by an install over it; fresh generation produces a 64-char session secret, 44-char base64 backup key, absolute paths, detected `mysqldump`, and is idempotent on re-run.
- ✅ Database detection: with `MySQL80` present, `setup-database.ps1` returns the settings and installs nothing (no second copy, no password change); the generated `.env` then carries `DB_HOST/PORT/NAME/USER` and an empty `DB_PASSWORD`.
- ✅ Compile guard: renaming the MySQL MSI away makes `ISCC` abort with "MySQL payload missing"; the setup grows from 120 MB to 246 MB when the payload is included.
- ✅ Installer feedback: the wizard status line, the message box and
  `Logs\install-summary.txt` / `install.log` report each decision; installing over an existing
  `.env` reports "Existing configuration was kept ... uses database 'hris_deploy_test'".
- ✅ Silent uninstall: service removed, port freed, `Program Files` gone, shortcuts gone, `ProgramData` kept.
- ✅ (2026-12-10) Upgrade hang fix: PowerShell parser clean for all three scripts;
  `uninstall-service.ps1` exits 0 when no service is present; `installer:build`/ISCC compile
  succeeded, producing `DOTr-HRIS-Setup-1.1.2.exe` with the new `PrepareToInstall` logic.
- ✅ (2026-12-10) `setup-database.ps1` refuses to wipe a non-empty MySQL data directory when no
  `MySQL*` service is registered.
- ✅ (2026-12-11) Post-install check: all five installer scripts parse cleanly
  (`Parser::ParseFile`); `check-install.ps1` run against this machine reports the expected
  `[FAIL]` lines for a missing payload, reads an `.env`, detects the running `MySQL80` service,
  flags a service registered against another directory, and passes `/api/health`
  (`{"ok":true}`), exiting 1; `install-service.ps1` now derives `PORT` from `.env`. ISCC compile
  of 1.1.5 with `check-install.ps1`/`.cmd`, the new icon entry and `CurStepChanged` succeeded
  (`installer/output/DOTr-HRIS-Setup-1.1.5.exe`).

Not verified: a clean Windows VM, the MySQL provisioning branch itself (MSI install → initialize →
service → password → database), database schema loading, reboot persistence (the service is
`AUTO_START` and starts correctly by hand, but no reboot was performed), and a real upgrade over a
machine with `HRIS-Backend` installed (the hang scenario was fixed from the failure analysis and
compile, not re-run).

## 8. Known gaps (in priority order)

1. **MySQL provisioning is unverified end to end.** Detection and config generation were exercised
   against an existing MySQL 8.0, and the MSI's behaviour was inspected (binaries only, no
   property-driven configuration), but the "install 8.4 → initialize → service → password →
   database" branch has never actually run — it would install a second MySQL on the dev machine.
   Validate it on the clean VM first.
2. **Uninstall removes MySQL but keeps the data directory.** The uninstaller stops and deletes
   `MySQL84` and uninstalls the bundled MySQL Server 8.4 program, so a reinstall starts with no
   leftover service. `C:\ProgramData\HRIS\MySQL\Data` stays behind on purpose (data safety); the
   next setup registers `MySQL84` on it again. There is no option to delete the data during
   uninstall.
3. **No clean-VM run** — the current evidence is same-machine.
4. **Package version is manual** — bump `#define AppVersion` in `installer/hris.iss` together
   with `package.json`.
5. **No update feed** — upgrades are "run the new setup over the old one". Do not implement
   `git pull` on a production machine.

## 9. Troubleshooting (failures seen while building this)

| Symptom | Cause | Fix |
| --- | --- | --- |
| Setup stops at "Preparing the database": something is already listening on 127.0.0.1:3306 | A MySQL/MariaDB server runs without a `MySQL*` service, so the installer cannot tell it apart from the instance it would provision | Stop that server, or register it as a service named `MySQL84`; nothing was installed |
| Backend health fails after setup; `backend-err.log` shows access denied | An existing MySQL was reused with an empty or wrong `DB_PASSWORD` (reason recorded in `config\setup-database.log`) | Set the correct `DB_PASSWORD` in `C:\ProgramData\HRIS\config\.env`, then restart `HRIS-Backend`; the next setup asks for it on the "MySQL database" page |
| `Cannot find module '../../shared/tableIII.json'` | `shared/` not packaged | keep the `extraResources` entry for `shared` |
| Backend child exits with `Cannot find module 'express'` | `backend/node_modules` not packaged | keep the separate `extraResources` entry for `backend/node_modules` |
| Blank window / requests to `file:///api` / CORS `Origin: null` | UI loaded with `loadFile()` | load `http://127.0.0.1:<PORT>`; Express serves `frontend/dist` |
| `SESSION_SECRET is required for password-change OTP hashing` | env file not found | `ENV_FILE` must point at `C:\ProgramData\HRIS\config\.env`; for dev runs it is `backend/.env.local` |
| `EBUSY ... rmdir release\win-unpacked` while packaging | installed service is running from that folder | stop the service, rebuild, start it again |
| `ECONNREFUSED` / `ETIMEDOUT` in `backend-err.log`, health never 200 | wrong `DB_PASSWORD`/`DB_NAME` in `.env` | edit `.env`, restart the service |
| `ISCC` aborts with "MySQL payload missing" | the gitignored MSI is absent from the build machine | copy `mysql-8.4.x-winx64.msi` into `installer\mysql\` |
| Installer health check fails, `DB_PASSWORD` empty | an existing MySQL was found, so nothing was provisioned | fill `DB_PASSWORD` in `.env`, restart the service |
| "I saw no MySQL message at all" | two legitimate reasons, both logged: an existing `MySQL*` service means nothing is installed on purpose, and an existing `.env` means the whole config step is skipped | read `ProgramData\HRIS\Logs\install-summary.txt`; it names the branch taken and the database in use |
| MySQL provisioning fails (`msiexec` non-zero, service will not start) | datadir/port conflict, missing VC++ runtime, or a half-installed MSI | read `ProgramData\HRIS\Logs\mysql-install.log` and `mysql-error.log`; remove the `MySQL84` service before retrying |
| Two backend instances / duplicated reminders | packaged app spawned its own backend | packaged builds must only attach (already enforced in `desktop/main.js`); never start `node server.js` by hand on the server |
| Service starts before the database is ready | missing dependency | keep `DependOnService` set to the MySQL service name |
| `nssm.exe` opens a GUI and hangs a script | `nssm version` / no arguments is not a CLI command | always pass an explicit command (`install`, `set`, `start`, `status`) |
| Setup hangs or shows a repeating "file in use" prompt when run over an existing install | files are copied while `HRIS-Backend` runs (NSSM restarts the locked executable) and Inno's `WM_CLOSE` hits the app's close-confirm dialog | fixed: `PrepareToInstall` stops/removes the service and force-closes the window, and `CloseApplications=no`; do not move service teardown back into `[Run]` |
| Setup says the previous backend service could not be stopped | service stuck in `STOP_PENDING` or held by a stuck NSSM child | restart Windows, then run setup again |
| Setup says it refuses to overwrite the existing MySQL data directory | no `MySQL*` service is registered but `C:\ProgramData\HRIS\MySQL\Data` exists | start or re-register the MySQL service; deleting that folder destroys the `hris` database |
| Backend is missing after an install (no `HRIS-Backend` in `services.msc`, Task Manager shows nothing listening on 5000) | the hidden `install-service.ps1` step failed and Inno cannot surface `[Run]` exit codes | run Start Menu → DOTr HRIS → Check installation (admin): it re-registers the service and reports the cause, or read `Logs\install-check.txt`, `Logs\install-service.log` and `Logs\backend-err.log` |
| Check installation reports `HRIS-Backend is registered against another installation` | a service from a previous install directory (or a moved install) survived | run the same version's setup over the install, or `nssm remove HRIS-Backend confirm` (admin) and re-run the check |
| Check installation reports `No database server answers` / `database unreachable` | MySQL service stopped, or `DB_HOST`/`DB_PORT` in `.env` point at the wrong server | start `MySQL84` (or the existing `MySQL*` service), fix `.env`, then restart `HRIS-Backend`. The report now names the port to use when MySQL answers on 3306–3309 or when `db-settings.json` records a different one; setups before 1.1.9 always wrote `DB_PORT=3306` even when the existing server listened elsewhere |

## 10. Rules for future agents

- Read this file and [PRODUCTION_PLAN.md](PRODUCTION_PLAN.md) before touching packaging.
- Never commit `installer/output/`, `release/`, `installer/tools/*.exe`, or any `.env`.
- Never overwrite an existing `C:\ProgramData\HRIS\config\.env`, and never hardcode secrets in
  the installer — generate them at install time.
- Keep the packaged app **attach-only**; a spawned second backend double-runs schedulers
  (reminders, accrual, retirement).
- Anything the backend reads at runtime from outside `backend/` must be added to
  `extraResources`, or the installed app breaks while the dev build works.
- Packaging scripts are not covered by automated tests. After any change under `desktop/`,
  `backend/app.js` static serving, or `installer/`, re-run § 7 by hand and update § 7 and § 8.

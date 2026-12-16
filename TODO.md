# TODO — installer / upgrade hardening

> Follow-up to the 1.1.5 installer/updater work. Context: [docs/CHANGELOG.md](docs/CHANGELOG.md)
> (2026-12-11, installer/updater entry), [docs/PROJECT_KNOWLEDGE.md](docs/PROJECT_KNOWLEDGE.md) §1,
> [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) §3.5–§6. Check items off as they land.

## Open (severity order)

- [ ] **0. The setup now carries the Google client secret and the mail app password.**
  `installer/build-env-template.js` reads them from `installer/config/.env.fixed` (or
  `backend/.env.local`) into the gitignored `installer/config/.env.bundle`, which the setup ships
  and installs into `C:\ProgramData\HRIS\config\.env`. Anyone with the setup file or the machine
  can read them. Decide the policy before the build leaves the office: rotate the Google client
  secret and the mail app password per release, or add a first-run screen that asks the operator
  for them. Never commit the bundle or the fixed file.

- [ ] **1. Run the fresh-MySQL branch on a clean Windows VM.**
  Every other installer path has been exercised; the "no `MySQL*` service" branch
  (`setup-database.ps1`: MSI → `--initialize-insecure` → `mysqld --install MySQL84` → password →
  `hris` + schema import) has never actually run — it would install a second MySQL on a dev
  machine. This is the top release risk: the branch was also the most broken one before 1.1.4.
  Evidence to capture: MSI log (`ProgramData\HRIS\config\mysql-install.log`), `setup-database.log`,
  `db-settings.json`, readiness success without `mysqladmin`, imported `users` table, first
  registration becomes admin, and the port-3306 guard on a machine where something else occupies
  that port.
  **Update 2026-12-14:** the VM run failed at the MySQL MSI with `1603`; the most likely cause is a
  missing Microsoft Visual C++ 2015-2022 x64 runtime. The setup now ships and installs
  `vc_redist.x64.exe` before the database step (`installer/hris.iss`, `setup-database.ps1`) and
  `install-check.txt` names the runtime and the MSI path. The next VM run should be made with a
  rebuilt setup (`npm run installer:build`) — the current `installer/output` build predates the fix —
  and the runtime state must be confirmed with a screenshot of `install-check.txt`.
  **Update 2026-12-16:** the rerun installed the MySQL MSI but stopped at
  `Refusing to overwrite the existing MySQL data directory 'C:\ProgramData\HRIS\MySQL\Data'`:
  an earlier run had created the data directory and left no `MySQL84` service. `setup-database.ps1`
  now registers `MySQL84` on that directory and logs in with a blank root password or the saved
  password instead of refusing (see CHANGELOG 2026-12-16). After that run MySQL84 was running and
  reachable, but `HRIS-Backend` failed with `Access denied for user 'hris'@'localhost'` because
  `init-config.ps1` kept the old `DB_PASSWORD` when `.env` named the same user. Fixed in 1.3.7
  (CHANGELOG 2026-12-16); rerun the 1.3.7 setup on the VM.
  **Gaps found in the 2026-12-14 audit, not fixed:** (a) an upgraded `.env` that
  lacks `BACKUP_DIR` keeps the `# WARNING: new keys need a value` line forever, so
  `check-install.txt` warns on every run and backups fall back to a path inside the
  install folder; (b) `C:\ProgramData\HRIS\MySQL\Data` keeps the default ProgramData
  ACL while `config` is locked to SYSTEM + Administrators; (c) uninstall keeps the
  `MySQL84` service and its data directory (intentional), so a reinstall reuses that
  server and needs `db-settings.json` to survive; (d) an existing MySQL whose root
  password is unknown still cannot be adopted — setup reports it and stops;
  (e) client/server mode over the LAN needs inbound firewall rules for the backend
  port and discovery UDP 41234, and setup creates none (single-machine installs are
  unaffected because everything goes through 127.0.0.1).

- [ ] **2. Run a real upgrade end to end over an installed older build.**
  The upgrade mechanics are reviewed but not executed: same `AppId` → same directory,
  `PrepareToInstall` stops the service and force-closes the app, `[InstallDelete]` removes
  `{app}\resources` / `{app}\locales`, files are copied over, the service is re-created, and
  `init-config.ps1` keeps the existing `.env` (and now appends new plain template keys). Install
  1.1.3, register users, add records, then run 1.1.5 over it and verify: `.env` and `SESSION_SECRET`
  unchanged, MySQL not re-provisioned, `HRIS-Backend` healthy, autoMigrate ran the new migrations,
  records/login intact. No reboot or rollback test has been done either.

- [ ] **3. In-app updater runs an unverified download.**
  `Settings → About` downloads `DOTr-HRIS-Setup-*.exe` from the latest GitHub release and spawns
  it (`desktop/main.js`). The download is now SHA-256 verified when the release publishes an asset
  `digest`; `updates:install` only accepts the exact file downloaded this session. Remaining: sign
  releases (Authenticode) and/or ensure releases publish the `sha256:` digest.

- [x] **4. Failures still reach Finish silently.** *(done 2026-12-11)*
  `CurStepChanged(ssPostInstall)` now runs `installer/scripts/check-install.ps1 -Repair`, which
  verifies payload files, `.env`, MySQL, the `HRIS-Backend` registration/state and `/api/health`,
  retries a missing/stopped service, writes `Logs\install-check.txt`, and returns non-zero on
  failure; setup then shows a `MsgBox` with every `[FAIL]` line (silent installs keep the report).
  The same check is re-runnable from Start Menu → DOTr HRIS → Check installation. Remaining:
  `setup-database.ps1` and `init-config.ps1` still run in `[Run]`, so their own failures only appear
  indirectly through the check (a broken config or DB shows up in `install-check.txt`).
  *(2026-12-14: the database case now carries the `setup-database.log` tail into
  `install-check.txt`; the config case is fixed at the source — see the 1.1.7 fresh-install
  `.env` bug in `docs/PROJECT_KNOWLEDGE.md`.)*

- [x] **7. Least-privilege database user (currently `root`).** *(done 2026-12-14)*
  `setup-database.ps1` creates `hris`@`localhost`, grants rights on `hris.*` only, verifies the
  login, and records `AppUser`/`AppPassword` in `db-settings.json`; `init-config.ps1` writes them
  into `DB_USER`/`DB_PASSWORD` on a fresh install and rewrites an existing `.env` that still says
  `root` (never a remote `DB_HOST`, and never an account that still works). `backupService.js`
  needed `--no-tablespaces`, or MySQL 8 refuses to dump without the `PROCESS` privilege. Root
  stays in `db-settings.json` because setup needs it. Remaining: rotate the root password on
  existing servers, and confirm the backup/restore path on an install that uses the new account
  (not executed — creating the account would touch the live local MySQL server).

- [x] **8. Reference data added in a release never reaches existing installs.** *(done 2026-12-14)*
  `migrations/migrate_reference_lookups.js` applies `migrations/data/referenceLookups.js` on every
  upgrade: it adds a missing row and updates the name columns of an existing one, for the four code
  lists the app depends on (area types, contract employment types, employment statuses, position
  levels). Office-owned lists (offices, positions, plantilla items, places of assignment, area
  codes, PPAs, eligibilities) are deliberately excluded — they hold office data. New lookup rows go
  into that file **and** `seed.sql`. Remaining: `autoMigrate` baselines a database with no
  `schema_migrations` rows, so such a machine skips the new migration (see
  `docs/PROJECT_KNOWLEDGE.md`); run it by hand there.

- [ ] **9. Optional: adopt a server that is not registered as `MySQL*`.**
  Detection is still `Get-Service -Name 'MySQL*'`. A server on 3306 without such a service is
  now refused (safe default) rather than adopted. Adopting it means asking for/holding
  credentials and handling MariaDB; only worth it if operators actually run MySQL under a
  renamed service.

- [x] **10. Protect `ProgramData\HRIS\config\.env` with Windows ACLs.** *(done 2026-12-14)*
  `init-config.ps1` now calls `Set-ConfigAcl` on every run (fresh install and upgrade): it
  removes inherited entries and grants full control to `SYSTEM` (the `HRIS-Backend` account)
  and `Administrators` only, using SIDs (`*S-1-5-18`, `*S-1-5-32-544`) so a localised Windows
  still matches. `.env`, `db-settings.json`, `app-secrets.json` and `config-version.json` are
  locked first, the folder last: protecting a folder makes its children recompute their
  inherited entries at once, which made the script lose access to a file it had just written.
  A failure is logged to `Logs\init-config.log` instead of aborting the install. Remaining:
  verify on a real install that the service still reads `.env` and `/api/health` answers 200,
  and that the elevated Start Menu **Check installation** still passes.

- [x] **11. Add a configuration version marker.** *(done 2026-12-14)*
  `init-config.ps1` writes `config\config-version.json` (`configVersion`, `appVersion`,
  `writtenAt`, `lastRun`, `addedKeys`, `pendingKeys`) on both paths, and `$ConfigVersion` is
  bumped only when the shape of `.env` changes. The `.env` template gains `APP_VERSION=`, which
  is rewritten on every run from the installed executable's `FileVersion` (not
  `ProductVersion`, which adds a `.0`), so `/api/health` and Settings → Configuration name the
  build on disk. The never-overwrite rule is unchanged: an existing value stays, and an
  upgrade records what it added and what still needs a value instead of guessing.

- [x] **12. `/api/health` reports too little for troubleshooting.** *(done 2026-12-14)*
  `backend/app.js` now returns `version`, `environment` and
  `database.schema = { tracked, lastMigration }` next to the existing `ok` / `database` keys
  (`desktop/main.js`, `install-service.ps1` and `check-install.ps1` keep working). No path,
  user or secret is added.

- [x] **13. Read-only configuration view for administrators.** *(done 2026-12-14)*
  New `GET /api/admin/configuration` and `POST /api/admin/configuration/test-database` in
  `routes/adminRoutes.js` (router-wide `requireSession` + `requireAdmin`), and
  Settings → System → Configuration (`pages/SettingsConfiguration.jsx`, `ADMIN_ONLY_KEYS` in
  `SettingsPage.jsx`, `AdminRoute` in the router). The page shows build, uptime, backend port,
  env-file path, database host/port/name/user, connection state, last migration, the marker
  and the `HRIS-Backend` state from `sc.exe query`, plus a real connection test. The password
  is never read, so it cannot reach the renderer; the server-side route replaced the planned
  Electron IPC because the backend already owns the session and the connection. **Restart
  backend service was not built:** the backend cannot restart itself while answering the
  request, and **Check installation** already repairs the service. Remaining: open the page in
  a browser against a live backend, which was not done.

## Done — 1.1.5 (2026-12-11)

- [x] Native calls no longer break on stderr under `$ErrorActionPreference='Stop'`
  (`Invoke-Native`); this was what made schema checks throw and killed the fresh-install readiness
  loop.
- [x] Setup refuses to provision when something already answers on `127.0.0.1:3306`.
- [x] Existing-MySQL branch verifies root login, finds `mysql.exe` via service path/`PATH`, writes
  settings before schema work, and records failures in `config\setup-database.log`.
- [x] Docs corrected: no `my.ini` is generated; `setup-database.log` documented; upgrade behavior
  (`setup-database.ps1` runs every install, `init-config.ps1` keeps an existing `.env`) stated
  accurately.
- [x] An older setup no longer runs over a newer install: `PrepareToInstall` reads the installed
  executable's version (`GetVersionNumbersString`) and refuses when it is newer.
- [x] Existing `.env` on upgrade: `init-config.ps1` appends plain keys missing from
  `.env.template` without overwriting existing values, and skips `__PLACEHOLDER__` keys with a
  `# WARNING` line.
- [x] In-app updater: download is streamed to `Downloads\DOTr-HRIS` with SHA-256 verification
  when the release provides an asset `digest`; `updates:install` only accepts that file.
- [x] Version drift: `installer/check-version.js` fails the build when `package.json` and
  `#define AppVersion` differ; `npm run installer:build` runs it first.
- [x] Checks: script parses; existing-server branch run against local MySQL 8.0 with correct and
  wrong passwords; port probe; docs checker; `init-config.ps1` merge exercised on a temp dir.
  New setup built: `installer/output/DOTr-HRIS-Setup-1.1.5.exe`.

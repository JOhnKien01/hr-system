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

- [ ] **7. Least-privilege database user (currently `root`).**
  The app, `mysqldump` backups (`backend/utils/backupService.js` dumps only `DB_NAME`) and the
  migrations all live inside `hris`, so a dedicated user works:
  `CREATE USER 'hris'@'localhost' IDENTIFIED BY '<random>'; GRANT ALL PRIVILEGES ON hris.* TO ...`.
  Fresh install: easy (write `User`/`Password` in `db-settings.json`). Existing install: needs an
  in-place `.env` rewrite — `init-config.ps1` preserves existing values, so `setup-database.ps1`
  would have to replace the `DB_USER`/`DB_PASSWORD` lines. Root stays needed for the server
  itself; decide whether to rotate it afterwards.

- [ ] **8. Reference data added in a release never reaches existing installs.**
  `seed.sql` is imported only when the database is new (`users` table absent), so new offices,
  positions, settings rows or other lookups added to `seed.sql` in a release do not appear after
  an upgrade. Deliver reference-data changes as idempotent migrations (or run an upsert step)
  instead of relying on `seed.sql`; note it in the deployment guide so releases do not assume
  otherwise.

- [ ] **9. Optional: adopt a server that is not registered as `MySQL*`.**
  Detection is still `Get-Service -Name 'MySQL*'`. A server on 3306 without such a service is
  now refused (safe default) rather than adopted. Adopting it means asking for/holding
  credentials and handling MariaDB; only worth it if operators actually run MySQL under a
  renamed service.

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

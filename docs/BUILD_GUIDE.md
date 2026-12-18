# Rebuild Guide (Desktop App + Installer)

> Use this checklist **every time** you rebuild the DOTr HRIS app or setup file.
> Related: [ENVIRONMENT_GUIDE.md](ENVIRONMENT_GUIDE.md) §7, [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) §2.
>
> **Why this exists:** the 1.3.21 setup was compiled from an incomplete/stale
> `release/win-unpacked`. It contained **zero** `backend/node_modules` files and
> the old 1.3.19 `app.asar`, so the installed app did not start. The setup also
> did not leave `install-check.txt`, the fifth log file. `npm run installer:build`
> now runs `installer/verify-build.js` before and after packaging to catch both.

## 1. Before you start

- Close **DOTr HRIS**, the dev servers, VS Code and any Explorer window open on
  `release\` or `installer\output\`. Locked files cause `EBUSY` and stale builds.
- Confirm dependencies are installed (do not skip this; the build does not run
  `npm install` for you):
  - `node_modules/` exists (electron, electron-builder).
  - `backend/node_modules/` exists and contains `express`, `mysql2`, etc.
    If missing: `npm install --prefix backend`.
  - `frontend/node_modules/` exists. If missing: `npm install --prefix frontend`.
- Confirm the build inputs exist (the verifier also checks these):
  - `installer/tools/nssm.exe`
  - `installer/tools/vc_redist.x64.exe`
  - `installer/mysql/mysql-8.4.13.1-winx64.msi`, `schema.sql`, `seed.sql`
  - `installer/certs-public/dotr-hris-codesign.cer`
  - `installer/scripts/*.ps1`, `*.js`, `*.cmd` — including `check-install.ps1`
    and `check-install.cmd`
  - `installer/config/.env.fixed` (source for the generated `.env.bundle`;
    never commit `.env.bundle`)
- Do not touch the installed app, `HRIS-Backend` service, `C:\ProgramData\HRIS`,
  or the production database for a rebuild.

## 2. Bump the version (when releasing a new build)

Set the same version in all three places:

1. `package.json` → `"version"`
2. `package-lock.json` → top-level `"version"` and `packages[""].version`
3. `installer/hris.iss` → `#define AppVersion`

Then run `npm run check:version`. It must print
`Version consistent: <version>`.

## 3. Build with one command

From the repo root:

```bash
npm run installer:build
```

Do **not** run `ISCC.exe` by itself and do **not** copy an old
`release/win-unpacked`, an old `.iss` file, or a partial payload into place.
That is how 1.3.21 lost `backend/node_modules`.

## 4. What the command does (in order)

| Stage | Command | Result |
| --- | --- | --- |
| 1 | `check-version.js` | `package.json` and `hris.iss` versions match |
| 2 | `build-env-template.js` | writes gitignored `installer/config/.env.bundle` |
| 3 | `verify-build.js pre` | checks all source inputs + backend dependencies; removes old `release/win-unpacked` |
| 4 | `package:dir` | `vite build` → `frontend/dist`; `electron-builder --dir` → fresh `release/win-unpacked` |
| 5 | `verify-build.js payload` | checks payload is complete, fresh and clean (see §5) |
| 6 | `sign-artifacts.js app` | signs `release/win-unpacked/DOTr HRIS.exe` |
| 7 | `ISCC.exe installer/hris.iss` | compiles the setup → `installer/output/DOTr-HRIS-Setup-<version>.exe` |
| 8 | `sign-artifacts.js setup` | signs the setup exe |
| 9 | `verify-build.js setup` | checks the setup file exists, has the right version and is not too small |

If any stage fails, fix the cause and run the **whole** command again. Do not
resume at a later stage.

## 5. What must be inside `release/win-unpacked` (and the setup)

The packager and `verify-build.js payload` check:

- `DOTr HRIS.exe`
- `resources/app.asar` — its embedded version must equal `package.json`
- `resources/backend/server.js` and `resources/backend/package.json`
- `resources/backend/node_modules/` — **all** backend dependencies
  (`express`, `mysql2`, `passport`, `bcryptjs`, etc.); thousands of files.
  A payload with no `node_modules` is invalid.
- `resources/frontend/dist/index.html` and `assets/`
- `resources/shared/tableIII.json`

Must **not** be in the payload:

- `resources/backend/logs/`
- `resources/backend/certs/`
- `resources/backend/tests/`
- `resources/backend/.env*` (including `.env.example`)

The setup also ships (checked by `verify-build.js pre` and ISCC compile guards):

- `tools/nssm.exe`, `tools/vc_redist.x64.exe`
- `mysql/mysql-8.4.13.1-winx64.msi`, `schema.sql`, `seed.sql`
- `scripts/check-install.ps1`, `check-install.cmd`, `setup-database.ps1`,
  `init-config.ps1`, `install-service.ps1`, `uninstall-service.ps1`,
  `uninstall-database.ps1`, `set-db-settings.ps1`, `set-app-secrets.ps1`, `db-tool.js`
- `certs/dotr-hris-codesign.cer`
- `config/.env.template` (from `.env.bundle`)

## 6. Check the built setup

1. Confirm the file exists:
   `installer/output/DOTr-HRIS-Setup-<version>.exe` (about 270–300 MB).
2. Confirm it is signed (in PowerShell):
   `Get-AuthenticodeSignature "installer\output\DOTr-HRIS-Setup-<version>.exe" | Format-List Status, SignerCertificate`
   Status should be `Valid` with `CN=jjcompany`.
3. Record size and SHA-256:
   `Get-FileHash "installer\output\DOTr-HRIS-Setup-<version>.exe" -Algorithm SHA256`
4. Optional: list setup contents with `innoextract` (check `app\resources\backend\node_modules\express\package.json` is listed).

## 7. After installing (verification)

`C:\ProgramData\HRIS\Logs` must contain **five** log files:

1. `backend.log`
2. `backend-out.log`
3. `backend-err.log`
4. `install-service.log`
5. `install-check.txt` — last line must be `RESULT: PASS ...`

If `install-check.txt` is missing, setup now writes a fallback FAIL report and
shows the warning dialog. The install check script is also guarded at compile
time and setup will not silently skip it.

Also open the app once and confirm the backend answers
`http://localhost:5000/api/health`.

After an in-app update, check `update.log` (app events) and `update-setup.log` (full Inno
Setup log) in `C:\ProgramData\HRIS\Logs`.

## 8. Common failures

| Symptom | Cause | Fix |
| --- | --- | --- |
| `EBUSY` removing `release/win-unpacked` | app, dev server, VS Code or Explorer holds a file | close it and rerun `npm run installer:build` |
| `Payload app.asar version is ...` | old `release/win-unpacked` was packaged | rerun the full command; do not compile `hris.iss` alone |
| `backend dependency "..." is missing` | `backend/node_modules` not installed | `npm install --prefix backend` and rerun |
| `resources/backend/node_modules is missing` | payload incomplete | rerun full build; never copy a partial `release` folder |
| Setup has no `install-check.txt` after install | check script did not run | check `installer/scripts/check-install.ps1` is present; rebuild; read the fallback report |
| App opens but shows no UI/backend | stale or incomplete payload | verify `resources/backend/node_modules` and `app.asar` version |
| ISCC `#error ... missing` | a required installer input is absent | restore the file named in the error |

## 9. Never do this during a rebuild

- Run `ISCC.exe` alone against an old `release/win-unpacked`.
- Delete or skip `backend/node_modules`.
- Reuse a `release`/`release-build` folder from an older version.
- Copy only some files from a temp build folder.
- Commit `release/`, `installer/output/`, `.env.bundle`, `installer/certs/`
  (private key) or `temp logs/`.

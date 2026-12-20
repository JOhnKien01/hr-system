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
  - `installer/tailscale/tailscale-setup-1.106.6-amd64.msi`
  - `installer/config/tailscale-client.json` (optional, untracked — embedded client auth key for a private build; keep device approval on and the key tagged/short-lived; never commit)
  - `tailscale.json` beside the client setup exe (optional, added at install time for client auto-join; never commit)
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
| 7 | `ISCC.exe installer/hris.iss` | compiles the setup → `installer/output/server/DOTr-HRIS-Setup-Server-<version>.exe` |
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
- `tailscale/tailscale-setup-1.106.6-amd64.msi` (server setup ships no Tailscale auth key)
- `scripts/check-install.ps1`, `check-install.cmd`, `setup-database.ps1`,
  `init-config.ps1`, `install-service.ps1`, `uninstall-service.ps1`,
  `uninstall-database.ps1`, `setup-tailscale.ps1`, `uninstall-tailscale.ps1`,
  `set-db-settings.ps1`, `set-app-secrets.ps1`, `db-tool.js`
- `certs/dotr-hris-codesign.cer`
- `config/.env.template` (from `.env.bundle`)

## 6. Check the built setup

1. Confirm the file exists:
   `installer/output/server/DOTr-HRIS-Setup-Server-<version>.exe` (about 400–470 MB with the MySQL and Tailscale MSIs).
2. Confirm it is signed (in PowerShell):
   `Get-AuthenticodeSignature "installer\output\server\DOTr-HRIS-Setup-Server-<version>.exe" | Format-List Status, SignerCertificate`
   Status should be `Valid` with `CN=jjcompany`.
3. Record size and SHA-256:
   `Get-FileHash "installer\output\server\DOTr-HRIS-Setup-Server-<version>.exe" -Algorithm SHA256`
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

## 10. Client setup (DOTr HRIS Client)

The client setup is built separately and is a thin Electron shell: no backend,
no database, no local UI. It finds the server on the LAN/hotspot by UDP broadcast
(port 41234), or asks for the server address at first run. It also bundles the
Tailscale MSI and `scripts/setup-tailscale.ps1` / `uninstall-tailscale.ps1`
(optional Tailscale auto-join: `installer/config/tailscale-client.json` embedded
for a private build, or `tailscale.json` placed next to the setup exe at install
time; turn on tailnet device approval and do not mark the client key
Pre-approved).

- Build: `npm run installer:build:client` (checks both ISS versions, cleans
  `release-client`, packages with `electron-builder.client.json`, verifies the
  payload, signs the client exe and setup, compiles `installer/hris-client.iss`,
  verifies the setup). `npm run installer:client` is an alias.
- Build both: `npm run installer:build:all`.
- Output: `installer/output/client/public/DOTr-HRIS-Client-Setup-<version>.exe` (key-free, about 290 MB with the Tailscale MSI). A private build with embedded Tailscale key (`installer/config/tailscale-client.json` present) goes to `installer/output/client/private/DOTr-HRIS-Client-Setup-<version>-private-keyed.exe`. Never upload the private setup; treat it as private.
- The `hris-client.iss` preprocessor picks the folder and file name from whether `installer/config/tailscale-client.json` exists, and `sign-artifacts.js` / `verify-build.js` use the same rule.
- Private setup rebuilds are only needed for a fresh install with the embedded key or to keep that file at the current app version. An already-installed keyed client updates from the public GitHub client asset; the update keeps the existing Tailscale install and saved server address. Never upload `private/`.
- Images: the client has no local UI, but its splash window needs pictures. The
  build copies the frontend images (`Dotr_logo.png`, `Banner.png`, agency seals,
  `assets/themes/**`) into `resources/client-assets`. The splash uses that folder
  on the client and `resources/frontend/dist` on the server. `verify-build.js
  client-payload` fails if the logo or a theme wallpaper is missing.
- Release assets: upload both `installer/output/server/DOTr-HRIS-Setup-Server-<version>.exe` and
  `installer/output/client/public/DOTr-HRIS-Client-Setup-<version>.exe` to the same GitHub release. The server
  updater picks only the `DOTr-HRIS-Setup-Server-*` asset; the client updater
  picks only `DOTr-HRIS-Client-Setup-*`. Never rename one to the other. Write the
  release message for end users following
  [RELEASE_NOTES_GUIDE.md](RELEASE_NOTES_GUIDE.md).
- Update mode: the client setup understands `/update=1` like the server setup
  (skips questions, closes `DOTr HRIS Client.exe`, keeps `client.json` with the
  saved server address). Logs go to `C:\ProgramData\HRIS Client\Logs`.
- Profile: `electron-builder.client.json` sets `extraMetadata.productName` to
  `DOTr HRIS Client` so the packaged app uses `%APPDATA%\DOTr HRIS Client` for
  `client.json`, `zoom.json` and its single-instance lock instead of sharing
  `hr-system-1` with the server app. `verify-build.js client-payload` enforces
  this. The client needs no `.env`; the server address comes from discovery,
  `client.json` or `HRIS_SERVER_URL`. Google OAuth also needs no client env: the
  server handles it with its bundled Google settings, accepts its own LAN/hotspot
  IPv4 addresses from client windows, and the client auth window relays the
  localhost callback back to the server origin.
- Firewall: the server setup adds inbound rules for TCP 5000 and UDP 41234; the
  client setup adds an inbound UDP 41234 rule so discovery broadcasts arrive.
  Uninstall removes these rules. The server backend already listens on `0.0.0.0`.
- Hotspot: Windows Mobile Hotspot usually uses `192.168.137.1` on the server.
  The server broadcasts its URL on every non-internal IPv4 interface to that
  interface's subnet broadcast address, so hotspot and office LAN clients both
  discover it. If discovery is blocked, the client falls back to the typed
  address prompt (`http://<server-ip>:5000`). A stale saved address is checked
  against `/api/health` at startup; when unreachable the client discovers again
  or asks for a new address.
- The client installer is signed with the same `CN=jjcompany` certificate. The
  client setup does not install the certificate into the machine stores; if
  Windows shows an unknown publisher on a new PC, install the server setup once
  or import `installer/certs-public/dotr-hris-codesign.cer`.

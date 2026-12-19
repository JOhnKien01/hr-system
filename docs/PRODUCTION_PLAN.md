# Production Packaging & Deployment Plan

## Goal
Package the HRIS (React + Express + MySQL) as a Windows desktop application that can run its backend as a background process.

## Proposed Stack
- **Electron** — desktop shell (already present in `desktop/main.js`)
- **MySQL Community MSI** — database installer (bundled or chained)
- **NSSM** — runs the Node backend as a Windows service
- **Inno Setup** — final installer (preferred by project owner)

## High-Level Flow
1. Build frontend (`npm run build --prefix frontend`)
2. Package Electron app (unpacked first for testing)
3. Installer:
   - Copy app files
   - Install MySQL (silent MSI)
   - Create backend service via NSSM (using Electron as Node via `ELECTRON_RUN_AS_NODE=1`)
   - Start service
   - Create shortcuts
4. Uninstaller stops/removes service (optionally preserves DB data)

## Components Needed
- Frontend build output (`frontend/dist`)
- Backend source + dependencies
- Electron runtime
- MySQL 8.x MSI
- NSSM executable
- Inno Setup script
- Environment/config generation (DB credentials, session secret)

## Risks / Open Items
- MySQL silent install requires correct args/response file
- DB data location and upgrade/migration strategy
- Service vs Electron-spawned backend conflict (ensure readiness check first)
- Secret management in installer (avoid hardcoding)
- Testing on clean Windows VM

## Phased Steps
1. **Build & smoke test** — `npm run dev`
2. **Unpacked Electron test** — `npx electron-builder --dir`
3. **Service test** — NSSM manual setup
4. **MySQL integration test** — fresh DB + migrations
5. **Installer test** — Inno on clean VM
6. **Upgrade/uninstall test**

## Local Database Storage & Recovery

### Proposed Locations (Windows)
- **MySQL data dir:** `C:\ProgramData\HRIS\MySQL\Data`
- **Config/env:** `C:\ProgramData\HRIS\config\.env`
- **Backups:** `C:\ProgramData\HRIS\Backups\` (timestamped `.sql` dumps)
- **Logs:** `C:\ProgramData\HRIS\Logs\`

### Rationale
- `ProgramData` is shared, survives reinstalls, and is accessible to the MySQL/NSSM services.
- Keeping data outside the app install dir avoids wiping user data on uninstall/upgrade.

### Recovery Approach
- **Manual backup:** `mysqldump -u root -p hris > backup.sql`
- **Restore:** create DB + `mysql -u root -p hris < backup.sql`
- **Scheduled backups:** Windows Task Scheduler running a batch/PowerShell script daily.
- **Service recovery:** NSSM auto-restart on crash; log stdout/stderr to `Logs\backend.log`.

## Cloud Backup & Sync (Google Drive)

### Recommended Model
- **Local MySQL remains the source of truth** for the running app.
- **Google Drive is backup storage**, not a live database.
- **One-way sync to cloud:** scheduled local dump → upload to Drive.
- **Recovery:** download latest dump from Drive → restore into local MySQL.

### Avoid
- Two-way live DB sync (conflict resolution, partial writes, and ordering issues are high-risk).
- Treating Drive as a real-time database.

### Backup Policy (Decided)
- **Automated:** daily (plus ASAP when connectivity is available).
- **Manual:** admin-only "Backup now" and "Restore from cloud".
- **Server-side only:** automated backups run once on the server/host, not per user (avoids duplicates).
- **Retention/cleanup:** keep last N backups (e.g., 7 daily + 4 weekly) and delete older files automatically.
- **Encryption (Decided):** AES-256-GCM. Key from `BACKUP_ENCRYPTION_KEY` (32-byte, base64) in `ProgramData/HRIS/config/.env`. Flow: `mysqldump` → gzip → encrypt → `.sql.gz.enc`. Store IV, auth tag, timestamp, checksum in a manifest `.json`.
- **Key rotation:** keep key stable; re-encrypt old backups only if key changes.

### Cloud Restore UI (Planned)
- Admin-only "Restore from cloud" action.
- List cloud backups with: ID, created date, size, checksum, source machine.
- Confirmation dialog with warning (replaces local data).
- Progress + success/failure feedback; write a restore log entry.
- Keep local rolling backup before restore.

### Unique IDs / Duplicate Prevention
- Backup IDs are snapshot identifiers, not database keys.
- Duplicate data prevention relies on DB constraints (primary keys, unique indexes) and migrations.
- Restore should target a fresh/renamed DB or run in maintenance mode to avoid partial overwrites.

### Google Drive Integration Notes
- Reuse existing Google OAuth client ID/secret, but add scope `https://www.googleapis.com/auth/drive.file` and `access_type=offline` to get a refresh token.
- Store refresh token securely (DB or encrypted local config), never in frontend.
- Upload only encrypted artifacts to a dedicated Drive folder.
- Retention cleanup runs after successful upload.

### Implementation Notes
- Use a service account or OAuth with restricted scope (`drive.file` or a dedicated app folder).
- Store only backup artifacts (`.sql`/`.sql.gz`) and a small manifest (timestamp, version, checksum).
- Keep a local rolling backup even when cloud sync is enabled.
- Admin-only controls for manual backup/restore; automated jobs run server-side.

## Backup & Recovery (Pending)
- Define database backup strategy (scheduled dumps, retention, storage location).
- Define restore procedure and test it on a clean machine.
- Decide whether installer preserves or wipes DB data on uninstall/upgrade.
- Document recovery steps for service failure (NSSM restart, log location).

## Client Mode (thin Electron client)

When the admin desktop runs the full stack, a second desktop can run the same
Electron build as a **client** that talks to the admin's backend over the
hotspot/LAN instead of spawning its own:

- **Auto-discovery (default):** the admin Electron app broadcasts its URL over
  UDP (port 41234) on the local network every 2s. The client app listens for
  up to 8s on startup and connects automatically — no IP or env var needed.
  This handles the case where the admin's hotspot IP varies.
- **Manual override:** set `HRIS_SERVER_URL=http://<admin-ip>:5000` (or the
  bare `IP:port`, normalized to `http://`) before launching the client Electron
  app to skip discovery and use that URL.
- In client mode the Electron app skips backend spawn, loads the UI from the
  resolved server origin, and uses `<origin>/api` as its API base (see
  `frontend/src/api/apiBase.js` and `desktop/preload.js`).
- The admin's backend must serve the built frontend (`frontend/dist`) so the
  client's API calls are same-origin-ish; alternatively the client uses its
  bundled dist and points at the remote backend.
- Google OAuth from client PCs: the backend accepts the server's own LAN/hotspot
  IPv4 addresses as redirect origins and uses the registered localhost callback
  for Google; the client's auth window relays that loopback callback to the server
  origin (e.g. `192.168.137.1:5000`). The client setup carries no Google env — the
  server's bundled `.env` owns the OAuth credentials.

## Status
Electron shell and the `npm run dev` flow exist (`desktop/main.js`), but no packaged build, service install or installer script is committed — packaging phases are not started. Backups ARE implemented (encrypted local files + one Drive folder, admin-only); restore is not. See `TASK_TRACKER.md` B-014 (restore) before packaging.
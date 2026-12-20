# System Requirements — DOTr HRIS

This document lists what the installed DOTr HRIS needs. It covers the **Windows server PC** and the **Windows client PCs**.

"Required" means the installer or the app enforces it. "Recommended" means it is not enforced, but it is the practical baseline.

Source of the hard limits: `installer/hris.iss`, `installer/hris-client.iss`, `package.json`, `installer/scripts/setup-database.ps1`.

## 1. Operating system (required)

| Item | Requirement |
| --- | --- |
| OS | **Windows 10 version 1809 (build 10.0.17763) or newer**, Windows 11, or Windows Server 2019 or later |
| Architecture | **64-bit (x64) only** |
| Privileges | **Administrator rights** during setup (both server and client) |

Notes:
- Both setups set `MinVersion=10.0.17763`, so they stop on older Windows versions.
- **Not supported:** Windows 7, Windows 8, Windows 8.1, 32-bit Windows, Linux, macOS.
- Why 1809: MySQL 8.4 and the bundled Electron runtime both require it.

## 2. Hardware (recommended)

The installer does not check CPU, RAM or disk size. Use these values as a guide.

| | Server PC | Client PC |
| --- | --- | --- |
| CPU | 64-bit dual-core or better | 64-bit dual-core or better |
| RAM | 8 GB recommended (4 GB minimum) | 4 GB recommended |
| Free disk | 3 GB or more (app, MySQL, data, backups, logs) | 1 GB or more |
| Display | — | 1366 × 768 or better |

Disk grows over time with employee records, backups and logs. Leave extra space for that.

## 3. What the setups include (no extra install needed)

The server setup bundles and installs:

- The HRIS backend and UI (Electron 45 runtime, which includes Node.js — no separate Node.js install is needed).
- **MySQL Server 8.4.13.1** (MSI), installed as a Windows service when no MySQL server is present.
- **Microsoft Visual C++ 2015–2022 x64 runtime** (`vc_redist.x64.exe`), needed by MySQL 8.4.
- **Tailscale 1.106.6** (optional for LAN use; the server operator signs in once from the tray icon).
- Windows service `HRIS-Backend` (NSSM, auto-start) and a firewall rule for TCP 5000 and UDP 41234.

The client setup bundles:

- The HRIS client shell (Electron 45; no backend and no local database).
- **Tailscale 1.106.6** (optional).
- A firewall rule for UDP 41234 (server discovery).

Typical setup file sizes (version 1.6.16): server about 433 MB, client about 271 MB.

## 4. Network and ports

| Item | Requirement |
| --- | --- |
| Connection | Server PC and client PCs on the same **LAN or hotspot**, or on the same **Tailscale** tailnet |
| Server inbound | **TCP 5000** (HRIS UI, API and WebSocket `/ws`); **UDP 41234** (server discovery broadcast) |
| Client inbound | **UDP 41234** (to hear the server discovery broadcast) |
| MySQL | **TCP 3306** on the server PC, local only (`127.0.0.1`) — the database is not exposed to the network |
| Outbound (internet) | **SMTP** (default port 465) for email; **HTTPS 443** for Tailscale and for optional Google sign-in / Google Drive backup |

- The server setup adds the inbound Windows Firewall rules for TCP 5000 and UDP 41234. The client setup adds the UDP 41234 rule.
- The server MySQL port can be changed during server setup if 3306 is in use.
- The server PC must be **on and awake** while client PCs use the app. Sleep or hibernate pauses the services; the app works again after wake. A full shutdown or restart starts the services again automatically at boot.
- A monitor turned off or a locked Windows screen does not stop the services.

## 5. Accounts and online services (by feature)

| Feature | What it needs |
| --- | --- |
| Sign-in and account creation | Nothing extra on the server PC. The first account on a fresh install becomes administrator without email. Later accounts need **working SMTP settings** in the server config for the email verification PIN (or an admin approves Google-created accounts). |
| Email notifications (birthdays, contract end, suspension end, retirement) | A working SMTP account (e.g. Gmail app password) in the server `.env`. |
| Password reset / change-password code | The same SMTP account (the code is emailed). |
| Google sign-in (optional) | Internet access and a Google OAuth client ID and secret configured in the server `.env`. |
| Google Drive cloud backup (optional) | Internet access and a linked Google account. |
| Remote access through Tailscale (optional) | A Tailscale account and a signed-in Tailscale client on the server PC (and on each client PC, or a private keyed client setup). |
| LAN or hotspot only | No internet is needed for the HRIS itself. |

## 6. Development only (not needed for installed setups)

See [README.md](../README.md): Node.js 20+, npm, MySQL 8, and the project dependencies. The released setups do not need these installed separately.

## 7. Quick checklist

**Server PC**
- Windows 10 1809+ / 11 / Server 2019+, 64-bit
- Administrator during install
- 8 GB RAM, 3 GB free disk (recommended)
- Stays on while clients use the app
- TCP 5000 and UDP 41234 allowed inbound (added by setup)
- SMTP settings if email verification, password codes or reminder emails are used

**Client PC**
- Windows 10 1809+ / 11, 64-bit
- Administrator during install
- 4 GB RAM, 1 GB free disk (recommended)
- Network reach to the server PC (same LAN/hotspot or Tailscale)

See also: [BUILD_GUIDE.md](BUILD_GUIDE.md), [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md), [TAILSCALE_GUIDE.md](TAILSCALE_GUIDE.md).

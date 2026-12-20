# Network access plan — stop any browser on the LAN from opening the app

> Status: **planned, nothing built.** Started 2026-12-20.
> Related: [SECURITY_RULES.md](SECURITY_RULES.md), [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md),
> [TAILSCALE_GUIDE.md](TAILSCALE_GUIDE.md), [ENVIRONMENT_GUIDE.md](ENVIRONMENT_GUIDE.md).

## The problem

Anyone who knows the server IP and port can open the HRIS login page in a browser. The desktop
EXE is only a convenience (install, update, tray). It is not a lock.

Why it is open today:

1. `backend/server.js` listens on `0.0.0.0`, so the port answers on every network card.
2. `backend/app.js` serves the built frontend to every client (`express.static` + SPA fallback).
3. `installer/hris.iss` adds firewall rules for TCP 5000 and UDP 41234 with `profile=any` and no
   remote-address scope.
4. No code checks that the client is the desktop app. There is no client-type check anywhere.

So the login page is reachable from any host that can route to the server.

## Options (decide one before any code work)

| Option | What it does | Cost | Blocks a browser? |
| --- | --- | --- | --- |
| A. Firewall scope | Limit the rules to named LAN or Tailscale ranges | Low, installer + docs only | No, but fewer hosts get in |
| B. No port forward + `CORS_ORIGINS` | Keep the server off the internet; lock origins | Low | No |
| C-lite. Tailscale ACL | Only tailnet devices reach port 5000; identity is the device | Medium, needs every client on the Tailnet | Yes, for non-tailnet hosts |
| C. Client certificates (mTLS) | Client must present a certificate to connect | High, see below | Yes, mostly |

**Decision needed:** can every client join the Tailnet? If yes, do C-lite. Do C only if there is a
hard "no browser at all" rule and clients cannot all use Tailscale.

## Todo plan — Option C (client certificates / mTLS)

Order matters: HTTPS has to work before any certificate check is added.

- [ ] **1. HTTPS on the backend.**
  - [ ] Add `HTTPS_KEY_PATH` / `HTTPS_CERT_PATH` (and optional CA path) to the env handling.
  - [ ] `backend/server.js`: use `https.createServer` when both paths are set, else keep `http`.
  - [ ] Server certificate SAN must cover: LAN IP, Tailscale IP (100.x), and the machine name.
  - [ ] Move the app to `https:` in config: `SESSION_COOKIE_SECURE=1`, `APP_BASE_URL`,
        Google OAuth redirect URIs, `CORS_ORIGINS`.
  - [ ] Check `frontend/src/api/apiBase.js` — already switches to `wss:` on `https:`; no change
        expected.

- [ ] **2. Client certificate check on the server.**
  - [ ] `requestCert: true`, `rejectUnauthorized: false` (do not fail the handshake).
  - [ ] Middleware: read the peer certificate fingerprint and compare it with an allow-list kept
        outside the repo (for example `C:\ProgramData\HRIS\config\client-certs.json`).
  - [ ] Exempt `/api/health` so install checks and the tray probe still work.
  - [ ] Reply `403 { error }` for a missing or unknown certificate, and log the rejection.

- [ ] **3. Desktop app presents a certificate.**
  - [ ] Bundle the client certificate and key in the app, add them to `extraResources`.
  - [ ] `desktop/main.js`: handle `app.on('select-client-certificate', ...)` and return the
        bundled certificate for the HRIS host only.
  - [ ] Known limit: files inside `app.asar` can be unpacked, so a shared certificate is a casual
        barrier, not a real identity. Per-device certificates need step 4.

- [ ] **4. Per-device enrollment (only if a shared certificate is not enough).**
  - [ ] Enrollment endpoint that issues one certificate per install, tied to a device id.
  - [ ] Store issued certificates in the allow-list; add a revoke action for admins.
  - [ ] Installer and updater scripts write the issued certificate to `C:\ProgramData\HRIS`.

- [ ] **5. Fix the code that assumes `http://`.**
  - [ ] `installer/scripts/check-install.ps1` (health probes, ~lines 319 and 825).
  - [ ] `installer/scripts/install-service.ps1` (health probe, ~line 518).
  - [ ] `desktop/main.js` health fetches (~lines 637 and 1331) and the main window URL.

- [ ] **6. Development and test story.**
  - [ ] Dev backend keeps plain HTTP by default; HTTPS is opt-in through the env paths.
  - [ ] Document how to test with a self-signed certificate in
        [ENVIRONMENT_GUIDE.md](ENVIRONMENT_GUIDE.md).

## Costs to accept before starting

- Every client has to be reinstalled or updated to get the certificate.
- Local development gets harder; HTTPS becomes a second path to keep working.
- Certificate renewal becomes an operations task.
- A shared certificate from the app bundle can be extracted.

## Recommended order

1. Finish first-run setup before the port is reachable (see SECURITY_RULES.md — whoever registers
   first on a fresh install owns it).
2. Scope the firewall rules (Option A) — small win, low risk.
3. C-lite (Tailscale ACL) if all clients can join the Tailnet.
4. Full Option C only if steps 1–3 do not meet the requirement.

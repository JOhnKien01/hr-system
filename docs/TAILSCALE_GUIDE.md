# Tailscale Connection Guide (planned)

> **Status:** Server and client setups both bundle and install Tailscale (see § 4.2). Self-registration now requires administrator approval (`pending_approval`), so a device on the tailnet cannot get an account by registering alone. The connect prompt wording now mentions the Tailscale address. Google sign-in over Tailscale and the reset-link check are still open (§ 4 items 7–8, § 7).
> **Rule:** Add Tailscale as a private network path, but **keep the hotspot/LAN UDP broadcast and client discovery as a fallback**.
> Related: [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md), [PRODUCTION_PLAN.md](PRODUCTION_PLAN.md) § Client Mode, [ENVIRONMENT_GUIDE.md](ENVIRONMENT_GUIDE.md).

## 1. Why keep the fallback

Tailscale gives the server a stable private address (`100.x.y.z`) and a MagicDNS name, so clients do not need a hotspot or the same Wi-Fi. But UDP broadcast does not cross Tailscale. If the app used Tailscale only, a client could not connect when Tailscale is off, not installed, logged out, or blocked by the tailnet.

So the current hotspot/LAN discovery stays in place. Tailscale becomes another (better) way to give the client a server address. The client still falls back to discovery and manual entry when the saved address does not answer.

Do not remove the fallback during the Tailscale work. Removal is a separate decision later (see § 6).

## 2. How the client connects now

The client tries these steps in this order (`desktop/main.js` `runStartupAttempt`):

1. **Saved server address** — `HRIS_SERVER_URL` env var or the saved `serverUrl` in the client's `client.json`. It checks `GET /api/health` (4 s timeout). If it answers, the client loads the UI from that URL.
2. **UDP auto-discovery** — if the saved address is missing or does not answer, the client listens up to 8 s on UDP `41234` for the server's broadcast. A working broadcast URL is saved to `client.json`. The server broadcasts its URL every 2 s on every IPv4 interface to that subnet's broadcast address.
3. **Manual address prompt** — if no broadcast arrives, the client asks for the server address (`desktop/connect.html`), normalizes it to `http://`, and saves it.

After step 1 fails, the saved URL is cleared (unless it came from `HRIS_SERVER_URL`), so step 2 can run. This is the behavior that makes the fallback work.

**Tailscale fits in step 1.** The admin enters the server's Tailscale address once (for example `http://100.101.102.103:5000` or `http://hris-server.tailxxxx.ts.net:5000`). The client saves it and checks it first on every launch. If Tailscale is down, the health check fails and the client moves on to UDP discovery and then manual entry.

## 3. What must stay (fallback — do not remove)

Keep all of these while adding Tailscale:

- `desktop/main.js`
  - `DISCOVERY_PORT = 41234`, `DISCOVERY_INTERVAL_MS = 2000`, `DISCOVERY_TIMEOUT_MS = 8000`
  - `getLocalIPv4Entries()`, `startDiscoveryBroadcast()`, `stopDiscoveryBroadcast()`, `discoverServer()`
  - The server starts the broadcast on startup (`startDiscoveryBroadcast(BACKEND_PORT)`)
  - The saved-address health check, clearing a dead saved address, discovery, and `promptForServerUrl()`
  - `normalizeServerUrl()` (already accepts an IP, a hostname, or a full `http(s)://` URL)
- `installer/hris.iss`
  - Server firewall rule for TCP `5000` (`profile=any` — also covers the Tailscale adapter)
  - Server firewall rule for UDP `41234`
  - Both rules removed on uninstall
- `installer/hris-client.iss`
  - Client firewall rule for UDP `41234`, removed on uninstall
- `installer/verify-build.js`
  - The check that the client setup adds the discovery firewall rule
- `desktop/connect.html`
  - The manual address prompt and its saved value

The order must stay: **saved address → health check → UDP discovery → manual prompt**. Do not run discovery before checking the saved Tailscale address, or a Tailscale user will wait 8 s on every launch.

## 4. What to add for Tailscale

No backend rewrite is needed for the basic path. The server already listens on `0.0.0.0` and the client loads the UI and API from the saved origin.

1. **Install Tailscale on the server PC and every client PC.** Sign in to the same tailnet.
2. **Give the server a stable name.** The Tailscale IP (`100.x.y.z`) or the MagicDNS name is stable. Use one of these as the client's server address.
3. **Allow the connection in the tailnet.**
   - Tailscale ACL: let client devices reach the server on TCP `5000`.
   - Windows Firewall: the existing TCP `5000` rule uses `profile=any`, so it should already allow the Tailscale interface. Test it before relying on it.
4. **Allow the server port on the Tailscale side only if needed.** Do not open the server to the public internet. Tailscale is the private network.
5. **Update the connect prompt wording** (`desktop/connect.html`) to mention both choices, for example: "Enter the server address, such as its Tailscale IP or device name, or its LAN IP. Example: http://100.101.102.103:5000".
6. **Optional:** set `HRIS_SERVER_URL=http://<tailscale-ip-or-name>:5000` on a client build to skip discovery.
7. **Google sign-in (check before rollout).**
   - `backend/utils/googleOAuth.js` builds allowed redirect hosts from `localhost` and the server's own IPv4 interfaces. A MagicDNS name (for example `hris-server.tailxxxx.ts.net`) is not included automatically.
   - Add the tailnet hostname to `GOOGLE_REDIRECT_URIS` or `APP_BASE_URL` in the server `.env`, or use `tailscale serve` for HTTPS and enter the `https://...ts.net` address.
   - Test Google sign-in from a client on another network before announcing Tailscale as supported.
8. **Server-built links (check before rollout).**
   - `backend/utils/lanAddress.js` skips interfaces named `tailscale` (`VIRTUAL_INTERFACE`), so a password-reset link will pick a Wi-Fi/Ethernet address instead of the Tailscale address. If those links must open over Tailscale, handle that separately. Do not remove the LAN address logic.

## 4.1 Windows setup plan (do this before changing code)

Tailscale is installed on the server PC and on each client PC. The server setup now bundles and installs Tailscale automatically (§ 4.2). All devices join one private network (tailnet). No router port forwarding and no public internet exposure.

### What to download

| File | Use it for | Notes |
| --- | --- | --- |
| Windows installer `.exe` from `tailscale.com/download/windows` | Normal manual install on the server PC and client PCs | Same file works on 32-bit and 64-bit Windows and ARM64. Installs the tray app. |
| Windows installer `.msi` from `pkgs.tailscale.com/stable/#windows` | Silent or scripted install on many client PCs | Same Tailscale client, different installer format. Pick the package for the PC's CPU architecture. Silent install: `msiexec /i tailscale.msi /qn`. |

`winget install --id tailscale.tailscale` is another option where winget is available. Requirement: Windows 10 or later, or Windows Server 2016 or later.

### Step 1 — account and plan

1. Create one tailnet (Tailscale account) owned by DOTr, not a personal account. Choose the sign-in method (Microsoft, Google, GitHub, or email) and keep the credentials with DOTr IT.
2. Check the plan: the Personal plan is free for a few users but is not intended for business use. A government office likely needs a paid plan. Confirm before rollout.
3. Decide who signs in on client PCs: one shared DOTr Tailscale user for all client PCs, or one user per staff member. This affects the plan cost.

### Step 2 — server PC

1. Run the server setup. It installs Tailscale silently and sets **Unattended Mode** on with the Tailscale system policy (`HKLM\SOFTWARE\Policies\Tailscale`, value `UnattendedMode` = `always`), and the Tailscale service starts at boot. The server setup ships **no** auth key.
2. Sign in once, by hand: Tailscale tray icon → **Sign in**, with the DOTr tailnet account. With device approval on, approve the server once in the Tailscale admin console (Machines). After that, no Windows user needs to stay signed in; a locked or rebooted PC stays on the tailnet. The admin can still verify with `tailscale status`.
3. In the Tailscale admin console → Machines → server PC → **Disable key expiry**. Keys expire after 180 days by default, and the server would then drop off the tailnet.
4. Read the server address: `tailscale ip -4` gives `100.x.y.z`. The device name is the MagicDNS name.
5. Confirm the existing HRIS firewall rule for TCP `5000` (`profile=any`) also allows the Tailscale adapter. Do not open port `5000` on the router.

### Step 3 — each client PC

1. Install Tailscale and sign in to the same tailnet. Use the `.msi` only when installing silently to many PCs.
2. On shared PCs, turn on **Run unattended** too, so Tailscale stays connected after sign-out or reboot.
3. Give the HRIS client the server address once: `http://100.x.y.z:5000` (or `http://<device-name>.<tailnet>.ts.net:5000`). Enter it in the connect prompt, or set `HRIS_SERVER_URL`.
4. Keep the UDP discovery and manual prompt as the fallback. Do not remove them.

### Step 4 — tailnet access rule

For the first test, the default access policy lets all devices in the tailnet talk to each other. Later, restrict it so client devices can reach only the server on TCP `5000`.

### Step 5 — test (no code changes needed)

| Test | Expected result |
| --- | --- |
| From a client on mobile data (not the server's Wi-Fi/hotspot): open `http://100.x.y.z:5000/api/health` | `{"ok":true}` |
| HRIS client connects using the Tailscale address | Login, live updates, and exports work |
| Reboot the server, do not sign in to Windows, then check health from a client | Still `{"ok":true}` (Run unattended on, key expiry off) |
| Turn Tailscale off on a client on the same LAN/hotspot as the server | HRIS client still connects through UDP discovery (fallback) |

## 4.2 Server installer bundling (implemented)

The server setup installs Tailscale like it installs MySQL, so the operator does not install Tailscale by hand.

- **Payload:** `installer/tailscale/tailscale-setup-1.106.6-amd64.msi` (gitignored; the ISCC compile guard and `verify-build.js pre` fail if it is missing). Setup copies it to `{app}\tailscale`.
- **Step:** `setup-tailscale.ps1` runs from `CurStepChanged` after the backend service step (status: `Setting up the Tailscale private network...`, 600 s timeout).
    - If Tailscale is already on the PC (program, service or uninstall entry), setup leaves its sign-in and profile unchanged and writes no ownership marker. Uninstall then keeps it. It still sets automatic service startup and the Unattended Mode policy for the server. 
  - Otherwise it runs `msiexec /i <msi> /qn /norestart` with the same 1618 (installer busy) retry as MySQL, waits for `C:\Program Files\Tailscale\tailscale.exe`, and writes `C:\ProgramData\HRIS\config\tailscale-installed-by-hris.json` (marker + MSI product code).
  - Log: `C:\ProgramData\HRIS\config\setup-tailscale.log`; MSI log: `C:\ProgramData\HRIS\config\tailscale-install.log`.
  - **Manual sign-in only (no server auth key):** the server setup ships no auth key, so no automated login and no key travels in the server setup exe. The operator signs in once from the Tailscale tray icon (or runs `tailscale up`).
  - **Background mode:** `setup-tailscale.ps1` ensures the Tailscale service is `Automatic` and running, and with `-ForceUnattended` (server setup) writes the Tailscale system policy `HKLM\SOFTWARE\Policies\Tailscale` value `UnattendedMode` = `always` (string), then reloads the policy. That keeps Tailscale connected after Windows sign-out, reboot, or with the screen locked, with no user logged in. It also sets Unattended Mode directly when Tailscale is already signed in.
  - Tailscale is optional: a failure is logged and exits 0, so the HRIS install still finishes and the LAN/hotspot fallback works. `check-install.ps1` reports the bundled MSI and the tailnet state as PASS/WARN lines (`Tailscale is connected (address 100.x.y.z)` or a warning when not signed in).
- **Uninstall:** `uninstall-tailscale.ps1` runs from `[UninstallRun]`. It removes Tailscale (by the recorded product code, fallback: MSI uninstall entries named `Tailscale*`) only when `tailscale-installed-by-hris.json` exists. Log: `C:\ProgramData\HRIS\Logs\uninstall-tailscale.log`.

### Client setup (`installer/hris-client.iss`)

The client setup bundles the same Tailscale MSI and both scripts. Its `CurStepChanged` runs `setup-tailscale.ps1` with `-ConfigDir {commonappdata}\HRIS Client\config` and `-LogsDir {commonappdata}\HRIS Client\Logs`, so the client marker and log stay under the Client folder. A Tailscale that is already installed (for example by the server setup on the same PC) is left untouched.

- **Auth key is optional, two ways; the copy under `{app}\config` is deleted by `setup-tailscale.ps1` after a join:**
  - **Embedded (private build, one exe):** untracked, gitignored `installer/config/tailscale-client.json` (`authKey`, optional `hostname`) ships as `{app}\config\tailscale.json` when the file exists. Send that exe privately (chat, email, private Drive link).
  - **Sidecar file (public exe):** a `tailscale.json` placed next to `installer/output/client/public/DOTr-HRIS-Client-Setup-<version>.exe` is copied by `StageTailscaleConfig` into `{app}\config\tailscale.json` at install time. The exe stays key-free.
- 🔴 **Turn on Tailscale device approval and do not mark the client key "Pre-approved".** With device approval on, a new client device shows **Needs approval** in the Tailscale admin console (Machines) and cannot send or receive tailnet traffic until an admin approves it. A leaked client key can then only create a pending device that the admin rejects. Use a tagged, reusable key with a short expiry and revoke it after rollout. The server is signed in by hand; with device approval on, approve the server device once in Machines.
- **Client finds the server over the tailnet:** at startup the client runs `tailscale status --json` (when Tailscale is installed), probes online tailnet peers on `http://<100.x.x.x>:<PORT>/api/health`, and uses the first HRIS server that answers. This runs together with the LAN UDP discovery; if neither finds a server, the manual prompt opens. A device waiting for approval has no tailnet traffic, so its probe fails and startup falls back to LAN discovery/prompt. After the admin approves the device, restart the app (or connect with the address).
- Without any key, setup installs Tailscale and leaves it signed out (tray sign-in or LAN fallback).
- **Keyed client install (`tailscale.json` present): no Tailscale sign-in window.** The MSI runs with `TS_NOLAUNCH=1 TS_WINUI=0 TS_ONBOARDING_FLOW=hide`, and `setup-tailscale.ps1` writes `HKLM\SOFTWARE\Policies\Tailscale`: `HideWindowedUI` = `1` (DWORD), `OnboardingFlow` = `hide`, and after the join `Tailnet` = `required:<tailnet ID>` (`tailscale status --json` `CurrentTailnet.StableID`), then runs `tailscale syspolicy reload`. Users keep the classic tray icon for status and cannot open the new windowed UI to sign in with a different account. System policies require a Tailscale Standard/Premium/Enterprise plan; on a free plan the MSI properties still suppress the launch/windowed UI, but the registry policies are ignored. `uninstall-tailscale.ps1` removes these values (`HideWindowedUI`, `OnboardingFlow`, `Tailnet`, `UnattendedMode`) only when it uninstalls a Tailscale that the setup installed.
- The client still keeps the saved address → health check → UDP discovery → manual prompt order. The connect prompt (`desktop/connect.html`) now shows a Tailscale address as the example.

## 5. Expected behavior after Tailscale is added

| Situation | What the client does |
| --- | --- |
| Tailscale is up and the saved address is the Tailscale address | Health check passes → connects directly. No discovery wait. |
| No saved address yet (new remote client), Tailscale is up and device is approved | Tailscale discovery finds the server by probing online tailnet peers → connects and saves it. |
| Tailscale is off or unreachable, server is on the same LAN/hotspot | Saved address health check fails → UDP discovery finds the LAN/hotspot URL → connects and saves it. |
| Tailscale device still waits for admin approval | Tailscale probes fail (no tailnet traffic yet) → UDP discovery → manual prompt; restart the app after approval. |
| Tailscale and LAN/hotspot both unavailable | Discovery times out → manual prompt asks for an address. |
| Admin changes the server's address | Client health check fails → discovery or prompt picks up the new address. |

### Checking the path in the client (Settings → About → Server connection)

In a client install, **Settings → About** shows a **Server connection** section: the path in use (Tailscale private network, same network/LAN router, server hotspot when the server is this PC's default gateway, or another route), the local interface/address, the address source (env, saved address, LAN discovery, Tailscale discovery, entered by hand) and the server address. **Test connection** checks the current address (`/api/health`), LAN UDP broadcast (41234) and Tailscale (`tailscale status --json` + tailnet `/api/health` probes) side by side without switching or disabling any path — so Tailscale can be verified while the client is still connected over LAN/hotspot. If the current address answers but no LAN broadcast arrives, the section notes AP isolation or a stopped broadcast. The startup splash also names the method that found the server.

## 6. When the fallback may be removed later

Remove UDP broadcast and discovery **only after an explicit product decision** that hotspot and same-LAN access are no longer supported, and after Tailscale has been tested on real client PCs on different networks.

If that happens, remove only:

- UDP broadcast/listener and constants in `desktop/main.js`
- UDP `41234` firewall rules in `installer/hris.iss` and `installer/hris-client.iss` (and their uninstall lines)
- The discovery firewall-rule check in `installer/verify-build.js`

Keep: the manual address prompt, saved `client.json`, `HRIS_SERVER_URL`, the `/api/health` check, the TCP `5000` firewall rule, and default port `5000`.

## 7. Testing checklist (before calling Tailscale done)

- [ ] Client setup with `tailscale.json` next to the exe (or `installer/config/tailscale-client.json` for a private build) joins the tailnet with no sign-in step, then shows **Needs approval** in the admin console.
- [ ] After the admin approves the client device, a client with no saved address finds the server over the tailnet and connects with no typed address.
- [ ] Server and client on the same tailnet connect with the Tailscale IP.
- [ ] Server and client connect with the MagicDNS name.
- [ ] Client on a different network (not the server's Wi-Fi/hotspot) connects over Tailscale.
- [ ] With Tailscale disconnected and the server on the same LAN/hotspot, the client still connects by UDP discovery (fallback works).
- [ ] With neither path available, the manual prompt opens and a saved address connects after Tailscale is restored.
- [ ] Settings → About → Server connection reports the expected path (Tailscale vs LAN/hotspot) and **Test connection** shows Tailscale reachable while connected over LAN (and vice versa).
- [ ] Login, WebSocket live updates, file exports and PDFs work over the Tailscale address.
- [ ] Google sign-in works from a client over the Tailscale address (after the redirect host is set).
- [ ] Password-reset link behavior over Tailscale is checked and accepted.

## 8. File reference

| File | Role with Tailscale |
| --- | --- |
| `desktop/main.js` | Saved address health check, UDP server broadcast, client LAN + Tailscale discovery (`discoverAnyServer`), manual prompt |
| `desktop/connect.html` | Manual address prompt (wording update) |
| `installer/hris.iss` | Server firewall rules (TCP 5000, UDP 41234); Tailscale MSI payload, setup step, uninstall step |
| `installer/tailscale/tailscale-setup-1.106.6-amd64.msi` | Tailscale MSI payload (gitignored) |
| `installer/scripts/setup-tailscale.ps1` | Installs Tailscale silently, sets service auto-start and Unattended Mode (server: locks the `UnattendedMode` policy), joins with a client auth key when present |
| `installer/scripts/uninstall-tailscale.ps1` | Removes Tailscale only when the HRIS setup installed it |
| `installer/config/tailscale-client.json` | Optional untracked client auth key + hostname, embedded in a private build (never commit) |
| `tailscale.json` beside the client setup exe | Optional client auth key + hostname, read at install time (keep private) |
| `installer/hris-client.iss` | Client Tailscale MSI payload, setup step, uninstall step |
| `installer/hris-client.iss` | Client discovery firewall rule (UDP 41234) |
| `installer/verify-build.js` | Checks the client discovery firewall rule exists |
| `frontend/src/api/apiBase.js` | Builds the API and WebSocket URLs from the resolved server origin |
| `backend/server.js` | Listens on `0.0.0.0:<PORT>` |
| `backend/utils/googleOAuth.js` | Allowed Google redirect hosts (add the Tailscale hostname there via env) |
| `backend/utils/lanAddress.js` | Detects LAN address for server-built links; currently skips Tailscale adapters |

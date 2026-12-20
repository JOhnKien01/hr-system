# Tailscale Connection Guide (planned)

> **Status:** Plan only. Tailscale is not implemented in the app yet. No code was changed.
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

## 5. Expected behavior after Tailscale is added

| Situation | What the client does |
| --- | --- |
| Tailscale is up and the saved address is the Tailscale address | Health check passes → connects directly. No discovery wait. |
| Tailscale is off or unreachable, server is on the same LAN/hotspot | Saved address health check fails → UDP discovery finds the LAN/hotspot URL → connects and saves it. |
| Tailscale and LAN/hotspot both unavailable | Discovery times out → manual prompt asks for an address. |
| Admin changes the server's address | Client health check fails → discovery or prompt picks up the new address. |

## 6. When the fallback may be removed later

Remove UDP broadcast and discovery **only after an explicit product decision** that hotspot and same-LAN access are no longer supported, and after Tailscale has been tested on real client PCs on different networks.

If that happens, remove only:

- UDP broadcast/listener and constants in `desktop/main.js`
- UDP `41234` firewall rules in `installer/hris.iss` and `installer/hris-client.iss` (and their uninstall lines)
- The discovery firewall-rule check in `installer/verify-build.js`

Keep: the manual address prompt, saved `client.json`, `HRIS_SERVER_URL`, the `/api/health` check, the TCP `5000` firewall rule, and default port `5000`.

## 7. Testing checklist (before calling Tailscale done)

- [ ] Server and client on the same tailnet connect with the Tailscale IP.
- [ ] Server and client connect with the MagicDNS name.
- [ ] Client on a different network (not the server's Wi-Fi/hotspot) connects over Tailscale.
- [ ] With Tailscale disconnected and the server on the same LAN/hotspot, the client still connects by UDP discovery (fallback works).
- [ ] With neither path available, the manual prompt opens and a saved address connects after Tailscale is restored.
- [ ] Login, WebSocket live updates, file exports and PDFs work over the Tailscale address.
- [ ] Google sign-in works from a client over the Tailscale address (after the redirect host is set).
- [ ] Password-reset link behavior over Tailscale is checked and accepted.

## 8. File reference

| File | Role with Tailscale |
| --- | --- |
| `desktop/main.js` | Saved address health check, UDP server broadcast, client discovery, manual prompt |
| `desktop/connect.html` | Manual address prompt (wording update) |
| `installer/hris.iss` | Server firewall rules (TCP 5000, UDP 41234) |
| `installer/hris-client.iss` | Client discovery firewall rule (UDP 41234) |
| `installer/verify-build.js` | Checks the client discovery firewall rule exists |
| `frontend/src/api/apiBase.js` | Builds the API and WebSocket URLs from the resolved server origin |
| `backend/server.js` | Listens on `0.0.0.0:<PORT>` |
| `backend/utils/googleOAuth.js` | Allowed Google redirect hosts (add the Tailscale hostname there via env) |
| `backend/utils/lanAddress.js` | Detects LAN address for server-built links; currently skips Tailscale adapters |

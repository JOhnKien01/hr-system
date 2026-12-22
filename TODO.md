# TODO — Tailscale client rollout and 1.6.15 follow-ups

> Replaced 2026-12-20. The previous TODO (live permission updates) is in git and `docs/CHANGELOG.md`.
> Related: [docs/TAILSCALE_GUIDE.md](docs/TAILSCALE_GUIDE.md), [docs/BUILD_GUIDE.md](docs/BUILD_GUIDE.md),
> [docs/PROJECT_KNOWLEDGE.md](docs/PROJECT_KNOWLEDGE.md), [docs/CURRENT_STATE.md](docs/CURRENT_STATE.md).

## Where we are

- **Last updated:** 2026-12-21
- **Position:** Version `1.6.16` is published as GitHub Latest (`v1.6.16`, tag on `backend` commit
  `ebb3834c`) with server `454,270,600 bytes` (`sha256:6C777E57...661D`) and key-free public client
  `284,635,112 bytes` (`sha256:7999AC4C...358`), both digests verified. The private keyed client
  setup is local only: `installer/output/client/private/DOTr-HRIS-Client-Setup-1.6.16-private-keyed.exe`
  (`284,635,288 bytes`, `sha256:CAED8E00...0D97`). It contains the Tailscale key and new Tailscale
  scripts. `1.6.16` carries the Application Lock fix and the installer public/private split.
- **Next action:** run the `1.6.16` private keyed setup on the test PC and check the Tailscale
  windowed sign-in window stays hidden and `tailscale syspolicy list` shows `HideWindowedUI`,
  `OnboardingFlow`, `Tailnet` (needs admin elevation).
- **Files changed (uncommitted):** docs for the 1.6.16 release (`CHANGELOG.md`, `CURRENT_STATE.md`,
  `PROJECT_KNOWLEDGE.md`, `TODO.md`).
- **Checks run:** all three 1.6.16 builds passed `check:version`, pre/payload/setup verification and
  signing (private packaged the key config; public did not; key file restored); GitHub asset
  sizes/digests match the local server and public client builds. **Not verified:** installing any
  1.6.16 setup, browser check of the lock screen, two-PC tailnet rollout.

## Must consider (before distributing the private keyed exe)

- [ ] **Verify the Tailscale window hiding on an installed PC.** Re-run the rebuilt
  `DOTr-HRIS-Client-Setup-1.6.15-private-keyed.exe` over the current client, then check
  `C:\ProgramData\HRIS Client\config\setup-tailscale.log` and run `tailscale syspolicy list` in an
  elevated shell. Expect `HideWindowedUI=1`, `OnboardingFlow=hide`, `Tailnet=required:<StableID>`;
  confirm no sign-in window opens and the classic tray icon still shows status. **Caveat:** Tailscale
  system policies require a Standard/Premium/Enterprise plan. If the tailnet is on a free plan the
  registry values are ignored (only `TS_WINUI=0`/`TS_NOLAUNCH=1` on a fresh install suppress the
  window); check the plan in the admin console and decide plan upgrade vs. accepting the tray window.
- [ ] **Fix keyed setup on a PC that already has Tailscale installed but signed out.**
  `setup-tailscale.ps1` exits early when Tailscale is already installed, deletes
  `{app}\config\tailscale.json`, and never runs `tailscale up --authkey=...`, so a keyed install there
  leaves the PC logged out. When an auth key is present and `tailscale status --json` is not
  `Running`, run the keyed `tailscale up` path (then apply policies and delete the key file). Test on
  a PC with Tailscale installed but signed out.
- [ ] **Check the embedded auth key type before sharing the private exe.** Confirm in the Tailscale
  admin console whether `installer/config/tailscale-client.json` holds a reusable key or a one-time
  key (the test PC's join may have consumed a one-time key), its expiry, tags, and that device
  approval is on. Generate a fresh reusable, short-lived tagged key if needed before the next build.
  Never commit the key or upload the private keyed exe.
- [ ] **Disable key expiry for the server and client devices** in Tailscale admin console (Machines),
  and approve each new device once. Confirm DOTr owns the tailnet admin account and that a new client
  PC shows up as pending approval rather than auto-accessing data.

## Should consider (rollout and updater)

- [x] **Same-version update gap.** Resolved by `1.6.16`: version bumped in package files and both
  `.iss`, server and public client setups published as GitHub release `v1.6.16` (Latest), so existing
  `1.6.15` installs are offered the update.
- [ ] **Updater when a release has no client installer asset.** `updates:check` returns
  `updateAvailable: true` even when `downloadUrl` is null, so the banner appears but clicking download
  silently does nothing (`startDownload` returns on `!target?.downloadUrl`). Hide/disable the banner
  or download action when there is no asset (or show a clear message), and add a test covering a
  release without a matching asset.
- [ ] **Real two-PC rollout check.** On a fresh PC using the private keyed setup: auto-join, approve
  the device once, confirm the client auto-discovers the server over the `100.x` address on a
  different network/hotspot, confirm the LAN/hotspot fallback works with Tailscale off or logged out,
  and check the Server connection / Test connection output. Verify firewall TCP 5000 is reachable
  over the Tailscale interface.
- [x] **Server setup asset is still the earlier build.** Resolved by `1.6.16`: the `v1.6.16` server
  setup is built from the current scripts. Old `v1.6.15` assets are superseded; no need to replace
  them.

## Nice to consider later

- [ ] **Google sign-in / password-reset links over Tailscale.** `docs/TAILSCALE_GUIDE.md` still lists
  these as open: password-reset links skip the Tailscale interface and Google OAuth redirect URIs
  may need the Tailscale address. Needed only if remote Tailscale-only clients use those flows.
- [ ] **Server connection details visibility.** The section is visible to any signed-in client user
  and shows local/server IPs. If that is undesired, gate it to admin or collapse details behind
  "Show details" while keeping the Test connection button.
- [ ] **Clean-install and uninstall verification.** Test a clean PC with no Tailscale installed
  (keyed exe), then uninstall: Tailscale should be removed only when the HRIS setup installed it,
  and the Tailscale policies written by the setup should be cleared.
- [ ] **Triage pre-existing test failures.** Frontend `npm test` still has unrelated failures
  (`annualLeaveOverview`, `changePasscodeModal`, `suspensionSectionRestrictions`). No backend/DB
  changes were made in this Tailscale/client work.
- [ ] **Commit the current uncommitted scripts and docs** only when explicitly requested; never
  auto-commit or push.

## Notes

- Public GitHub client setup is key-free; it never sets the Pro/Enterprise-only policies. Sidecar
  `tailscale.json` next to the public exe still triggers the keyed install path.
- `installer/scripts/setup-tailscale.ps1` keyed MSI args: `TS_NOLAUNCH=1 TS_WINUI=0
  TS_ONBOARDING_FLOW=hide`. Policies: `HKLM\SOFTWARE\Policies\Tailscale` values `HideWindowedUI`
  (DWORD 1), `OnboardingFlow` (`hide`), `Tailnet` (`required:<CurrentTailnet.StableID>`).
- Tailscale system policies need Tailscale 1.106.3+ for `HideWindowedUI` (bundled MSI is 1.106.6).

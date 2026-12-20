# TODO — Tailscale client rollout and 1.6.15 follow-ups

> Replaced 2026-12-20. The previous TODO (live permission updates) is in git and `docs/CHANGELOG.md`.
> Related: [docs/TAILSCALE_GUIDE.md](docs/TAILSCALE_GUIDE.md), [docs/BUILD_GUIDE.md](docs/BUILD_GUIDE.md),
> [docs/PROJECT_KNOWLEDGE.md](docs/PROJECT_KNOWLEDGE.md), [docs/CURRENT_STATE.md](docs/CURRENT_STATE.md).

## Where we are

- **Last updated:** 2026-12-20
- **Position:** Tailscale auto-join works on the test PC. GitHub release `v1.6.15` carries the rebuilt
  key-free client setup (`284,689,448 bytes`, `sha256:7B29334E3AA4040EF4BA111E68531C91A186529C696FB4A360351D1D9EAD207B`);
  release notes updated. The rebuilt private keyed setup is local only
  (`installer/output/client/DOTr-HRIS-Client-Setup-1.6.15-private-keyed.exe`, `284,689,576 bytes`,
  `sha256:6699B2BB67718FA2DF70F92D1F2997FDCBEE8FF6E2902A01B87BACAA69C37FD8`). Both contain the new
  Tailscale scripts: keyed installs suppress the windowed UI/onboarding via MSI props and system
  policies, pin the joined tailnet, and uninstall clears those policies.
- **Next action:** re-run the rebuilt private keyed setup on the test PC and check whether the
  Tailscale windowed sign-in window stays hidden and `tailscale syspolicy list` shows
  `HideWindowedUI`, `OnboardingFlow`, `Tailnet` (needs admin elevation). Then decide whether the
  rebuilt client needs a `1.6.16` for existing `1.6.15` installs.
- **Files changed (uncommitted):** `installer/scripts/setup-tailscale.ps1`,
  `installer/scripts/uninstall-tailscale.ps1`, `docs/TAILSCALE_GUIDE.md`, `docs/CHANGELOG.md`,
  `docs/CURRENT_STATE.md`, `docs/PROJECT_KNOWLEDGE.md`, `TODO.md`.
- **Checks run:** both `npm run installer:build:client` builds passed version/payload/setup
  verification (private packaged the key config; public reported no embedded key); both PowerShell
  scripts parsed clean; `npm run check:version` passed; GitHub asset size/digest matched the local
  public build. **Not verified:** installing either rebuilt setup, policy effect in Tailscale,
  two-PC tailnet rollout.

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

- [ ] **Same-version update gap.** The updater compares version strings (`1.6.15` = `1.6.15`), so
  clients already on `1.6.15` will not be offered the rebuilt client shell. If existing installations
  need the new install script, bump to `1.6.16` (package files + both `.iss`) and rebuild/publish
  both setups; otherwise tell testers to reinstall `1.6.15` manually.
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
- [ ] **Server setup asset is still the earlier build.** GitHub `v1.6.15` server setup (454,237,896
  bytes, `41CB15E8...`) was not rebuilt after the uninstall policy cleanup (`UnattendedMode` removal)
  and updated `setup-tailscale.ps1`. Rebuild/replace it only if server uninstall cleanup matters;
  otherwise let the next version include the current scripts.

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

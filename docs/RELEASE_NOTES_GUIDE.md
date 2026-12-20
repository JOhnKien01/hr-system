# Release Notes Guide (GitHub Releases)

Who this is for: anyone publishing a DOTr HRIS release on GitHub. The readers are
office staff and HR users, not developers. If a sentence only makes sense to a
programmer, rewrite it before publishing.

Source of truth for what actually changed: the commits and `docs/CHANGELOG.md`.
This guide is about turning that into a message users can understand.

## 1. Every release note must answer

- What changed that the user will notice?
- Who needs to update, and in what order?
- What should they do after updating?
- Is anything still broken or not yet tested?

If the release only contains internal work with nothing users can see, say that
plainly: "No visible changes; this release only prepares the next update."

## 2. Version numbers in plain language

The version number tells users how big the change is, not how many files changed.

| Type | Example | What it means for users | How to write it |
| --- | --- | --- | --- |
| Patch | `1.6.9` | Fixes only; screens and workflow stay the same | Start with "Fixed" |
| Minor | `1.7.0` | New features or improvements; existing work still works the same | Start with "New" or "Improved" |
| Major | `2.0.0` | Changes how people work, or needs a migration/retraining | Start with "What's different" and add upgrade steps |

Do not call a release major just because it touched a lot of code. A one-line
fix that unblocks login is still a patch.

## 3. Writing rules

1. **Lead with the result.** "Client PCs can sign in again" beats "fixed the API
   base path".
2. **Name the screen, button, tab, or report** users already know.
3. **Be specific.** Say what is different and, when useful, what used to happen.
   "Search now finds names with two spaces" is better than "improved search".
4. **No developer vocabulary.** Leave out file paths, function names, endpoints,
   `API`, `userData`, `asar`, commit hashes, build stages, ports, and error codes.
   If a technical term is unavoidable, explain it in parentheses.
5. **One line per user-visible change.** Merge internal refactors, dependency
   bumps, and test-only work into "under-the-hood improvements" or omit them.
6. **State the install order** whenever the server and client are both affected.
7. **Be honest about gaps.** List known issues and anything not yet tested.
8. **No secrets.** Never include passwords, keys, tokens, or server credentials.

### Formatting (keep every release the same)

- Write section titles in **bold** (`**Fixed**`, `**What's new**`) — do not use
  `#`, `##`, or `###` headings.
- Write each change as a bullet using `*` (GitHub shows it as a dot) — do not use
  `-` dashes as bullet markers.
- Keep one blank line before and after each bold title.
- Put hashes and sizes as indented `*` sub-bullets under the installer file.

## 4. Template

Copy this into the GitHub release. Remove sections that do not apply.

```markdown
**DOTr HRIS X.Y.Z**

**What's new**
* ...

**Fixed**
* ...

**Changed**
* ...

**Before you update**
* Install the server setup on the server PC first, then the client setup on the
  other PCs.
* ...

**Installers**
* `DOTr-HRIS-Setup-Server-X.Y.Z.exe` (NNN,NNN,NNN bytes)
  * SHA-256: `...`
* `DOTr-HRIS-Client-Setup-X.Y.Z.exe` (NNN,NNN,NNN bytes)
  * SHA-256: `...`

**Known issues**
* ...
```

## 5. Rewrite examples

| Don't write | Write |
| --- | --- |
| Fixed API base missing `/api` | Client PCs can sign in to the server again. |
| Client uses a separate `userData` profile | The client now keeps its own saved server address and window settings, instead of sharing them with the server app. |
| Normalized server URL input | You can now type the server address as `192.168.1.10:5000`; `http://` is added automatically. |
| Startup retry no longer destroys `mainWindow` | The client no longer closes itself when the server takes a long time to show the sign-in page. |
| Rebuilt `frontend/dist` | The server update includes the corrected sign-in page that every client PC loads. |
| Improved session handling | Signing in on one PC no longer signs you out unexpectedly on another. |
| Fixed null check in leave computation | Leave credits now show the correct balance for employees with no previous leave record. |

## 6. Publishing checklist

- [ ] Title is `DOTr HRIS X.Y.Z`; tag is `vX.Y.Z`.
- [ ] Section titles are **bold** (no `#` headings) and changes use `*` bullets
      (no `-` dashes).
- [ ] Both setup files are attached to the **same** release and keep their
      original names (the updaters match on those names).
- [ ] Sizes and SHA-256 values match the files that were built.
- [ ] Install order is stated (server first when both changed).
- [ ] No internal jargon, file paths, commit hashes, or secrets.
- [ ] Known issues and untested areas are listed.
- [ ] A user-facing person has read it and can explain every line.
- [ ] Stable release is marked **Latest**.

## 7. Publishing commands

Keep the notes in a file so line breaks and formatting survive:

```powershell
gh release create vX.Y.Z `
  installer/output/server/DOTr-HRIS-Setup-Server-X.Y.Z.exe `
  installer/output/client/public/DOTr-HRIS-Client-Setup-X.Y.Z.exe `
  --title "DOTr HRIS X.Y.Z" `
  --notes-file release-notes-X.Y.Z.md
```

For build and verification steps before this command, see
[BUILD_GUIDE.md](BUILD_GUIDE.md).

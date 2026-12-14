param(
    [Parameter(Mandatory = $true)][string]$ConfigDir,
    [string]$GoogleClientSecretFile = '',
    [string]$MailAppPasswordFile = ''
)

# Called from the setup wizard's "Sign-in and email" page. The values arrive in
# files so a secret holding quotes or shell characters cannot break the command
# line. They are stored in config\app-secrets.json and picked up by
# init-config.ps1 while it writes or upgrades .env, which then deletes the file.
#
# The setup file itself carries neither secret any more (TODO.md item 0), so no
# one who receives the setup can read the Google client secret or the mail
# password.
#
# Exit codes: 0 = saved (or nothing was entered), 1 = could not save.

$ErrorActionPreference = 'Stop'

function Read-SecretFile {
    param([string]$Path)
    if (-not $Path) { return '' }
    if (-not (Test-Path $Path)) { return '' }
    try {
        return ((Get-Content -Path $Path -Raw) -replace '\r?\n$', '').Trim()
    } catch {
        return ''
    }
}

$googleSecret = Read-SecretFile -Path $GoogleClientSecretFile
$mailPassword = Read-SecretFile -Path $MailAppPasswordFile

if (-not $googleSecret -and -not $mailPassword) {
    # Nothing typed: keep whatever a previous install already has in .env.
    Write-Host 'No new sign-in or email secret was entered; existing values are kept.'
    exit 0
}

if (-not (Test-Path $ConfigDir)) {
    try {
        New-Item -ItemType Directory -Path $ConfigDir -Force | Out-Null
    } catch {
        Write-Host "Could not create $ConfigDir : $($_.Exception.Message)"
        exit 1
    }
}

$settingsPath = Join-Path $ConfigDir 'app-secrets.json'
$existing = @{}
if (Test-Path $settingsPath) {
    try {
        $current = Get-Content $settingsPath -Raw | ConvertFrom-Json
        if ($current.GoogleClientSecret) { $existing['GoogleClientSecret'] = [string]$current.GoogleClientSecret }
        if ($current.MailAppPassword) { $existing['MailAppPassword'] = [string]$current.MailAppPassword }
    } catch {}
}
if ($googleSecret) { $existing['GoogleClientSecret'] = $googleSecret }
if ($mailPassword) { $existing['MailAppPassword'] = $mailPassword }

try {
    $existing | ConvertTo-Json | Set-Content -Path $settingsPath -Encoding ASCII
} catch {
    Write-Host "Could not save the sign-in and email secrets: $($_.Exception.Message)"
    exit 1
}

$saved = @()
if ($googleSecret) { $saved += 'Google client secret' }
if ($mailPassword) { $saved += 'mail app password' }
Write-Host "Saved $($saved -join ' and ')."
exit 0
